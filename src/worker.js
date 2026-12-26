import { consult } from './oracle.js';
import { STYLES, readEgg } from './vision.js';

const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const AI_DOWN = "Couldn't read the photo just now. Try again in a minute.";

// Sign-in is handled by Cloudflare Access before a request gets here; see the README.
export default {
  async fetch(request, env, ctx) {
    try {
      return await route(request, env, ctx);
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      console.error(err);
      return json({ error: 'Internal error' }, 500);
    }
  },
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function route(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  let m;
  if (path === '/api/eggs' && method === 'GET') return listEggs(env);
  if (path === '/api/eggs' && method === 'POST') return addEgg(request, env, ctx, url);
  if ((m = path.match(/^\/api\/eggs\/([\w-]+)$/))) {
    if (method === 'GET') return getEgg(env, m[1]);
    if (method === 'PUT') return updateEgg(request, env, m[1]);
    if (method === 'DELETE') return deleteEgg(env, m[1]);
  }
  if ((m = path.match(/^\/api\/eggs\/([\w-]+)\/read$/)) && method === 'POST') return readAgain(env, m[1]);
  if ((m = path.match(/^\/api\/eggs\/([\w-]+)\/oracle$/)) && method === 'POST') return askOracle(env, m[1]);
  if ((m = path.match(/^\/photos\/([\w.-]+)$/)) && method === 'GET') return servePhoto(env, m[1]);
  throw new HttpError(404, 'Not found');
}

// ---------- reading ----------

const eggOf = (row) => ({ ...row, reading: row.reading && JSON.parse(row.reading), oracle: row.oracle && JSON.parse(row.oracle) });

async function listEggs(env) {
  const { results } = await env.DB.prepare('SELECT * FROM eggs ORDER BY day DESC, created_at DESC, id').all();
  return json({ eggs: results.map(eggOf) });
}

async function requireEgg(env, id) {
  const row = await env.DB.prepare('SELECT * FROM eggs WHERE id = ?').bind(id).first();
  if (!row) throw new HttpError(404, 'No such egg');
  return eggOf(row);
}

const getEgg = async (env, id, status = 200) => json({ egg: await requireEgg(env, id) }, status);

// ---------- adding ----------

// With a photo as the body: saves it, answers at once, and reads it afterwards, so nobody waits for the model.
// With JSON instead: an egg without a photo. ?id is chosen by the page, so sending the same egg again never adds
// it twice. ?day is the owner's own date.
async function addEgg(request, env, ctx, url) {
  const id = url.searchParams.get('id') ?? crypto.randomUUID();
  if (!/^[\w-]{8,64}$/.test(id)) throw new HttpError(400, 'Bad id');
  const day = url.searchParams.get('day') ?? new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d\d-\d\d$/.test(day) || Number.isNaN(Date.parse(day))) throw new HttpError(400, 'Bad day');
  const before = await env.DB.prepare('SELECT id FROM eggs WHERE id = ?').bind(id).first();

  if ((request.headers.get('Content-Type') || '').startsWith('application/json')) {
    const { style, quality } = ratings(await body(request));
    if (!style || !quality) throw new HttpError(400, 'Say what kind of egg it was and how it turned out');
    if (!before) await env.DB.prepare('INSERT INTO eggs (id, day, style, quality) VALUES (?, ?, ?, ?)').bind(id, day, style, quality).run();
    return getEgg(env, id, 201);
  }

  const image = await readImage(request);
  if (!before) {
    const photo = `${id}-${crypto.randomUUID().slice(0, 8)}.${image.type.split('/')[1]}`;
    await env.PHOTOS.put(photo, image.data, { httpMetadata: { contentType: image.type } });
    await env.DB.prepare("INSERT INTO eggs (id, day, photo, read_state) VALUES (?, ?, ?, 'pending')").bind(id, day, photo).run();
    // waitUntil lets the reading finish when the person closes the app meanwhile.
    ctx.waitUntil(readPhoto(env, id, image));
  }
  return getEgg(env, id, 201);
}

// Fills in what the model sees. What the owner already said about the egg stays.
async function readPhoto(env, id, image) {
  let reading;
  try {
    reading = await readEgg(env, image);
  } catch (err) {
    console.error('Reading the photo failed', err);
    return env.DB.prepare("UPDATE eggs SET read_state = 'failed' WHERE id = ?").bind(id).run();
  }
  if (!reading) return env.DB.prepare("UPDATE eggs SET read_state = 'no-egg' WHERE id = ?").bind(id).run();
  return env.DB.prepare(`UPDATE eggs SET read_state = 'ok', reading = ?,
      style = CASE WHEN style = '' THEN ? ELSE style END, quality = COALESCE(quality, ?) WHERE id = ?`)
    .bind(JSON.stringify(reading), reading.style, reading.quality, id).run();
}

// Reads a photo that couldn't be read when it was taken.
async function readAgain(env, id) {
  const egg = await requireEgg(env, id);
  const obj = egg.photo && await env.PHOTOS.get(egg.photo);
  if (!obj) throw new HttpError(404, 'No photo to read');
  await readPhoto(env, id, { data: await obj.arrayBuffer(), type: obj.httpMetadata.contentType });
  const now = await requireEgg(env, id);
  if (now.read_state === 'failed') throw new HttpError(503, AI_DOWN);
  return json({ egg: now });
}

async function readImage(request) {
  const type = (request.headers.get('Content-Type') || '').split(';')[0].trim();
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(type)) throw new HttpError(415, 'Upload a JPEG, PNG or WebP image');
  const data = await request.arrayBuffer();
  if (!data.byteLength) throw new HttpError(400, 'Empty upload');
  if (data.byteLength > MAX_PHOTO_BYTES) throw new HttpError(413, 'Photo is larger than 10 MB');
  return { type, data };
}

async function servePhoto(env, key) {
  const obj = await env.PHOTOS.get(key);
  if (!obj) throw new HttpError(404, 'No such photo');
  return new Response(obj.body, {
    headers: { 'Content-Type': obj.httpMetadata.contentType, 'Cache-Control': 'private, max-age=31536000, immutable', ETag: obj.httpEtag },
  });
}

// ---------- changing ----------

const score = (v, what) => {
  if (v === null) return null;
  if (!(Number.isInteger(v) && v >= 1 && v <= 5)) throw new HttpError(400, `${what} must be 1 to 5`);
  return v;
};

// Only what was sent, checked.
function ratings(data) {
  const out = {};
  if (data.style !== undefined) {
    if (!STYLES.includes(data.style)) throw new HttpError(400, 'Not a kind of egg this app knows');
    out.style = data.style;
  }
  if (data.quality !== undefined) {
    out.quality = score(data.quality, 'Quality');
    if (out.quality === null) throw new HttpError(400, 'Quality must be 1 to 5');
  }
  if (data.mood !== undefined) out.mood = score(data.mood, 'Mood');
  if (data.energy !== undefined) out.energy = score(data.energy, 'Energy');
  if (data.notes !== undefined) out.notes = typeof data.notes === 'string' ? data.notes.trim().slice(0, 1000) : '';
  return out;
}

async function updateEgg(request, env, id) {
  const egg = await requireEgg(env, id);
  const next = { ...egg, ...ratings(await body(request)) };
  // A reading belongs to the egg it was made for: a corrected egg can ask again.
  const oracle = next.style === egg.style && next.quality === egg.quality && egg.oracle ? JSON.stringify(egg.oracle) : null;
  await env.DB.prepare('UPDATE eggs SET style = ?, quality = ?, mood = ?, energy = ?, notes = ?, oracle = ? WHERE id = ?')
    .bind(next.style, next.quality, next.mood, next.energy, next.notes, oracle, id).run();
  return getEgg(env, id);
}

async function deleteEgg(env, id) {
  const egg = await requireEgg(env, id);
  if (egg.photo) await env.PHOTOS.delete(egg.photo);
  await env.DB.prepare('DELETE FROM eggs WHERE id = ?').bind(id).run();
  return json({ ok: true });
}

// ---------- the Oracle ----------

// Each asking gives a new reading; the last one is kept with the egg.
async function askOracle(env, id) {
  const egg = await requireEgg(env, id);
  if (!egg.quality) {
    throw new HttpError(409, egg.read_state === 'pending' ? 'The Oracle is still looking at your egg. Try again in a moment.'
      : 'The Oracle needs to know how the egg turned out. Say so first.');
  }
  const oracle = { ...await consult(env, egg), asked_at: new Date().toISOString() };
  await env.DB.prepare('UPDATE eggs SET oracle = ? WHERE id = ?').bind(JSON.stringify(oracle), id).run();
  return json({ egg: { ...egg, oracle } });
}

// ---------- helpers ----------

async function body(request) {
  const data = await request.json().catch(() => null);
  if (!data || typeof data !== 'object') throw new HttpError(400, 'Expected JSON');
  return data;
}

const json = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

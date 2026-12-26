// End-to-end API test against a local `wrangler dev` (local D1 + R2, no Cloudflare account needed).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = 8807;
const BASE = `http://127.0.0.1:${PORT}`;
const state = mkdtempSync(join(tmpdir(), 'omenlet-'));
let dev;

before(async () => {
  execFileSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'omenlet', '--local', '--persist-to', state], { stdio: 'ignore' });
  dev = spawn('npx', ['wrangler', 'dev', 'test/worker.js', '--local', '--port', String(PORT), '--ip', '127.0.0.1', '--persist-to', state], {
    stdio: 'ignore', detached: true,
  });
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(`${BASE}/api/eggs`)).ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('wrangler dev did not start');
});

after(() => {
  try { process.kill(-dev.pid); } catch {}
  rmSync(state, { recursive: true, force: true });
});

const call = async (path, opts) => {
  const res = await fetch(BASE + path, opts);
  return { status: res.status, ...(await res.json()) };
};
const snap = (tag, query = '') => call(`/api/eggs${query}`, { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: `jpeg|${tag}` });
const send = (method, path, json) => call(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(json) });
const put = (path, json) => send('PUT', path, json);
const remove = (path) => call(path, { method: 'DELETE' });

// The photo is read after the answer, so look until it is.
async function read(id) {
  for (let i = 0; i < 50; i++) {
    const { egg } = await call(`/api/eggs/${id}`);
    if (egg.read_state !== 'pending') return egg;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('The photo was never read');
}
const add = async (tag) => read((await snap(tag)).egg.id);

test('a photo is saved at once and read afterwards', async () => {
  const { status, egg } = await snap('slow', '?day=2026-12-26');
  assert.deepEqual([status, egg.read_state, egg.style, egg.quality, egg.day], [201, 'pending', '', null, '2026-12-26']);
  assert.equal((await fetch(`${BASE}/photos/${egg.photo}`)).headers.get('content-type'), 'image/jpeg');
  const done = await read(egg.id);
  assert.deepEqual([done.read_state, done.style, done.quality, done.reading.tip], ['ok', 'scrambled', 4, 'Lower the heat.']);

  assert.equal((await remove(`/api/eggs/${egg.id}`)).status, 200);
  assert.equal((await call(`/api/eggs/${egg.id}`)).status, 404);
  assert.equal((await fetch(`${BASE}/photos/${egg.photo}`)).status, 404);
});

test('the model names the style and how it turned out', async () => {
  const egg = await add('sunny|messy');
  assert.deepEqual([egg.style, egg.quality, egg.reading.summary], ['sunny', 2, 'It turned out messy.']);
  assert.equal((await add('poached|perfect')).quality, 5);
  assert.equal((await add('omelet|disaster')).quality, 1);
});

test('what the owner says while the photo is read stays', async () => {
  const { egg } = await snap('slow');
  const rated = await put(`/api/eggs/${egg.id}`, { mood: 2, energy: 5, style: 'omelet' });
  assert.deepEqual([rated.status, rated.egg.mood, rated.egg.energy], [200, 2, 5]);
  const done = await read(egg.id);
  assert.deepEqual([done.style, done.quality, done.mood, done.energy, done.reading.style], ['omelet', 4, 2, 5, 'scrambled']);
});

test('the same photo sent twice is one egg', async () => {
  const id = 'twice-0001';
  await snap('scrambled|good', `?id=${id}`);
  assert.equal((await snap('scrambled|good', `?id=${id}`)).status, 201);
  assert.equal((await call('/api/eggs')).eggs.filter((e) => e.id === id).length, 1);
});

test('a photo without an egg, and a model that is down or ignores the format', async () => {
  const toast = await add('toast');
  assert.deepEqual([toast.read_state, toast.reading, toast.style, toast.quality], ['no-egg', null, '', null]);
  assert.equal((await send('POST', `/api/eggs/${toast.id}/oracle`)).status, 409);

  const odd = await add('odd');
  assert.deepEqual([odd.read_state, odd.style, odd.quality, odd.reading.confidence, odd.reading.tip], ['ok', 'other', 3, 'low', '']);

  const failed = await add('down');
  assert.equal(failed.read_state, 'failed');
  assert.equal((await send('POST', `/api/eggs/${failed.id}/read`)).status, 503);
  await fetch(`${BASE}/api/test/ai-up`);
  const again = await send('POST', `/api/eggs/${failed.id}/read`);
  assert.deepEqual([again.status, again.egg.read_state, again.egg.style], [200, 'ok', 'scrambled']);
});

test('ratings are checked, and can be cleared', async () => {
  const { id } = await add('scrambled|good');
  for (const bad of [{ mood: 6 }, { energy: 0 }, { mood: 2.5 }, { quality: null }, { quality: 9 }, { style: 'raw' }]) {
    assert.equal((await put(`/api/eggs/${id}`, bad)).status, 400, JSON.stringify(bad));
  }
  const { egg } = await put(`/api/eggs/${id}`, { mood: 4, energy: 3, quality: 5, notes: '  New pan  ' });
  assert.deepEqual([egg.mood, egg.energy, egg.quality, egg.notes], [4, 3, 5, 'New pan']);
  assert.equal((await put(`/api/eggs/${id}`, { mood: null })).egg.mood, null);
});

test('an egg without a photo', async () => {
  assert.equal((await send('POST', '/api/eggs', { style: 'poached' })).status, 400);
  const { status, egg } = await send('POST', '/api/eggs?day=2026-12-25', { style: 'poached', quality: 4 });
  assert.deepEqual([status, egg.photo, egg.read_state, egg.style, egg.quality, egg.day], [201, null, 'none', 'poached', 4, '2026-12-25']);
  assert.equal((await send('POST', '/api/eggs?day=yesterday', { style: 'poached', quality: 4 })).status, 400);
});

test('the Oracle reads the day from the egg, mood and energy', async () => {
  const { id } = await add('scrambled|messy');
  await put(`/api/eggs/${id}`, { mood: 2, energy: 4 });
  const { status, egg } = await send('POST', `/api/eggs/${id}/oracle`);
  assert.equal(status, 200);
  assert.deepEqual([egg.oracle.outlook, egg.oracle.title, egg.oracle.advice], ['careful', 'A day of soft curds', 'Fits your mood.']);
  assert.match(egg.oracle.reading, /scrambled eggs\. It turned out messy/);
  assert.deepEqual((await call(`/api/eggs/${id}`)).egg.oracle, egg.oracle);

  // Correcting the egg takes the reading away, because it was made for another egg.
  const fixed = await put(`/api/eggs/${id}`, { quality: 5 });
  assert.equal(fixed.egg.oracle, null);
  assert.equal((await send('POST', `/api/eggs/${id}/oracle`)).egg.oracle.outlook, 'bright');
  // A new mood keeps it.
  assert.notEqual((await put(`/api/eggs/${id}`, { mood: 5 })).egg.oracle, null);
});

test('the Oracle reads from its book when the model is down', async () => {
  const { egg } = await send('POST', '/api/eggs', { style: 'hard-boiled', quality: 3 });
  await put(`/api/eggs/${egg.id}`, { energy: 1 });
  const { oracle } = (await send('POST', `/api/eggs/${egg.id}/oracle`)).egg;
  assert.equal(oracle.outlook, 'mixed');
  assert.match(oracle.title, /^A .*day/);
  assert.match(oracle.reading, /stubborn shell/);
  assert.match(oracle.advice, /energy is low/);
});

test('eggs are listed newest day first', async () => {
  const days = (await call('/api/eggs')).eggs.map((e) => e.day);
  assert.deepEqual(days, [...days].sort().reverse());
});

test('unknown paths and bad uploads', async () => {
  assert.equal((await call('/api/nothing')).status, 404);
  assert.equal((await call('/api/eggs', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: 'x' })).status, 415);
  assert.equal((await call('/api/eggs?id=x', { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: 'x' })).status, 400);
});

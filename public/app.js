import { api, downscale, esc, toast } from './util.js';
import { openCamera } from './camera.js';
import { ENERGY, MOOD, OUTLOOK, QUALITY, STYLES, dayName, dayOf, stillReading, title, todays } from './eggs.js';

const $ = (id) => document.getElementById(id);
const app = $('app');
let egg = null; // the one on screen
let eggs = []; // or the list on screen

const photo = (key) => `/photos/${encodeURIComponent(key)}`;
const ball = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#ball"/></svg>';
const badge = (e) => (e.quality ? `<span class="badge ${QUALITY[e.quality].tone}">${QUALITY[e.quality].word}</span>` : '');

// ---------- pages ----------

let again = null;
// A photo is read after it is saved, so look again until it is. Not under an open sheet, which may hold half an edit.
function lookAgain() {
  again = setTimeout(() => { if (!document.querySelector('dialog[open]') && !asking) render(); else lookAgain(); }, 2000);
}

async function render() {
  const id = location.pathname.match(/^\/e\/([\w-]+)$/)?.[1];
  clearTimeout(again);
  $('bar').hidden = !!id;
  try {
    if (id) showEgg((await api(`/api/eggs/${id}`)).egg);
    else showHome((await api('/api/eggs')).eggs);
  } catch (e) {
    egg = null;
    app.innerHTML = `<p class="center">${esc(e.message)}</p><p class="center"><a class="btn" href="/" data-link>All eggs</a></p>`;
  }
}

function go(path, { replace = false } = {}) {
  history[replace ? 'replaceState' : 'pushState'](null, '', path);
  scrollTo(0, 0);
  return render();
}

function showHome(all) {
  egg = null;
  eggs = all;
  forgetTap();
  document.title = 'Omenlet';
  if (eggs.some((e) => stillReading(e))) lookAgain();
  if (!eggs.length) {
    app.innerHTML = `<div class="empty"><img src="/icons/icon.svg" alt="" width="96" height="96">
      <h1>Omenlet</h1>
      <p>Photograph the egg you cooked to find out how it turned out. Rate your mood and energy, then ask the Egg Oracle what kind of day it will be.</p></div>`;
    return;
  }
  const today = todays(eggs);
  app.innerHTML = `<h1>Omenlet</h1>
    <p class="muted">${eggs.length === 1 ? '1 egg' : `${eggs.length} eggs`} logged</p>
    ${todayPanel(today)}
    <h2>Your eggs</h2>
    <ul class="eggs">${eggs.map(card).join('')}</ul>`;
}

// What the Oracle has to say today, or what it is waiting for.
function todayPanel(today) {
  if (today?.oracle) return `<a class="panel oracle told" href="/e/${today.id}" data-link>${reading(today.oracle)}</a>`;
  return `<section class="panel oracle"><div class="oracle-head">${ball}<strong>The Egg Oracle</strong></div>
    <p>${today ? "Today's egg is in. Ask what kind of day it will be." : "Log today's egg, and the Oracle will tell you what kind of day it will be."}</p></section>`;
}

function reading(o) {
  return `<div class="oracle-head">${ball}<strong>The Egg Oracle says</strong><span class="badge ${OUTLOOK[o.outlook].tone}">${OUTLOOK[o.outlook].word}</span></div>
    <p class="verdict">${esc(o.title)}</p><p>${esc(o.reading)}</p><p class="advice">${esc(o.advice)}</p>`;
}

const picture = (e) => (e.photo ? `<img src="${photo(e.photo)}" alt="" loading="lazy">` : '<span class="no-photo"><img src="/icons/icon.svg" alt="" width="48" height="48"></span>');
const feeling = (e) => [e.mood && `mood ${MOOD[e.mood].toLowerCase()}`, e.energy && `energy ${ENERGY[e.energy].toLowerCase()}`].filter(Boolean).join(", ").replace(/^./, (c) => c.toUpperCase());

function card(e) {
  return `<li class="card"><a href="/e/${e.id}" data-link>${picture(e)}<span class="card-text">
      <strong>${esc(title(e))}</strong>
      <span class="muted">${[dayName(e.day), feeling(e)].filter(Boolean).join(' · ')}</span>
      ${badge(e)}</span></a></li>`;
}

function showEgg(e) {
  egg = e;
  forgetTap();
  if (stillReading(e)) lookAgain();
  document.title = `${title(e)} · Omenlet`;
  app.innerHTML = `
    <header class="top"><a class="link" href="/" data-link>‹ All eggs</a><button type="button" class="link" data-edit>Edit</button></header>
    ${e.photo ? `<img class="hero" src="${photo(e.photo)}" alt="${esc(title(e))}, ${dayName(e.day)}">` : ''}
    <div class="title"><h1>${esc(title(e))}</h1>${badge(e)}</div>
    <p class="muted">${dayName(e.day)}</p>
    ${verdict(e)}
    <section class="panel">
      ${scale('mood', ...SCALES.mood, e.mood)}
      ${scale('energy', ...SCALES.energy, e.energy)}
    </section>
    <section class="panel oracle" id="oracle">${oraclePanel(e)}</section>
    ${e.notes ? `<h2>Notes</h2><p class="notes">${esc(e.notes)}</p>` : ''}
    <button type="button" class="btn danger wide" data-delete>Delete this egg</button>`;
}

// What the photo showed. The app guessed, so it says so and the correction is one tap away.
function verdict(e) {
  const fix = '<button type="button" class="btn small" data-edit>Say what it was</button>';
  if (e.read_state === 'pending') {
    return stillReading(e) ? '<section class="panel"><p class="reading"><span class="spinner"></span>Reading your egg. Rate your mood and energy meanwhile.</p></section>'
      : `<section class="panel"><p>Saved, but the photo wasn't read.</p><div class="row"><button type="button" class="btn small primary" data-read>Read it again</button>${e.style ? '' : fix}</div></section>`;
  }
  if (e.read_state === 'failed') return `<section class="panel"><p>Saved, but the photo couldn't be read just now.</p><div class="row"><button type="button" class="btn small primary" data-read>Read it again</button>${e.style ? '' : fix}</div></section>`;
  if (e.read_state === 'no-egg') return e.style ? '' : `<section class="panel"><p>I don't see a cooked egg in this photo.</p><div class="row">${fix}</div></section>`;
  if (!e.reading) return '';
  const r = e.reading;
  const changed = r.style !== e.style || r.quality !== e.quality;
  return `<section class="panel"><p>${esc(r.summary || r.seen)}</p>
    ${r.tip ? `<p><strong>Next time:</strong> ${esc(r.tip)}</p>` : ''}
    <p class="muted fine">${changed ? 'From the photo. You changed the verdict.' : 'This is a guess from one photo.'} <button type="button" class="link inline" data-edit>${changed ? 'Edit' : 'Not right?'}</button></p></section>`;
}

// Five buttons, 1 to 5. Tapping the chosen one again clears it.
function scale(key, label, words, value) {
  return `<div class="scale" role="group" aria-label="${label}">
    <div class="scale-head"><strong>${label}</strong><span class="muted">${value ? words[value] : 'Not rated'}</span></div>
    <div class="scale-row">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-rate="${key}" data-value="${n}" aria-pressed="${value === n}" aria-label="${label}: ${words[n]}">${n}</button>`).join('')}</div>
    <div class="scale-ends muted"><span>${words[1]}</span><span>${words[5]}</span></div></div>`;
}

let asking = false;
function oraclePanel(e) {
  if (asking) return `<div class="oracle-head gazing">${ball}<strong>The Oracle looks into your egg…</strong></div>`;
  if (e.oracle) return `${reading(e.oracle)}<p class="muted fine">For fun. The egg decides the outlook; your mood and energy shape the advice.</p>
    <button type="button" class="btn small" data-oracle>Ask again</button>`;
  const ready = !!e.quality;
  return `<div class="oracle-head">${ball}<strong>The Egg Oracle</strong></div>
    <p>${ready ? 'What kind of day will it be? Rate your mood and energy first for better advice.' : stillReading(e) ? 'The Oracle can answer as soon as your egg is read.' : 'The Oracle needs to know how the egg turned out first.'}</p>
    <button type="button" class="btn primary wide" data-oracle ${ready ? '' : 'disabled'}>${ball}Ask the Egg Oracle</button>`;
}

async function askOracle() {
  if (asking || !egg) return;
  const id = egg.id;
  asking = true;
  $('oracle').innerHTML = oraclePanel(egg);
  $('oracle').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  try {
    const answer = (await api(`/api/eggs/${id}/oracle`, { method: 'POST' })).egg;
    if (egg?.id === id) egg = answer;
  } catch (e) {
    toast(e.message);
  }
  asking = false;
  if (egg?.id === id && $('oracle')) $('oracle').innerHTML = oraclePanel(egg);
}

// ---------- logging ----------

const HINT = 'Fit the egg in the frame and tap';

async function logEgg() {
  let shot;
  try {
    shot = await openCamera(HINT);
  } catch {
    $('source-hint').textContent = 'Camera not available here. Take a photo with your camera app, or choose one.';
    $('source').showModal();
    return;
  }
  if (shot === 'other') {
    $('source-hint').textContent = '';
    $('source').showModal();
  } else if (shot) savePhoto(shot);
}

async function savePhoto(file) {
  toast('Saving your egg…');
  try {
    const blob = await downscale(file, 1280);
    const id = crypto.randomUUID();
    await api(`/api/eggs?id=${id}&day=${dayOf()}`, { method: 'POST', body: blob, headers: { 'Content-Type': blob.type || 'image/jpeg' } });
    toast('Saved');
    go(`/e/${id}`);
  } catch (e) {
    toast(`Not saved. ${e.message}`);
  }
}

// The same sheet corrects an egg and logs one without a photo (when there is no egg on screen).
function openEdit(fresh = false) {
  const e = fresh ? { style: '', quality: null, notes: '' } : egg;
  const chips = (name, entries, value) => entries.map(([key, word]) => `<label class="chip"><input type="radio" name="${name}" value="${key}" ${String(value) === String(key) ? 'checked' : ''} required><span>${word}</span></label>`).join('');
  $('edit').innerHTML = `<form method="dialog" data-fresh="${fresh}">
    <h2 id="edit-title">${fresh ? 'Log an egg' : 'Edit this egg'}</h2>
    <fieldset><legend>What kind was it?</legend><div class="chips">${chips('style', Object.entries(STYLES), e.style)}</div></fieldset>
    <fieldset><legend>How did it turn out?</legend><div class="chips">${chips('quality', [5, 4, 3, 2, 1].map((n) => [n, QUALITY[n].word]), e.quality)}</div></fieldset>
    <label>Notes<textarea name="notes" maxlength="1000" placeholder="New pan, lower heat, two eggs">${esc(e.notes)}</textarea></label>
    <button type="submit" class="btn primary">${fresh ? 'Log this egg' : 'Save'}</button>
    <button type="button" class="link" data-close>Cancel</button></form>`;
  $('edit').showModal();
}

async function saveEdit(form) {
  const data = new FormData(form);
  const json = { style: data.get('style'), quality: Number(data.get('quality')), notes: data.get('notes') };
  if (form.dataset.fresh === 'true') {
    const { egg: made } = await api(`/api/eggs?day=${dayOf()}`, { method: 'POST', json });
    toast('Logged');
    return go(`/e/${made.id}`);
  }
  showEgg((await api(`/api/eggs/${egg.id}`, { method: 'PUT', json })).egg);
  toast('Saved');
}

// ---------- taps ----------

async function working(button, action) {
  button.disabled = true;
  try { await action(); } catch (e) { toast(e.message); }
  button.disabled = false;
}

document.addEventListener('click', (e) => {
  const on = (selector) => e.target.closest(selector);
  let el;
  if ((el = on('a[data-link]')) && !e.metaKey && !e.ctrlKey) { e.preventDefault(); go(el.pathname); }
  else if (on('[data-log]')) logEgg();
  else if ((el = on('[data-source]'))) { $('source').close(); $(el.dataset.source).click(); }
  else if (on('[data-no-photo]')) { $('source').close(); openEdit(true); }
  else if ((el = on('[data-close]'))) el.closest('dialog').close();
  else if (on('[data-edit]')) openEdit();
  else if ((el = on('[data-rate]'))) rate(el);
  else if (on('[data-oracle]')) askOracle();
  else if (on('[data-oracle-today]')) oracleToday();
  else if ((el = on('[data-read]'))) working(el, async () => { toast('Reading your egg…'); showEgg((await api(`/api/eggs/${egg.id}/read`, { method: 'POST' })).egg); });
  else if ((el = on('[data-delete]'))) confirmTap(el, async () => { await api(`/api/eggs/${egg.id}`, { method: 'DELETE' }); toast('Deleted'); go('/', { replace: true }); });
});

// Shows the choice at once and saves it behind; a failed save puts the old one back.
const SCALES = { mood: ['Mood', MOOD], energy: ['Energy', ENERGY] };
function drawScale(key) {
  const row = document.querySelector(`[data-rate="${key}"]`)?.closest('.scale');
  if (row) row.outerHTML = scale(key, ...SCALES[key], egg[key]);
}
async function rate(button) {
  const key = button.dataset.rate;
  const value = Number(button.dataset.value);
  const before = egg[key];
  const id = egg.id;
  egg[key] = before === value ? null : value;
  drawScale(key);
  try {
    await api(`/api/eggs/${id}`, { method: 'PUT', json: { [key]: egg[key] } });
  } catch (e) {
    if (egg?.id !== id) return;
    egg[key] = before;
    drawScale(key);
    toast(`Not saved. ${e.message}`);
  }
}

// From the list: the Oracle reads today's newest egg.
async function oracleToday() {
  const today = todays(eggs);
  if (!today) return toast("The Oracle needs today's egg. Log one first.");
  await go(`/e/${today.id}`);
  if (egg && !egg.oracle && egg.quality) askOracle();
  else $('oracle')?.scrollIntoView({ block: 'center' });
}

document.addEventListener('submit', (e) => {
  if (!e.target.closest('#edit')) return;
  e.preventDefault();
  const form = e.target;
  working(form.querySelector('[type=submit]'), async () => { await saveEdit(form); $('edit').close(); });
});

for (const id of ['from-camera', 'from-gallery']) {
  $(id).addEventListener('change', (e) => {
    const [file] = e.target.files;
    e.target.value = '';
    if (file) savePhoto(file);
  });
}

// Deleting takes a second tap on the same button.
let sure = null; // { button, label, timer } between the two taps
function forgetTap() {
  if (!sure) return;
  clearTimeout(sure.timer);
  sure.button.textContent = sure.label;
  sure = null;
}
function confirmTap(button, action) {
  const second = sure?.button === button;
  forgetTap();
  if (second) { working(button, action); return; }
  sure = { button, label: button.textContent, timer: setTimeout(forgetTap, 4000) };
  button.textContent = 'Tap again to delete';
}

const showOnline = () => { $('offline').hidden = navigator.onLine; };
addEventListener('online', showOnline);
addEventListener('offline', showOnline);
addEventListener('popstate', () => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); render(); });
// Days pass while the app sits in the background. Not while a dialog is open, which may hold half an edit.
document.addEventListener('visibilitychange', () => { if (!document.hidden && !document.querySelector('dialog[open]') && !asking) render(); });

showOnline();
render();
navigator.serviceWorker?.register('/sw.js');

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STYLES, dayName, dayOf, stillReading, title, todays } from '../public/eggs.js';
import { STYLES as KEYS } from '../src/vision.js';

test('every style the server knows has a name', () => {
  assert.deepEqual(Object.keys(STYLES), KEYS);
});

test('days read as people say them', () => {
  assert.equal(dayOf(new Date(2026, 11, 6, 23, 59)), '2026-12-06');
  assert.equal(dayName('2026-12-26', '2026-12-26'), 'Today');
  assert.equal(dayName('2026-12-31', '2027-01-01'), 'Yesterday');
  assert.equal(dayName('2026-12-24', '2026-12-26'), 'Dec 24');
  assert.equal(dayName('2026-12-24', '2027-01-05'), 'Dec 24, 2026');
});

test('an egg is named by its style', () => {
  assert.equal(title({ style: 'sunny' }), 'Sunny side up');
  assert.equal(title({ style: '', read_state: 'pending' }), 'Reading your egg…');
  assert.equal(title({ style: '', read_state: 'no-egg' }), 'Unnamed egg');
});

test("the Oracle reads today's newest egg", () => {
  const eggs = [{ id: 'b', day: '2026-12-26' }, { id: 'a', day: '2026-12-26' }, { id: 'z', day: '2026-12-25' }];
  assert.equal(todays(eggs, '2026-12-26').id, 'b');
  assert.equal(todays(eggs, '2026-12-27'), null);
});

test('waiting for a photo to be read ends after two minutes', () => {
  const now = Date.parse('2026-12-26T12:00:00Z');
  assert.equal(stillReading({ read_state: 'pending', created_at: '2026-12-26T11:59:00.000Z' }, now), true);
  assert.equal(stillReading({ read_state: 'pending', created_at: '2026-12-26T11:50:00.000Z' }, now), false);
  assert.equal(stillReading({ read_state: 'ok', created_at: '2026-12-26T11:59:59.000Z' }, now), false);
});

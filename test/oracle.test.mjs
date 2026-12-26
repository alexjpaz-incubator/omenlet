import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromBook, outlookOf } from '../src/oracle.js';
import { STYLES } from '../src/vision.js';

test('the outlook follows how the egg turned out', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(outlookOf), ['careful', 'careful', 'mixed', 'bright', 'bright']);
});

test('the book has a reading for every style and outlook', () => {
  for (const style of STYLES) {
    for (const quality of [1, 3, 5]) {
      const told = fromBook({ id: 'abcdefgh', style, quality });
      assert.ok(told.title && told.reading && told.advice, `${style} ${quality}`);
    }
  }
});

test('the same egg always gets the same reading from the book', () => {
  const egg = { id: 'abcdefgh', style: 'scrambled', quality: 2, mood: 3, energy: 3 };
  assert.deepEqual(fromBook(egg), fromBook(egg));
  assert.match(fromBook(egg).advice, /more attentive/);
});

test('advice fits mood and energy', () => {
  const egg = { id: 'abcdefgh', style: 'sunny', quality: 5 };
  assert.match(fromBook({ ...egg, energy: 1, mood: 5 }).advice, /energy is low/);
  assert.match(fromBook({ ...egg, mood: 1 }).advice, /mood is low/);
  assert.match(fromBook({ ...egg, mood: 5 }).advice, /good spirits/);
  assert.match(fromBook({ ...egg, quality: 1, energy: 5 }).advice, /care, not speed/);
});

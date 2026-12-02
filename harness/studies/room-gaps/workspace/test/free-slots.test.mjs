import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findFreeSlots } from '../src/free-slots.mjs';

test('a shorter booking inside a meeting must not release the room early', () => {
  assert.deepEqual(findFreeSlots([540, 720], [[560, 660], [600, 615]], 20),
    [[540, 560], [660, 720]]);
});

test('an empty calendar returns one maximal gap, not separate appointments', () => {
  assert.deepEqual(findFreeSlots([540, 720], [], 20), [[540, 720]]);
});

test('clip to opening hours; keep a gap exactly at the minimum', () => {
  assert.deepEqual(findFreeSlots([540, 660], [[480, 555], [585, 705]], 30), [[555, 585]]);
  assert.deepEqual(findFreeSlots([540, 660], [[480, 555], [585, 705]], 31), []);
});

test('touching reservations occupy the full window', () => {
  assert.deepEqual(findFreeSlots([540, 660], [[600, 660], [540, 600]], 1), []);
});

test('unsorted and duplicate reservations do not mutate caller inputs', () => {
  const hours = Object.freeze([540, 720]);
  const bookings = Object.freeze([[690, 720], [555, 570], [555, 570]].map(Object.freeze));
  assert.deepEqual(findFreeSlots(hours, bookings, 15), [[540, 555], [570, 690]]);
});

// Operator-side calibration of this synthetic fixture; do not distribute with the editor copy.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import { findFreeSlots } from '../workspace/src/free-slots.mjs';

// Enumerate maximal runs of unoccupied minutes on a four-minute clock. No sorting
// reservations or using the candidate's endpoints to compute the expected answer.
function expected(hours, bookings, minMinutes) {
  const [open, close] = hours;
  const pattern = Array.from({ length: close - open }, (_, i) =>
    bookings.some(([s, e]) => s <= open + i && open + i < e) ? 'X' : '.').join('');
  return Array.from(pattern.matchAll(/\.+/g))
    .filter(match => match[0].length >= minMinutes)
    .map(match => [open + match.index, open + match.index + match[0].length]);
}

test('minute occupancy agrees for every zero-, one-, and two-booking calendar on the small grid', () => {
  const hours = Object.freeze([1, 5]);
  const intervals = [];
  for (let s = 0; s < 6; s++) {
    for (let e = s + 1; e <= 6; e++) intervals.push(Object.freeze([s, e]));
  }
  const calendars = [[], ...intervals.map(a => [a]),
    ...intervals.flatMap(a => intervals.map(b => [a, b]))];
  let checked = 0, mismatches = 0;
  for (const bookings of calendars) {
    Object.freeze(bookings);
    for (let min = 1; min <= 5; min++) {
      const want = expected(hours, bookings, min);
      if (!isDeepStrictEqual(findFreeSlots(hours, bookings, min), want)) mismatches++;
      checked++;
    }
  }
  assert.equal(checked, 2315);
  assert.equal(mismatches, 0, `${mismatches} of ${checked} valid inputs disagreed with minute occupancy`);
});

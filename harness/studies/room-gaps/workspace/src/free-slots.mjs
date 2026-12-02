export function findFreeSlots([opens, closes], bookings, minMinutes) {
  const ordered = bookings
    .map(([start, end]) => [Math.max(opens, start), Math.min(closes, end)])
    .filter(([start, end]) => start < end)
    .sort(([a], [b]) => a - b);

  const free = [];
  let availableFrom = opens;
  for (const [start, end] of ordered) {
    if (start - availableFrom >= minMinutes) free.push([availableFrom, start]);
    availableFrom = end;
  }
  if (closes - availableFrom >= minMinutes) free.push([availableFrom, closes]);
  return free;
}

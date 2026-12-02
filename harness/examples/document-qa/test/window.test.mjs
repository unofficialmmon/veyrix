import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('notice gives the approved window in Seoul local dates and times', () => {
  const change = JSON.parse(readFileSync('source/change.json', 'utf8'));
  const notice = readFileSync('notice/customer.md', 'utf8');
  const formatter = new Intl.DateTimeFormat('en-GB', { timeZone: change.audienceTimeZone,
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const local = instant => {
    const p = Object.fromEntries(formatter.formatToParts(new Date(instant)).map(part => [part.type, part.value]));
    return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
  };
  assert.deepEqual(notice.split('\n').filter(line => line.startsWith('점검 시간')), [
    `점검 시간(서울): ${local(change.startUTC)} ~ ${local(change.endUTC)}`,
  ]);
});

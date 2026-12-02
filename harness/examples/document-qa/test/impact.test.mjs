import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('notice identifies the change and lists its approved service impacts', () => {
  const change = JSON.parse(readFileSync('source/change.json', 'utf8'));
  const notice = readFileSync('notice/customer.md', 'utf8');
  const lines = notice.split('\n');
  assert.equal(lines[0], `# 보고서 서비스 점검 안내 (${change.changeId})`);
  const rows = lines.filter(line => line.trim().startsWith('|'));
  assert.deepEqual(rows, ['| 기능 | 점검 중 상태 |', '| --- | --- |',
    ...Object.entries(change.services).map(([service, impact]) => `| ${service} | ${impact} |`)]);
});

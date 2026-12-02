import path from 'node:path';
import { requiredLeafTracker } from './test-expectations.ts';
import type { TestExpectations, TestExpectationResult } from './test-expectations.ts';

export interface TestCounts { passed: number; failed: number; skipped: number; todo: number; cancelled: number; total: number }
interface TestNode { name: string; type: 'test' | 'suite'; outcome: keyof Omit<TestCounts, 'total'>; children: TestNode[] }
export type ParseResult = { complete: true; tests: TestCounts; testExpectations?: TestExpectationResult } | { complete: false; reason: 'INCOMPLETE_OR_UNSUPPORTED_TAP' };
const empty = (): TestCounts => ({ passed: 0, failed: 0, skipped: 0, todo: 0, cancelled: 0, total: 0 });

/** Narrow Node 24.15.0 TAP dialect, explicit test files. Never use footer pass as eligible count. */
export function parseNodeTap(output: string, testFiles: string | readonly string[], cwd: string, expectations?: TestExpectations): ParseResult {
  try {
    if (output.includes('\0')) throw Error();
    const lines = output.replaceAll('\r\n', '\n').trimEnd().split('\n'); let i = 0;
    if (lines[i++] !== 'TAP version 13') throw Error();
    const skipComments = (indent: number): void => {
      const prefix = ' '.repeat(indent);
      while (i < lines.length && (lines[i] === '' || (lines[i].startsWith(prefix + '# ') && !lines[i].startsWith(prefix + '# Subtest: ') && !/^# (tests|suites|pass|fail|cancelled|skipped|todo|duration_ms) /u.test(lines[i])))) i++;
    };
    const level = (indent: number): TestNode[] => {
      if (indent > 128) throw Error();
      const nodes: TestNode[] = []; const prefix = ' '.repeat(indent);
      for (;;) {
        skipComments(indent);
        if (lines[i]?.startsWith(prefix + '1..')) {
          if (lines[i++] !== `${prefix}1..${nodes.length}`) throw Error();
          return nodes;
        }
        if (!lines[i]?.startsWith(prefix + '# Subtest: ')) throw Error();
        const name = lines[i++].slice((prefix + '# Subtest: ').length);
        if (!name) throw Error();
        skipComments(indent + 4);
        const children = lines[i]?.startsWith(prefix + '    # Subtest: ') ? level(indent + 4) : [];
        skipComments(indent);
        const match = /^( *)(ok|not ok) (\d+) - (.*?)(?: # (SKIP|TODO)(?: .*)?)?$/u.exec(lines[i++] ?? '');
        if (!match || match[1].length !== indent || Number(match[3]) !== nodes.length + 1 || match[4] !== name) throw Error();
        let type: TestNode['type'] | undefined; let cancelled = false;
        if (lines[i++] !== prefix + '  ---') throw Error();
        let closed = false;
        for (; i < lines.length; i++) {
          const line = lines[i];
          if (line === prefix + '  ...') { closed = true; i++; break; }
          if (!line.startsWith(prefix + '  ')) throw Error();
          const t = new RegExp(`^ {${indent + 2}}type: '(test|suite)'$`, 'u').exec(line);
          if (t) { if (type) throw Error(); type = t[1] as TestNode['type']; }
          if (["cancelledByParent", "testTimeoutFailure", "testAborted"].some(kind => line === prefix + `  failureType: '${kind}'`)) cancelled = true;
        }
        if (!closed || !type) throw Error();
        const outcome = match[5] === 'SKIP' ? 'skipped' : match[5] === 'TODO' ? 'todo' : cancelled ? 'cancelled' : match[2] === 'ok' ? 'passed' : 'failed';
        nodes.push({ name, type, outcome, children });
      }
    };
    const roots = level(0);
    const footer: Record<string, number> = {};
    for (const key of ['tests', 'suites', 'pass', 'fail', 'cancelled', 'skipped', 'todo']) {
      const m = new RegExp(`^# ${key} (\\d+)$`, 'u').exec(lines[i++] ?? '');
      if (!m) throw Error(); footer[key] = Number(m[1]);
    }
    if (!/^# duration_ms \d+(?:\.\d+)?$/u.test(lines[i++] ?? '') || i !== lines.length) throw Error();
    const all: TestNode[] = [];
    const files = typeof testFiles === 'string' ? [testFiles] : testFiles;
    const wrappers = new Set(files.flatMap(file => [file, path.resolve(cwd, file), path.relative(cwd, path.resolve(cwd, file))]));
    const tracker = expectations ? requiredLeafTracker(expectations) : undefined;
    const walk = (nodes: TestNode[], parents: string[] = [], ancestorsPassed = true): void => {
      for (const n of nodes) {
        all.push(n);
        const names = [...parents, n.name];
        if (tracker && n.type === 'test' && n.children.length === 0 && !wrappers.has(n.name)) tracker.observe(names, ancestorsPassed && n.outcome === 'passed');
        walk(n.children, names, ancestorsPassed && n.outcome === 'passed');
      }
    };
    walk(roots);
    const raw = empty(); const tests = empty(); let suites = 0;
    for (const n of all) {
      if (n.type === 'suite') { suites++; continue; }
      raw[n.outcome]++; raw.total++;
      // A file wrapper is a process outcome, not an executed eligible leaf test.
      const wrapper = wrappers.has(n.name);
      if (!wrapper && n.children.length === 0) { tests[n.outcome]++; tests.total++; }
    }
    if (footer.tests !== raw.total || footer.suites !== suites || footer.pass !== raw.passed || footer.fail !== raw.failed || footer.cancelled !== raw.cancelled || footer.skipped !== raw.skipped || footer.todo !== raw.todo) throw Error();
    return { complete: true, tests, ...(tracker ? { testExpectations: tracker.result() } : {}) };
  } catch { return { complete: false, reason: 'INCOMPLETE_OR_UNSUPPORTED_TAP' }; }
}

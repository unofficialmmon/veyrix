import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixture, testGate } from './helpers.ts';
import { loadPlan } from '../src/config.ts';
import { formatPlan } from '../src/terminal.ts';
import { terminal } from './terminal-fixture.ts';

const cli = fileURLToPath(new URL('../dist/src/cli.js', import.meta.url));
const pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
const env = { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR, PYTHONDONTWRITEBYTECODE: '1' };
async function noStore(state: string) { await assert.rejects(fs.stat(state), { code: 'ENOENT' }); }

test('guided run: real PTY, default cwd and single gate, no dispatch/store before y; readable pass', async () => {
  const f = await fixture(); let p: ReturnType<typeof terminal> | undefined;
  try {
    await f.put('test/pass.test.mjs', "import{test}from'node:test';import fs from'node:fs';test('works',()=>fs.writeFileSync('marker','done')); ");
    await f.save(); const bytes = await fs.readFile(f.configPath);
    p = terminal(f.workspace, ['run', '--state-dir', f.state]);
    const shown = await p.until('[y/N]:');
    assert.match(shown, /Gate: unit/); assert.match(shown, /샌드박스/); assert.match(shown, /복사·입력 불필요/);
    assert.match(shown, /소스·테스트 파일 내용은 계획 지문에 포함되지 않습니다/);
    await noStore(f.state); await assert.rejects(fs.stat(path.join(f.workspace, 'marker')));
    p.send({ input: 'y\n' }); const result = await p.closed;
    assert.equal(result.code, 0, result.output); assert.match(result.output, /결과: ACTUAL_PASS/); assert.match(result.output, /통과 1 \/ 실패 0/);
    assert.match(result.output, /기록 ID:/); assert.match(result.output, /freshness: UNKNOWN \/ completion: UNAVAILABLE \/ isolation: none/);
    assert.equal(await fs.readFile(path.join(f.workspace, 'marker'), 'utf8'), 'done');
    assert.deepEqual(await fs.readFile(f.configPath), bytes);
  } finally { await p?.stop(); await f.clean(); }
});

test('guided run: empty/no/arbitrary input, EOF, Ctrl-C and SIGTERM never authorize', async () => {
  const f = await fixture();
  try {
    await f.save();
    for (const message of [{ input: '\n' }, { input: 'n\n' }, { input: 'yes please\n' }, { input: 'yeſ\n' }, { input: '\x04' }, { input: '\x03' }, { signal: 'SIGTERM' }]) {
      const p = terminal(f.workspace, ['run', '--state-dir', f.state]);
      try {
        await p.until('[y/N]:'); p.send(message);
        const result = await p.closed;
        assert.equal(result.code, 2, result.output); assert.match(result.output, /APPROVAL_CANCELLED/);
        assert.doesNotMatch(result.output, /실행 중:/); await noStore(f.state);
      } finally { await p.stop(); }
    }
  } finally { await f.clean(); }
});

test('guided run refuses piped yes, approval overrides and auto-yes flags', async () => {
  const f = await fixture();
  try {
    await f.save();
    for (const flags of [[], ['--yes'], ['--approve', 'sha256:forged'], ['--gate', 'unit', '--gate', 'unit']]) {
      const child = spawn(process.execPath, [cli, 'run', '--workspace', f.workspace, '--state-dir', f.state, ...flags], { env, stdio: ['pipe', 'pipe', 'pipe'] });
      let output = ''; child.stdout.on('data', b => output += b); child.stdin.on('error', () => {});
      const done = new Promise<number | null>(resolve => child.once('close', resolve)); child.stdin.end('y\n');
      assert.equal(await done, 2); assert.match(output, flags.length ? /INVALID_CLI_ARGUMENTS/ : /INTERACTIVE_TTY_REQUIRED/);
      await noStore(f.state);
    }
  } finally { await f.clean(); }
});

test('both streams must be terminals, even with piped yes or a controlling TTY', async () => {
  const f = await fixture();
  try {
    await f.save();
    for (const mode of ['input', 'output'] as const) {
      const p = terminal(f.workspace, ['run', '--state-dir', f.state], mode);
      try {
        const result = await p.closed; assert.equal(result.code, 2, result.output);
        assert.match(result.output, /INTERACTIVE_TTY_REQUIRED/); assert.doesNotMatch(result.output, /\[y\/N\]:/); await noStore(f.state);
      } finally { await p.stop(); }
    }
  } finally { await f.clean(); }
});

test('guided run cannot enable trust or waive required controls; refuses before prompting', async () => {
  const f = await fixture();
  try {
    for (const [trusted, controls, reason] of [[false, [], 'PROJECT_CODE_NOT_TRUSTED'], [true, ['network-denial'], 'REQUIRED_CONTROLS_UNSUPPORTED']] as const) {
      f.config.execution = { trustedProjectCode: trusted, requiredControls: [...controls] }; await f.save();
      const bytes = await fs.readFile(f.configPath); const p = terminal(f.workspace, ['run', '--state-dir', f.state]);
      try {
        const result = await p.closed; assert.equal(result.code, 2); assert.match(result.output, new RegExp(reason));
        assert.doesNotMatch(result.output, /\[y\/N\]:/); await noStore(f.state); assert.deepEqual(await fs.readFile(f.configPath), bytes);
      } finally { await p.stop(); }
    }
  } finally { await f.clean(); }
});

test('guided confirmation binds displayed digest: config drift or required-controls change does not dispatch', async () => {
  const f = await fixture();
  try {
    for (const change of ['command', 'controls']) {
      f.config.gates.unit = testGate(); f.config.execution.requiredControls = []; await f.save();
      const p = terminal(f.workspace, ['run', '--state-dir', f.state]);
      try {
        await p.until('[y/N]:');
        if (change === 'command') f.config.gates.unit.argv[2] = 'test/fail.test.mjs';
        else f.config.execution.requiredControls = ['network-denial'];
        await f.save(); p.send({ input: 'yes\n' });
        const result = await p.closed; assert.equal(result.code, 2, result.output); assert.match(result.output, /PLAN_DRIFT/);
        assert.doesNotMatch(result.output, /실행 중:/); await noStore(f.state);
      } finally { await p.stop(); }
    }
  } finally { await f.clean(); }
});

test('multiple gates require selection; only selected gate runs and failure exits 1', async () => {
  const f = await fixture();
  try {
    f.config.gates.other = testGate('test/fail.test.mjs'); await f.save();
    for (const selection of [[], ['--gate', 'missing'], ['--gate', 'other']]) {
      const p = terminal(f.workspace, ['run', '--state-dir', f.state, ...selection]);
      try {
        if (selection[1] === 'other') { const output = await p.until('[y/N]:'); assert.match(output, /Gate: other/); p.send({ input: 'YES\n' }); }
        const result = await p.closed;
        assert.equal(result.code, selection[1] === 'other' ? 1 : 2, result.output);
        if (selection[1] === 'other') { assert.match(result.output, /ACTUAL_FAIL/); assert.match(result.output, /실패 1/); assert.equal((await fs.readdir(path.join(f.state, 'runs'))).length, 1); }
        else { assert.match(result.output, /GATE_REQUIRED|INVALID_GATE_SELECTION/); await noStore(f.state); }
      } finally { await p.stop(); }
    }
  } finally { await f.clean(); }
});

test('guided Ctrl-C during execution uses existing abort/cleanup, not a success', async () => {
  const f = await fixture(); let p: ReturnType<typeof terminal> | undefined;
  try {
    f.config.gates.unit = await f.program('long.mjs', "import fs from'node:fs';fs.writeFileSync('started','yes');setTimeout(()=>{},8000);");
    f.config.gates.unit.timeoutMs = 10000; await f.save();
    p = terminal(f.workspace, ['run', '--state-dir', f.state]); await p.until('[y/N]:'); p.send({ input: 'y\n' });
    let started = false;
    for (let i = 0; i < 200; i++) { try { await fs.stat(path.join(f.workspace, 'started')); started = true; break; } catch { await pause(20); } }
    assert.ok(started); p.send({ signal: 'SIGINT' }); const result = await p.closed;
    assert.equal(result.code, 1, result.output); assert.match(result.output, /ACTUAL_FAIL/); assert.match(result.output, /CANCELLED/);
    const [id] = await fs.readdir(path.join(f.state, 'runs'));
    const evidence = JSON.parse(await fs.readFile(path.join(f.state, 'runs', id, 'evidence.json'), 'utf8'));
    assert.equal(evidence.execution.cleanupConfirmed, true); assert.equal(evidence.execution.cleanupScope, 'observed-linux-process-group-only');
    assert.deepEqual(await fs.readdir(path.join(f.state, 'locks')), []);
  } finally { await p?.stop(); await f.clean(); }
});

test('guided missing-file diagnostics and help do not dispatch or create evidence', async () => {
  const f = await fixture();
  try {
    f.config.gates.unit.argv[2] = 'test/missing.test.mjs'; await f.save();
    for (const args of [['run', '--state-dir', f.state], ['--help']]) {
      const p = terminal(f.workspace, args);
      try {
        const result = await p.closed;
        assert.equal(result.code, args[0] === 'run' ? 2 : 0, result.output);
        if (args[0] === 'run') { assert.match(result.output, /PATH_NOT_FOUND/); assert.ok(result.output.includes('test/missing.test.mjs')); }
        else { assert.match(result.output, /run/); assert.match(result.output, /inspect/); assert.match(result.output, /verify/); assert.match(result.output, /report/); }
        assert.doesNotMatch(result.output, /\[y\/N\]:/); await noStore(f.state);
      } finally { await p.stop(); }
    }
  } finally { await f.clean(); }
});

test('plan preview hides environment values and escapes terminal-control/line/bidi injection', async () => {
  const f = await fixture();
  try {
    f.config.gates.unit = await f.program('check.mjs', 'process.exit(0)');
    f.config.gates.unit.env = { TOKEN: 'synthetic-secret-987' };
    f.config.gates.unit.argv = ['synthetic-secret-987', '\x1b[2J\nspoof\rline\u202e\u009b']; await f.save();
    const text = formatPlan(await loadPlan(f.workspace, f.configPath), 'unit', f.state);
    assert.ok(!text.includes('synthetic-secret-987')); assert.ok(!text.includes('\x1b')); assert.ok(!text.includes('\u202e')); assert.ok(!text.includes('\u009b'));
    assert.match(text, /\\u001b/); assert.match(text, /\\nspoof\\rline/); assert.match(text, /\\u\{202e\}/); assert.match(text, /TOKEN/);
  } finally { await f.clean(); }
});

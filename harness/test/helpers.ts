import * as fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createVerifier, loadPlan } from '../src/verifier.ts';
import type { Config, Gate } from '../src/config.ts';

export const testGate = (file = 'test/pass.test.mjs'): Gate => ({ kind: 'command', claimKind: 'test', executable: 'node', argv: ['--test','--test-reporter=tap', file], cwd: '.', env: {}, envPassthrough: [], home: 'temp', parser: 'node-test-tap-v1', minimumTests: 1, timeoutMs: 5000, maxOutputBytes: 1048576, waivable: false });
export async function fixture() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vh-test-')); const workspace = path.join(root, 'workspace'); const state = path.join(root, 'state');
  await fs.mkdir(path.join(workspace, 'test'), { recursive: true }); await fs.mkdir(path.join(workspace, '.veyrix-harness'));
  const put = async (file: string, content: string) => { const target = path.join(workspace, file); await fs.mkdir(path.dirname(target), { recursive: true }); await fs.writeFile(target, content); return target; };
  await put('test/pass.test.mjs', "import {test} from 'node:test'; test('works',()=>{});\n");
  await put('test/fail.test.mjs', "import {test} from 'node:test'; import assert from 'node:assert/strict'; test('fails',()=>assert.equal(1,2));\n");
  const config: Config = { schemaVersion: 1, recordType: 'verifier-config', projectId: 'fixture', execution: { requiredControls: [], trustedProjectCode: true }, gates: { unit: testGate() } };
  const configPath = path.join(workspace, '.veyrix-harness/config.json');
  const save = () => fs.writeFile(configPath, JSON.stringify(config));
  const prepare = async (approval?: string, gates?: string[]) => { await save(); const plan = await loadPlan(workspace, configPath); return createVerifier({ workspace, configPath, stateRoot: state, approvedPlanDigest: approval ?? plan.planDigest, allowedGateIds: gates ?? Object.keys(config.gates) }); };
  const program = async (name: string, body: string): Promise<Gate> => {
    const file = await put(name, `#!${process.execPath}\n${body}\n`); await fs.chmod(file, 0o700);
    return { ...testGate(), claimKind: 'check', executable: file, argv: [], parser: 'exit-code-v1', minimumTests: undefined };
  };
  const clean = () => fs.rm(root, { recursive: true, force: true });
  return { root, workspace, state, config, configPath, save, prepare, put, program, clean };
}

import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { dockerFixture } from './docker-fixture.ts';
import { createTask, approveTask } from '../src/tasks.ts';
import { localProfileDigest } from '../src/local-profile.ts';
import type { HostBinding, LocalPolicy } from '../src/local-policy.ts';
export async function localFixture(policy: LocalPolicy = { profile: 'local-operator-v1', maxVerificationMs: 30000, attemptWindowMs: 10000 }) {
  const f = await dockerFixture(); delete f.config.execution.backend; await f.save();
  const context = { workspace: f.workspace, configPath: f.configPath, stateRoot: f.state };
  const create = (id = 'local') => createTask(context, { id, title: 'Local operator', goal: 'bounded local verification', declaredModifyPaths: [], gateIds: ['unit'], maxAttempts: 5, localPolicy: policy });
  const approve = async (contract: Awaited<ReturnType<typeof create>>) => approveTask(context, contract.id, contract.integrityDigest, undefined, { channel: 'operator-cli', processNonce: randomUUID() });
  const host = async (kind: 'operator-cli' | 'pi-cli' = 'operator-cli'): Promise<HostBinding> => ({ host: kind, frontend: kind === 'pi-cli' ? 'rpc' : 'cli', version: kind === 'pi-cli' ? '1.4.0' : process.version,
    sessionId: randomUUID(), processId: process.pid, processNonce: randomUUID(), profileDigest: await localProfileDigest(kind) });
  const archive = async (name: string) => {
    if (process.env.VH_LOCAL_ARTIFACTS) { const dir = path.join(process.env.VH_LOCAL_ARTIFACTS, name); await fs.mkdir(path.dirname(dir), { recursive: true }); await fs.cp(f.root, dir, { recursive: true }); }
    await f.clean();
  };
  return { ...f, context, create, approve, host, archive };
}

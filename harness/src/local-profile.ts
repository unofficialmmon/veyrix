import * as fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { byteDigest, digest, exact, Rejected } from './config.ts';

// Fixed Harness files only; never derive reads from a workspace or model field.
const modules = ['config', 'runner', 'store', 'tap', 'redact', 'verifier', 'terminal', 'cli', 'task-cli', 'task-store', 'tasks',
  'task-verifier', 'observation', 'input-check', 'git-index', 'materialize', 'docker-backend', 'diagnose', 'local-policy', 'local-profile', 'local-session', 'session-lease',
  'coding-policy', 'coding', 'launch-pi', 'managed-ownership', 'runtime-policy', 'tsx-runtime', 'file-diagnose', 'effect-review', 'usage-policy', 'usage', 'test-expectations', 'acceptance', 'task-transition', 'test-inputs', 'handoff', 'detached-review', 'workflow', 'run-binding', 'work'];
export async function localProfileDigest(host: 'operator-cli' | 'pi-cli'): Promise<string> {
  const own = fileURLToPath(import.meta.url), ext = path.extname(own), directory = path.dirname(own);
  const files = [...modules.map(name => path.join(directory, name + ext)), path.join(directory, '../pi/extension' + ext), path.join(directory, '../pi/native-tools' + ext)];
  const hashes: Record<string, string> = {}; let total = 0;
  for (const file of files) {
    const target = await exact(file, 'file'); const st = await fs.stat(target);
    if (st.size > 524288 || (total += st.size) > 2097152) throw new Rejected('LOCAL_PROFILE_UNSUPPORTED');
    const bytes = await fs.readFile(target); if (bytes.length !== st.size) throw new Rejected('LOCAL_PROFILE_CHANGED');
    hashes[path.relative(directory, target)] = byteDigest(bytes);
  }
  return digest({ profile: 'local-verifier-only-v1', host, node: process.version, modelTool: 'vh_verify-gate-id-only', hostMutation: 'unavailable', files: hashes });
}

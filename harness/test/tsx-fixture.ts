import * as fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Config } from '../src/config.ts';
import { RUNTIME_ROOTS, TSX_RUNTIME_PROFILE } from '../src/runtime-policy.ts';

export function dockerTsxConfig(config: Config): void {
  if (config.snapshot?.profile !== 'workspace-inputs-v2') throw Error('test requires v2');
  config.snapshot.runtime = {profile:TSX_RUNTIME_PROFILE};
  config.snapshot.dependencyRoots = [...RUNTIME_ROOTS];
  config.gates.unit.argv = ['--import','tsx','--test','--test-reporter=tap','test/runtime.test.ts'];
  config.gates.unit.timeoutMs = 10000;
}
// Only test-owned workspaces; no install scripts, external project or global package lookup.
export async function fixtureTsx(workspace: string): Promise<void> {
  const modules = fileURLToPath(new URL('../node_modules/', import.meta.url));
  for (const name of ['tsx', 'esbuild', `@esbuild/${process.platform}-${process.arch}`]) {
    const target = path.join(workspace, 'node_modules', name);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.cp(path.join(modules, name), target, { recursive: true });
  }
}

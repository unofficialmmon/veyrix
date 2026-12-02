import * as fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fixture } from './helpers.ts';
import { DOCKER_IMAGE } from '../src/config.ts';
import type { DockerBackend } from '../src/config.ts';
const exec = promisify(execFile);
export function dockerSettings(actual = false): DockerBackend {
  if (actual && (!process.env.VH_DOCKER_CLIENT || !process.env.VH_DOCKER_SOCKET || !process.env.VH_DOCKER_DAEMON_ID)) throw Error('Explicit VH_DOCKER_CLIENT/SOCKET/DAEMON_ID required; no discovery/pull/fallback');
  return { profile: 'docker-input-image-v1', client: actual ? process.env.VH_DOCKER_CLIENT! : process.execPath,
    socket: actual ? process.env.VH_DOCKER_SOCKET! : '/tmp/absent-docker.sock', daemonId: actual ? process.env.VH_DOCKER_DAEMON_ID! : 'fixture-daemon',
    image: DOCKER_IMAGE, platform: 'linux/amd64' };
}
export async function dockerFixture(actual = false) {
  const f = await fixture();
  f.config.execution.backend = dockerSettings(actual);
  f.config.snapshot = { profile: 'workspace-inputs-v2', readPaths: ['.'], excludePaths: [], dependencyRoots: [], outputPaths: [] };
  for (const args of [['init', '-q', '--object-format=sha1', '--template='], ['add', '--', 'test']]) await exec('/usr/bin/git', ['-c', 'core.hooksPath=/dev/null', ...args], {
    cwd: f.workspace, env: { PATH: '/usr/bin:/bin', HOME: f.root, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' },
  });
  await f.save(); return f;
}
export async function archiveFixture(f: Awaited<ReturnType<typeof dockerFixture>>, name: string): Promise<void> {
  if (process.env.VH_DOCKER_ARTIFACTS) {
    const target = path.join(process.env.VH_DOCKER_ARTIFACTS, name);
    await fs.mkdir(path.dirname(target), { recursive: true }); await fs.cp(f.root, target, { recursive: true, errorOnExist: true, force: false });
  }
  await f.clean();
}

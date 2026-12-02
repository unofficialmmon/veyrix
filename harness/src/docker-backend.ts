import { spawn } from 'node:child_process';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { byteDigest, digest, DOCKER_IMAGE, exact, Rejected } from './config.ts';
import type { DockerBackend, Plan } from './config.ts';
import type { Observation, Execution } from './runner.ts';
import type { Materialization } from './materialize.ts';
import { IMAGE_WORKSPACE } from './materialize.ts';

export const DOCKER_ENGINE = '29.4.1';
const hash = /^sha256:[a-f0-9]{64}$/u, cid = /^[a-f0-9]{64}$/u;
const label = 'io.veyrix.run';
export const DAEMON_FORMAT = '{' + ['ID', 'ServerVersion', 'OSType', 'Architecture', 'CgroupVersion', 'CgroupDriver', 'MemoryLimit', 'PidsLimit', 'SecurityOptions'].map(k => `"${k}":{{json .${k}}}`).join(',') + '}';
export interface DockerIdentity {
  profile: 'docker-input-image-v1'; baseImage: string; inputImage: string | null;
  manifestDigest: string; archiveDigest: string; daemonId: string; engineVersion: string;
  platform: 'linux/amd64'; containerId: string | null;
}
export interface DockerJournal {
  schemaVersion: 1; recordType: 'verifier-docker-operation'; runId: string; phase: string;
  workspaceId: string; planDigest: string; configDigest: string;
  endpoint: string; daemonId: string; stageName: string; runnerName: string; imageTag: string;
  stageId: string | null; runnerId: string | null; imageId: string | null;
  manifestDigest: string; archiveDigest: string;
}
interface Reply { code: number | null; stdout: string; stderr: string; bytes: number; interrupted: 'timeout' | 'cancelled' | 'output-limit' | null }
export class DockerClient {
  readonly backend: DockerBackend; readonly home: string;
  constructor(backend: DockerBackend, home: string) { this.backend = backend; this.home = home; }
  async call(args: string[], options: { input?: Buffer; timeoutMs?: number; maxBytes?: number; signal?: AbortSignal } = {}): Promise<Reply> {
    const max = options.maxBytes ?? 524288, timeout = options.timeoutMs ?? 15000;
    return new Promise((resolve, reject) => {
      const out: Buffer[] = [], err: Buffer[] = []; let bytes = 0, settled = false;
      let interrupted: Reply['interrupted'] = null;
      const child = spawn(this.backend.client, ['--host', 'unix://' + this.backend.socket, ...args], {
        shell: false, detached: true, cwd: this.home, stdio: ['pipe', 'pipe', 'pipe'],
        env: { HOME: this.home, DOCKER_CONFIG: this.home, DOCKER_API_VERSION: '1.54', PATH: '/usr/bin:/bin' },
      });
      let hard: NodeJS.Timeout | undefined;
      const finish = (code: number | null) => {
        if (settled) return; settled = true; clearTimeout(timer); clearTimeout(hard); options.signal?.removeEventListener('abort', cancel);
        resolve({ code, stdout: Buffer.concat(out).toString('utf8'), stderr: Buffer.concat(err).toString('utf8'), bytes, interrupted });
      };
      const interrupt = (why: NonNullable<Reply['interrupted']>) => {
        if (interrupted || settled) return; interrupted = why;
        if (child.pid) try { process.kill(-child.pid, 'SIGKILL'); } catch { /* Ambiguity is retained below. */ }
        hard = setTimeout(() => { child.stdin.destroy(); child.stdout.destroy(); child.stderr.destroy(); finish(null); }, 1000);
      };
      const cancel = () => interrupt('cancelled');
      const timer = setTimeout(() => interrupt('timeout'), timeout);
      const capture = (chunks: Buffer[]) => (b: Buffer) => { bytes += b.length; if (bytes > max) interrupt('output-limit'); else chunks.push(Buffer.from(b)); };
      child.stdout.on('data', capture(out)); child.stderr.on('data', capture(err));
      child.stdin.on('error', () => {}); // EPIPE is represented by close/status, never an unhandled process error.
      child.once('error', () => { if (!settled) { settled = true; clearTimeout(timer); clearTimeout(hard); options.signal?.removeEventListener('abort', cancel); reject(new Rejected('DOCKER_CLIENT_ERROR')); } });
      child.once('close', code => finish(code));
      options.signal?.addEventListener('abort', cancel, { once: true });
      child.stdin.end(options.input);
      if (options.signal?.aborted) cancel();
    });
  }
  async ok(args: string[], input?: Buffer): Promise<string> {
    const r = await this.call(args, { input });
    if (r.interrupted || r.code !== 0) throw new Rejected('DOCKER_OPERATION_UNCERTAIN');
    return r.stdout.trim();
  }
  async json(args: string[]): Promise<any> { // Runtime validation below, never trust CLI JSON as a typed contract.
    try { return JSON.parse(await this.ok(args)); } catch (e) { if (e instanceof Rejected) throw e; throw new Rejected('DOCKER_INVALID_RESPONSE'); }
  }
}
export function validateDaemon(info: any, backend: DockerBackend): void {
  if (info?.ID !== backend.daemonId || info.ServerVersion !== DOCKER_ENGINE || info.OSType !== 'linux' || info.Architecture !== 'x86_64' ||
    info.CgroupVersion !== '2' || info.CgroupDriver !== 'systemd' || !info.MemoryLimit || !info.PidsLimit ||
    !info.SecurityOptions?.includes('name=rootless') || !info.SecurityOptions?.some((s: unknown) => typeof s === 'string' && s.startsWith('name=seccomp,profile=builtin')))
    throw new Rejected('DOCKER_UNSUPPORTED_DAEMON');
}
export function validateImage(image: any, expected: string): void {
  if (image?.Id !== expected || image.Os !== 'linux' || image.Architecture !== 'amd64' ||
    Object.keys(image.Config?.Volumes ?? {}).length || image.Config?.OnBuild?.length) throw new Rejected('DOCKER_IMAGE_MISMATCH');
}
export function validateContainer(c: any, image: string, runId: string, name: string, readonly: boolean): void {
  const h = c?.HostConfig;
  if (!cid.test(c?.Id ?? '') || c.Image !== image || c.Name !== '/' + name || c.Config?.Labels?.[label] !== runId ||
    c.Config.User !== '65534:65534' || c.Config.OpenStdin || c.Config.Tty || c.Config.Entrypoint?.join() !== '/usr/local/bin/node' ||
    !h || h.Privileged || h.ReadonlyRootfs !== readonly || h.NetworkMode !== 'none' || h.PidMode || h.IpcMode !== 'none' ||
    h.Binds?.length || h.Mounts?.length || h.VolumesFrom?.length || h.Devices?.length || h.CapAdd?.length || h.CapDrop?.join() !== 'ALL' ||
    h.LogConfig?.Type !== 'none' || Object.keys(h.LogConfig.Config ?? {}).length ||
    h.SecurityOpt?.join() !== 'no-new-privileges' || h.Init !== true || h.RestartPolicy?.Name !== 'no' || h.AutoRemove ||
    h.Memory !== 268435456 || h.MemorySwap !== 268435456 || h.PidsLimit !== 64 || h.NanoCpus !== 1000000000 ||
    Object.keys(h.PortBindings ?? {}).length || c.Config.Healthcheck?.Test?.join() !== 'NONE' ||
    Object.keys(h.Tmpfs ?? {}).join() !== '/tmp' || h.Tmpfs['/tmp'] !== 'rw,noexec,nosuid,nodev,size=67108864,mode=1777' ||
    c.Mounts?.some((m: any) => m.Type !== 'tmpfs' || m.Destination !== '/tmp')) throw new Rejected('DOCKER_CONTROL_MISMATCH');
}
function createArgs(name: string, runId: string, image: string, readonly: boolean, cwd: string, argv: string[]): string[] {
  return ['create', '--pull=never', '--platform=linux/amd64', '--name', name, '--label', `${label}=${runId}`,
    ...(readonly ? ['--read-only'] : []), '--network=none', '--ipc=none', '--cap-drop=ALL', '--security-opt=no-new-privileges',
    '--user=65534:65534', '--pids-limit=64', '--memory=268435456', '--memory-swap=268435456', '--cpus=1', '--init', '--no-healthcheck',
    '--restart=no', '--log-driver=none',
    '--tmpfs', '/tmp:rw,noexec,nosuid,nodev,size=67108864,mode=1777', '--env=HOME=/tmp', '--env=TMPDIR=/tmp',
    '--workdir', cwd, '--entrypoint=/usr/local/bin/node', image, ...argv];
}
// Trusted bootstrap checks effective controls before spawning any workspace code.
// It is not a new agent/runtime; only a fixed bounded Node command launcher.
const bootstrap = `const fs=require('node:fs'),os=require('node:os'),cp=require('node:child_process'),crypto=require('node:crypto');
try { const read=p=>fs.readFileSync(p,'utf8').trim(); const s=read('/proc/self/status');
 const root=read('/proc/self/mountinfo').split('\\n').find(l=>l.split(' ')[4]==='/');
 if(process.version!=='v24.15.0'||process.getuid()!==65534||read('/sys/fs/cgroup/memory.max')!=='268435456'||read('/sys/fs/cgroup/pids.max')!=='64'||read('/sys/fs/cgroup/cpu.max')!=='100000 100000'||!/^NoNewPrivs:\\s+1$/m.test(s)||!/^Seccomp:\\s+2$/m.test(s)||!/^CapEff:\\s+0+$/m.test(s)||!root?.split(' ')[5].split(',').includes('ro')||Object.keys(os.networkInterfaces()).some(n=>n!=='lo'))process.exit(125);
 const hash=b=>'sha256:'+crypto.createHash('sha256').update(b).digest('hex');const raw=fs.readFileSync('/vh-control/manifest.json');if(hash(raw)!==process.argv[2])process.exit(125);
 const manifest=JSON.parse(raw);for(const e of manifest.entries){const p='/vh-workspace'+(e.path==='.'?'':'/'+e.path);const st=fs.lstatSync(p);
  if((st.mode&4095)!==e.mode)process.exit(125);
  if(e.kind==='file'){if(!st.isFile()||st.nlink!==1||st.size!==e.size||hash(fs.readFileSync(p))!==e.digest)process.exit(125);}
  else{if(!st.isDirectory())process.exit(125);const prefix=e.path==='.'?'':e.path+'/';const names=manifest.entries.filter(x=>x.path!==e.path&&x.path.startsWith(prefix)&&!x.path.slice(prefix.length).includes('/')).map(x=>x.path.slice(prefix.length)).sort();if(JSON.stringify(fs.readdirSync(p).sort())!==JSON.stringify(names))process.exit(125);}}
 const env={HOME:'/tmp',TMPDIR:'/tmp',PATH:'/usr/local/bin:/usr/bin:/bin'};
 if(manifest.runtime){env.ESBUILD_BINARY_PATH='/vh-workspace/node_modules/@esbuild/linux-x64/bin/esbuild';env.TSX_DISABLE_CACHE='1';env.ESBUILD_WORKER_THREADS='0';}
 const watchdog=Number(process.argv[3]);if(!Number.isInteger(watchdog)||watchdog<0||watchdog>300000)process.exit(125);
 if(watchdog)setTimeout(()=>process.exit(122),watchdog);
 const c=cp.spawn('/usr/local/bin/node',JSON.parse(process.argv[1]),{stdio:['ignore','inherit','inherit'],env});
 c.on('error',()=>process.exit(125));c.on('exit',(code,signal)=>{try{if(Number(read('/sys/fs/cgroup/memory.events').match(/^oom_kill (\\d+)$/m)?.[1]??0)>0)process.exit(124);
 for(const id of fs.readdirSync('/proc')){if(!/^\\d+$/.test(id)||Number(id)===1||Number(id)===process.pid)continue;try{const stat=read('/proc/'+id+'/stat');if(stat.slice(stat.lastIndexOf(')')+2).split(' ')[0]!=='Z')process.exit(123);}catch(e){if(e.code!=='ENOENT')throw e;}}
 }catch{process.exit(125)}process.exit(code===null?126:code)});
} catch { process.exit(125); }`;

export async function runDocker(plan: Plan, gateId: string, input: Materialization, runId: string, home: string,
  save: (journal: DockerJournal) => Promise<void>, signal?: AbortSignal): Promise<Observation & { reason?: string }> {
  const backend = plan.config.execution.backend!; const gate = plan.config.gates[gateId];
  const client = new DockerClient(backend, home);
  const j: DockerJournal = { schemaVersion: 1, recordType: 'verifier-docker-operation', runId, phase: 'intent',
    workspaceId: digest(plan.workspace), planDigest: plan.planDigest, configDigest: plan.configDigest,
    endpoint: backend.socket, daemonId: backend.daemonId, stageName: `vh-${runId}-stage`, runnerName: `vh-${runId}-run`, imageTag: `veyrix-input:${runId}`,
    stageId: null, runnerId: null, imageId: null, manifestDigest: input.manifestDigest, archiveDigest: input.archiveDigest };
  const identity: DockerIdentity = { profile: 'docker-input-image-v1', baseImage: backend.image, inputImage: null,
    manifestDigest: input.manifestDigest, archiveDigest: input.archiveDigest, daemonId: backend.daemonId, engineVersion: DOCKER_ENGINE,
    platform: 'linux/amd64', containerId: null };
  let startedAt = new Date().toISOString(), start = performance.now(), uncertain = false, cleanupConfirmed = true, spawned = false;
  let stdout = '', stderr = '', outputBytes = 0, exitCode: number | null = null, outcome: Execution['outcome'] = 'unknown', reason: string | undefined;
  const checkpoint = async (phase: string) => { j.phase = phase; await save(structuredClone(j)); };
  const inspect = (id: string) => client.json(['container', 'inspect', id]).then(a => a[0]);
  const mutate = async (args: string[], body?: Buffer) => { uncertain = true; cleanupConfirmed = false; return client.ok(args, body); };
  const cancel = () => { if (signal?.aborted) throw new Rejected('CANCELLED_BEFORE_DISPATCH'); };
  try {
    cancel();
    await exact(path.dirname(backend.socket), 'directory'); const socket = await fs.lstat(backend.socket);
    if (!socket.isSocket() || socket.uid !== process.getuid!()) throw new Rejected('INVALID_DOCKER_ENDPOINT');
    if (byteDigest(await fs.readFile(await exact(backend.client, 'file'))) !== plan.backendIdentity) throw new Rejected('PLAN_DRIFT');
    validateDaemon(await client.json(['info', '--format', DAEMON_FORMAT]), backend);
    validateImage((await client.json(['image', 'inspect', backend.image]))[0], DOCKER_IMAGE);
    cancel(); await checkpoint('intent');
    const stage = await mutate(createArgs(j.stageName, runId, backend.image, false, '/', ['--version']));
    if (!cid.test(stage)) throw new Rejected('DOCKER_INVALID_RESPONSE'); j.stageId = stage;
    const s = await inspect(stage); validateContainer(s, backend.image, runId, j.stageName, false);
    if (s.State.Status !== 'created') throw new Rejected('DOCKER_CONTROL_MISMATCH');
    uncertain = false; await checkpoint('stage-created'); cancel();
    await mutate(['cp', '-', `${stage}:/`], input.archive); uncertain = false; await checkpoint('uploaded'); cancel();
    const image = await mutate(['commit', stage, j.imageTag]);
    if (!hash.test(image)) throw new Rejected('DOCKER_INVALID_RESPONSE'); j.imageId = image; identity.inputImage = image;
    const img = (await client.json(['image', 'inspect', image]))[0]; validateImage(img, image);
    if (img.Config.Labels?.[label] !== runId) throw new Rejected('DOCKER_OWNERSHIP_MISMATCH');
    uncertain = false; await checkpoint('image-created'); cancel();
    const runner = await mutate(createArgs(j.runnerName, runId, image, true, path.posix.join(IMAGE_WORKSPACE, gate.cwd), ['-e', bootstrap, JSON.stringify(plan.bindings[gateId].executionArgv ?? gate.argv), input.manifestDigest, String(backend.watchdog ? gate.timeoutMs : 0)]));
    if (!cid.test(runner)) throw new Rejected('DOCKER_INVALID_RESPONSE'); j.runnerId = runner; identity.containerId = runner;
    const c = await inspect(runner); validateContainer(c, image, runId, j.runnerName, true);
    if (c.State.Status !== 'created') throw new Rejected('DOCKER_CONTROL_MISMATCH');
    uncertain = false; await checkpoint('runner-created'); cancel();
    validateDaemon(await client.json(['info', '--format', DAEMON_FORMAT]), backend);
    cancel(); await checkpoint('starting'); cancel(); startedAt = new Date().toISOString(); start = performance.now();
    const r = await client.call(['start', '--attach', runner], { timeoutMs: gate.timeoutMs, maxBytes: gate.maxOutputBytes, signal });
    stdout = r.stdout; stderr = r.stderr; outputBytes = r.bytes;
    // Killing the CLI is NOT killing a container. Query the owned container and explicitly kill it if needed.
    let state = await inspect(runner); validateContainer(state, image, runId, j.runnerName, true);
    spawned = !!state.State.StartedAt && !state.State.StartedAt.startsWith('0001-');
    if (state.State.Running) { await client.ok(['kill', '--signal=KILL', runner]); state = await inspect(runner); }
    if (state.State.Running || state.State.Restarting || state.State.Dead) throw new Rejected('DOCKER_CLEANUP_UNCONFIRMED');
    exitCode = state.State.ExitCode; outcome = r.interrupted ?? 'exited';
    if (!spawned || state.State.Error || (!r.interrupted && r.code !== exitCode)) { outcome = 'unknown'; reason = 'DOCKER_EXECUTION_UNCONFIRMED'; }
    if (state.State.OOMKilled || (!r.interrupted && exitCode === 124)) { outcome = 'unknown'; reason = 'DOCKER_RESOURCE_LIMIT'; }
    if (!r.interrupted && exitCode === 122 && backend.watchdog) outcome = 'timeout';
    if (!r.interrupted && exitCode === 123) outcome = 'descendants';
    if (!r.interrupted && exitCode === 125) { outcome = 'unknown'; reason = 'DOCKER_BOOTSTRAP_OR_GATE_REJECTED'; }
    await checkpoint('stopped');
  } catch (error) {
    reason = error instanceof Rejected ? error.code : 'DOCKER_OPERATION_FAILED'; outcome = signal?.aborted ? 'cancelled' : 'unknown';
  }
  try {
    // Ambiguous create/commit responses never cause name-based adoption, retry, or pruning.
    if (uncertain) throw new Rejected('DOCKER_OPERATION_UNCERTAIN');
    if (j.stageId || j.runnerId || j.imageId) validateDaemon(await client.json(['info', '--format', DAEMON_FORMAT]), backend);
    for (const [id, name, image, readonly] of [[j.runnerId, j.runnerName, j.imageId, true], [j.stageId, j.stageName, backend.image, false]] as const) {
      if (!id || !image) continue;
      const c = await inspect(id); validateContainer(c, image, runId, name, readonly);
      await client.ok(['rm', '--force', id]);
    }
    if (j.imageId) {
      const image = (await client.json(['image', 'inspect', j.imageId]))[0]; validateImage(image, j.imageId);
      if (image.Config.Labels?.[label] !== runId || image.RepoTags?.join() !== j.imageTag) throw new Rejected('DOCKER_OWNERSHIP_MISMATCH');
      await client.ok(['image', 'rm', '--no-prune', j.imageId]);
    }
    cleanupConfirmed = true;
    if (j.stageId || j.runnerId || j.imageId) await checkpoint('cleaned');
  } catch { cleanupConfirmed = false; reason = 'DOCKER_NEEDS_RECONCILIATION'; }
  if (!cleanupConfirmed) await checkpoint('needs-reconciliation').catch(() => {});
  return { execution: { startedAt, endedAt: new Date().toISOString(), durationMs: performance.now() - start,
    exitCode, signal: null, outcome, outputBytes, cleanupConfirmed, spawned, cleanupScope: 'owned-docker-resources-only', backend: identity },
    stdout, stderr, ...(reason ? { reason } : {}) };
}

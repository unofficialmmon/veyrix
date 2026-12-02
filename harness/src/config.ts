import { Ajv2020 } from 'ajv/dist/2020.js';
import * as fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { bindRuntime } from './tsx-runtime.ts';
import { RUNTIME_ROOTS, TSX_RUNTIME_PROFILE } from './runtime-policy.ts';
import type { RuntimePolicy, RuntimeBinding } from './runtime-policy.ts';
import { testExpectationsSchema, validTestExpectations } from './test-expectations.ts';
import type { TestExpectations } from './test-expectations.ts';
import { testInputsSchema, validTestInputs } from './test-inputs.ts';
import type { TestInputs } from './test-inputs.ts';

export const NODE_VERSION = 'v24.15.0';
// Unlike $, this end assertion does not accept a trailing line terminator.
export const ID = /^[a-z0-9][a-z0-9-]{0,63}(?![\s\S])/;
export interface Diagnostic { message: string; path?: string }
export class Rejected extends Error {
  readonly code: string;
  readonly diagnostic?: Diagnostic;
  constructor(code: string, diagnostic?: Diagnostic) { super(code); this.code = code; this.diagnostic = diagnostic; }
}
function pathFailure(error: unknown, target: string): never {
  const code = (error as NodeJS.ErrnoException)?.code;
  if (code === 'ENOENT' || code === 'ENOTDIR') throw new Rejected('PATH_NOT_FOUND', { path: target, message: '경로를 찾을 수 없습니다. 설정의 파일/디렉터리 경로를 확인하세요.' });
  if (code === 'EACCES' || code === 'EPERM') throw new Rejected('PATH_ACCESS_DENIED', { path: target, message: '경로에 접근할 권한이 없습니다.' });
  throw error;
}
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonical((value as Record<string, unknown>)[k])}`).join(',')}}`;
  const encoded = JSON.stringify(value);
  if (encoded === undefined || (typeof value === 'number' && !Number.isFinite(value))) throw new Rejected('INVALID_JSON');
  return encoded;
}
export const digest = (value: unknown): string => `sha256:${createHash('sha256').update(canonical(value)).digest('hex')}`;
export const byteDigest = (bytes: Uint8Array): string => `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
async function fileDigest(file: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return `sha256:${hash.digest('hex')}`;
}

export interface Gate {
  kind: 'command'; claimKind: 'test' | 'check'; executable: string;
  argv: string[]; cwd: string; env: Record<string, string>; envPassthrough: [];
  home: 'temp'; parser: 'node-test-tap-v1' | 'exit-code-v1'; minimumTests?: number;
  timeoutMs: number; maxOutputBytes: number; waivable: false; testExpectations?: TestExpectations; testInputs?: TestInputs;
}
interface SnapshotPaths { readPaths: string[]; excludePaths: string[]; requiredFiles?: string[] }
export type SnapshotPolicy = (SnapshotPaths & { profile: 'workspace-observation-v1' }) |
  (SnapshotPaths & { profile: 'workspace-inputs-v2'; dependencyRoots: string[]; outputPaths: string[]; runtime?: RuntimePolicy });
export const DOCKER_IMAGE = 'sha256:4e6b70dd6cbfc88c8157ba19aa3d9f9cce6ba4703576d55459e45efcbc9c5f5d';
export interface DockerBackend {
  profile: 'docker-input-image-v1'; client: string; socket: string; daemonId: string;
  image: typeof DOCKER_IMAGE; platform: 'linux/amd64'; watchdog?: 'container-gate-timeout-v1';
}
export interface Config {
  schemaVersion: 1; recordType: 'verifier-config'; projectId: string;
  execution: { trustedProjectCode: boolean; requiredControls: string[]; backend?: DockerBackend };
  gates: Record<string, Gate>;
  snapshot?: SnapshotPolicy;
  taskGatePolicy?: { profile: 'required-test-gates-v1'; requiredGateIds: string[] };
}
const string = { type: 'string', minLength: 1, maxLength: 4096 };
const legacySnapshotPolicySchema = {
  type: 'object', additionalProperties: false, required: ['profile', 'readPaths', 'excludePaths'],
  properties: {
    profile: { const: 'workspace-observation-v1' },
    readPaths: { type: 'array', minItems: 1, maxItems: 64, uniqueItems: true, items: string },
    excludePaths: { type: 'array', maxItems: 64, uniqueItems: true, items: string },
    requiredFiles: { type: 'array', minItems: 1, maxItems: 64, uniqueItems: true, items: string },
  },
};
export const snapshotPolicySchema = { oneOf: [legacySnapshotPolicySchema, {
  ...legacySnapshotPolicySchema, required: [...legacySnapshotPolicySchema.required, 'dependencyRoots', 'outputPaths'],
  properties: { ...legacySnapshotPolicySchema.properties, profile: { const: 'workspace-inputs-v2' },
    dependencyRoots: { type: 'array', maxItems: 16, uniqueItems: true, items: string },
    outputPaths: { type: 'array', maxItems: 16, uniqueItems: true, items: string },
    runtime: { type: 'object', additionalProperties: false, required: ['profile'], properties: { profile: { const: TSX_RUNTIME_PROFILE } } } },
}] };
export function validateSnapshotPaths(policy: SnapshotPolicy): void {
  const extra = policy.profile === 'workspace-inputs-v2' ? [...policy.dependencyRoots, ...policy.outputPaths] : [];
  for (const p of [...policy.readPaths, ...policy.excludePaths, ...(policy.requiredFiles ?? []), ...extra]) {
    relative(p);
    if (/[*?\[\]{}]/u.test(p)) throw new Rejected('INVALID_SNAPSHOT_PATH');
  }
  if (policy.profile === 'workspace-inputs-v2') {
    const under = (p: string, root: string) => root === '.' || p === root || p.startsWith(root + '/');
    for (const p of policy.dependencyRoots) if (!/^node_modules\/(?:@[a-z0-9-]+\/)?[a-z0-9][a-z0-9._-]*$/u.test(p)) throw new Rejected('INVALID_DEPENDENCY_ROOT');
    for (const p of policy.outputPaths) {
      if (p === '.' || !policy.readPaths.some(root => under(p, root)) ||
        [...(policy.requiredFiles ?? []), ...policy.dependencyRoots].some(input => under(input, p) || under(p, input))) throw new Rejected('INVALID_OUTPUT_DECLARATION');
    }
  }
}
const gateSchema = {
  type: 'object', additionalProperties: false,
  required: ['kind', 'claimKind', 'executable', 'argv', 'cwd', 'env', 'envPassthrough', 'home', 'parser', 'timeoutMs', 'maxOutputBytes', 'waivable'],
  properties: {
    kind: { const: 'command' }, claimKind: { enum: ['test', 'check'] }, executable: string,
    argv: { type: 'array', maxItems: 64, items: { type: 'string', maxLength: 4096 } }, cwd: string,
    env: { type: 'object', maxProperties: 32, propertyNames: { pattern: '^[A-Z_][A-Z0-9_]*$' }, additionalProperties: { type: 'string', maxLength: 4096 } },
    envPassthrough: { type: 'array', maxItems: 0 }, home: { const: 'temp' },
    parser: { enum: ['node-test-tap-v1', 'exit-code-v1'] }, minimumTests: { type: 'integer', minimum: 1, maximum: 100000 },
    testExpectations: testExpectationsSchema, testInputs: testInputsSchema,
    timeoutMs: { type: 'integer', minimum: 50, maximum: 300000 }, maxOutputBytes: { type: 'integer', minimum: 1024, maximum: 10485760 }, waivable: { const: false },
  },
};
export const configSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema', type: 'object', additionalProperties: false,
  required: ['schemaVersion', 'recordType', 'projectId', 'execution', 'gates'],
  properties: {
    schemaVersion: { const: 1 }, recordType: { const: 'verifier-config' }, projectId: { type: 'string', pattern: ID.source },
    execution: { type: 'object', additionalProperties: false, required: ['trustedProjectCode', 'requiredControls'], properties: {
      trustedProjectCode: { type: 'boolean' }, requiredControls: { type: 'array', maxItems: 32, uniqueItems: true, items: string },
      backend: { type: 'object', additionalProperties: false, required: ['profile', 'client', 'socket', 'daemonId', 'image', 'platform'], properties: {
        profile: { const: 'docker-input-image-v1' }, client: string, socket: string,
        daemonId: { type: 'string', minLength: 1, maxLength: 128, pattern: '^[a-zA-Z0-9:-]+$' },
        image: { const: DOCKER_IMAGE }, platform: { const: 'linux/amd64' }, watchdog: { const: 'container-gate-timeout-v1' },
      } },

    } },
    gates: { type: 'object', minProperties: 1, maxProperties: 32, propertyNames: { pattern: ID.source }, additionalProperties: gateSchema },
    snapshot: snapshotPolicySchema,
    taskGatePolicy: { type: 'object', additionalProperties: false, required: ['profile', 'requiredGateIds'], properties: {
      profile: { const: 'required-test-gates-v1' }, requiredGateIds: { type: 'array', minItems: 1, maxItems: 32, uniqueItems: true, items: { type: 'string', pattern: ID.source } },
    } },
  },
};
const validate = new Ajv2020({ allErrors: false, strict: true }).compile<Config>(configSchema);
export function validateConfig(value: unknown): Config {
  if (!validate(value)) throw new Rejected('INVALID_CONFIG');
  const config = value as Config;
  if (config.snapshot) validateSnapshotPaths(config.snapshot);
  const backend = config.execution.backend;
  const runtime = config.snapshot?.profile === 'workspace-inputs-v2' ? config.snapshot.runtime : undefined;
  if (runtime && !backend) throw new Rejected('DOCKER_TSX_REQUIRES_DOCKER');
  if (backend) {
    if (config.snapshot?.profile !== 'workspace-inputs-v2') throw new Rejected('DOCKER_REQUIRES_INPUTS_V2');
    for (const p of [backend.client, backend.socket]) if (!path.isAbsolute(p) || path.normalize(p) !== p || /[\x00-\x1f]/u.test(p)) throw new Rejected('INVALID_DOCKER_ENDPOINT');
    // No custom executable or user env. Loader authority requires a new explicit
    // snapshot runtime profile and all three declared dependency roots.
    if (Object.values(config.gates).some(g => g.executable !== 'node' || Object.keys(g.env).length)) throw new Rejected('UNSUPPORTED_DOCKER_GATE');
    const usesTsx = Object.values(config.gates).some(g => g.argv[0] === '--import');
    if (usesTsx && !runtime) throw new Rejected('DOCKER_TSX_PROFILE_REQUIRED');
    if (runtime && !usesTsx) throw new Rejected('DOCKER_TSX_GATE_REQUIRED');
    const policy = config.snapshot;
    if (runtime && RUNTIME_ROOTS.some(root => !policy.dependencyRoots.includes(root))) throw new Rejected('DOCKER_TSX_DEPENDENCY_SCOPE');
    if (runtime && policy.excludePaths.some(p => RUNTIME_ROOTS.some(root => p === '.' || p === root || p.startsWith(root + '/') || root.startsWith(p + '/')))) throw new Rejected('DOCKER_TSX_EXCLUDED');
  }
  const pinned = new Map<string, string>();
  for (const gate of Object.values(config.gates)) {
    relative(gate.cwd);
    if (gate.testInputs) {
      if (!validTestInputs(gate.testInputs)) throw new Rejected('INVALID_TEST_INPUTS');
      if (!backend || config.snapshot?.profile !== 'workspace-inputs-v2') throw new Rejected('TEST_INPUTS_REQUIRE_DOCKER');
      if (gate.claimKind !== 'test' || !gate.testExpectations) throw new Rejected('TEST_INPUTS_REQUIRE_NAMED_TEST_GATE');
      for (const file of gate.testInputs.files) {
        relative(file.path);
        if (file.path === '.' || /[*?\[\]{}]/u.test(file.path)) throw new Rejected('INVALID_TEST_INPUTS');
        if (pinned.has(file.path) && pinned.get(file.path) !== file.digest) throw new Rejected('TEST_INPUTS_CONFLICT');
        pinned.set(file.path, file.digest);
      }
      if (testInvocation(gate).files.some(f => !gate.testInputs!.files.some(p => p.path === path.posix.join(gate.cwd, f)))) throw new Rejected('TEST_INPUTS_INCOMPLETE');
    }
    if (gate.executable !== 'node' && !path.isAbsolute(gate.executable)) throw new Rejected('EXECUTABLE_MUST_BE_ABSOLUTE');
    if ([gate.executable, ...gate.argv, ...Object.values(gate.env)].some(v => v.includes('\0'))) throw new Rejected('INVALID_CONFIG');
    if (Object.keys(gate.env).some(k => /^(HOME|PATH|TMPDIR|TMP|TEMP|NODE_OPTIONS|NODE_PATH|LD_.*|DYLD_.*)$/u.test(k))) throw new Rejected('RESERVED_ENV');
    if (gate.claimKind === 'test') {
      if (gate.parser !== 'node-test-tap-v1' || !gate.minimumTests || gate.executable !== 'node') throw new Rejected('UNSUPPORTED_TEST_DIALECT');
      testInvocation(gate);
      if (gate.testExpectations && !validTestExpectations(gate.testExpectations)) throw new Rejected('INVALID_TEST_EXPECTATIONS');
    } else {
      if (gate.parser !== 'exit-code-v1' || Object.hasOwn(gate, 'minimumTests') || Object.hasOwn(gate, 'testExpectations') || Object.hasOwn(gate, 'testInputs')) throw new Rejected('CHECK_IS_NOT_TEST');
      if (gate.executable === 'node') {
        if (!(gate.argv.length === 1 || (gate.argv.length === 2 && gate.argv[0] === '--check'))) throw new Rejected('UNSUPPORTED_NODE_CHECK');
        relative(gate.argv.at(-1)!);
      }
    }
  }
  for (const id of config.taskGatePolicy?.requiredGateIds ?? []) {
    const gate = config.gates[id];
    if (!gate || gate.claimKind !== 'test' || !gate.testExpectations || !gate.testInputs) throw new Rejected('REQUIRED_GATE_MUST_PIN_NAMED_TESTS');
  }
  return config;
}
/** Project floor for task selection, not authority to auto-add Gates or budgets. */
export function assertTaskGates(config: Config, selected: readonly string[]): void {
  if (config.taskGatePolicy?.requiredGateIds.some(id => !selected.includes(id))) throw new Rejected('REQUIRED_TASK_GATES_MISSING');
}
// Only this fixed grammar is accepted; never forward arbitrary Node/preload options.
export function testInvocation(gate: Gate): { tsx: boolean; files: string[] } {
  const tsx = gate.argv[0] === '--import' && gate.argv[1] === 'tsx';
  const offset = tsx ? 2 : 0;
  if (gate.argv[offset] !== '--test' || gate.argv[offset + 1] !== '--test-reporter=tap' || gate.argv.length <= offset + 2) throw new Rejected('UNSUPPORTED_TEST_DIALECT');
  const files = gate.argv.slice(offset + 2);
  if (new Set(files).size !== files.length) throw new Rejected('DUPLICATE_TEST_FILE');
  for (const file of files) {
    relative(file);
    if (/[*?\[\]{}]/u.test(file) || !(tsx ? /\.(mjs|cjs|js|mts|cts|ts|tsx|jsx)$/u : /\.(mjs|cjs|js|mts|cts|ts)$/u).test(file)) throw new Rejected('UNSUPPORTED_TEST_FILE');
  }
  return { tsx, files };
}
export function relative(p: string): void {
  if (!p || p.startsWith('-') || p.startsWith('@') || p.startsWith('~') || path.posix.isAbsolute(p) || p.includes('\\') || p.includes(':') || /[\x00-\x1f]/u.test(p) || p.split('/').includes('..') || path.posix.normalize(p) !== p) throw new Rejected('UNSUPPORTED_PATH');
}
export function within(root: string, target: string): boolean {
  const rel = path.relative(root, target);
  return rel === '' || (!rel.startsWith(`..${path.sep}`) && rel !== '..' && !path.isAbsolute(rel));
}
// Exact POSIX paths only. This check is not a defense against hostile rename races.
export async function exact(target: string, kind: 'file' | 'directory'): Promise<string> {
  const abs = path.resolve(target); let current = path.parse(abs).root;
  try {
    for (const segment of abs.slice(current.length).split(path.sep).filter(Boolean)) {
      current = path.join(current, segment);
      if ((await fs.lstat(current)).isSymbolicLink()) throw new Rejected('UNSUPPORTED_ALIAS');
    }
    const st = await fs.stat(abs);
    if (kind === 'file' ? !st.isFile() || st.nlink !== 1 : !st.isDirectory()) throw new Rejected('UNSUPPORTED_FILE_TYPE');
    return abs;
  } catch (error) { return pathFailure(error, abs); }
}
export const TSX_VERSION = '4.23.15';
export interface TsxBinding { version: string; entry: string; packageDigest: string; runtime?: RuntimeBinding }
async function bindTsx(workspace: string): Promise<TsxBinding> {
  const root = path.join(workspace, 'node_modules', 'tsx');
  const manifest = path.join(root, 'package.json');
  try { await exact(manifest, 'file'); } catch (error) {
    if (error instanceof Rejected && error.code === 'PATH_NOT_FOUND') throw new Rejected('TSX_NOT_INSTALLED', { path: manifest, message: `workspace 루트에 tsx ${TSX_VERSION}이 필요합니다. 자동 설치나 상위/global package fallback은 하지 않습니다.` });
    throw error;
  }
  let pkg: { name?: string; version?: string; exports?: Record<string, unknown> };
  try {
    if ((await fs.stat(manifest)).size > 131072) throw Error();
    pkg = JSON.parse(await fs.readFile(manifest, 'utf8'));
    if (!pkg || typeof pkg !== 'object') throw Error();
  } catch { throw new Rejected('UNSUPPORTED_TSX_PACKAGE'); }
  if (pkg.name !== 'tsx' || pkg.version !== TSX_VERSION || pkg.exports?.['.'] !== './dist/loader.mjs') throw new Rejected('UNSUPPORTED_TSX_PACKAGE', { path: manifest, message: `검사한 tsx ${TSX_VERSION}의 기본 loader export만 지원합니다.` });
  const entry = await exact(path.join(root, 'dist/loader.mjs'), 'file');
  const files: { path: string; mode: number; hash: string }[] = [];
  let bytes = 0, entries = 0;
  const visit = async (dir: string): Promise<void> => {
    for (const name of (await fs.readdir(dir)).sort()) {
      if (++entries > 512) throw new Rejected('TSX_PACKAGE_TOO_LARGE');
      const target = path.join(dir, name); const st = await fs.lstat(target);
      if (st.isSymbolicLink()) throw new Rejected('UNSUPPORTED_ALIAS');
      if (st.isDirectory()) { await visit(target); continue; }
      if (!st.isFile() || st.nlink !== 1) throw new Rejected('UNSUPPORTED_FILE_TYPE');
      bytes += st.size;
      if (bytes > 16 * 1024 * 1024) throw new Rejected('TSX_PACKAGE_TOO_LARGE');
      files.push({ path: path.relative(root, target), mode: st.mode, hash: await fileDigest(target) });
    }
  };
  await visit(root);
  return { version: pkg.version, entry, packageDigest: digest(files) };
}
export interface Binding {
  executable: string; identity: string; cwd: string; testFiles?: string[];
  executionArgv?: string[]; tsx?: TsxBinding; launcherDigest?: string;
}
export interface Plan {
  workspace: string; configPath: string; config: Config; configDigest: string;
  bindings: Record<string, Binding>; planDigest: string; backendIdentity?: string;
}
export async function loadPlan(workspace: string, configPath: string, expectedConfigDigest?: string): Promise<Plan> {
  const root = await exact(workspace, 'directory');
  const file = await exact(path.resolve(root, configPath), 'file');
  if (!within(root, file)) throw new Rejected('CONFIG_OUTSIDE_WORKSPACE');
  if ((await fs.stat(file)).size > 131072) throw new Rejected('CONFIG_TOO_LARGE');
  const bytes = await fs.readFile(file);
  if (bytes.length > 131072) throw new Rejected('CONFIG_TOO_LARGE');
  // Check a previously approved config before resolving any newly supplied paths/commands.
  if (expectedConfigDigest !== undefined && byteDigest(bytes) !== expectedConfigDigest) throw new Rejected('PLAN_DRIFT');
  let json: unknown; try { json = JSON.parse(bytes.toString('utf8')); } catch { throw new Rejected('INVALID_CONFIG'); }
  const config = validateConfig(json); const bindings: Record<string, Binding> = {};
  const identities = new Map<string, string>();
  let tsx: TsxBinding | undefined;
  if (config.snapshot?.profile === 'workspace-inputs-v2' && config.snapshot.runtime && RUNTIME_ROOTS.some(root => {
    const p = path.relative(workspace, file); return p === root || p.startsWith(root + '/');
  })) throw new Rejected('DOCKER_TSX_CONFIG_OVERLAP');
  for (const [id, gate] of Object.entries(config.gates)) {
    const cwd = await exact(path.resolve(root, gate.cwd), 'directory');
    if (!within(root, cwd)) throw new Rejected('CWD_OUTSIDE_WORKSPACE');
    // Resolve the trusted Node installation once; do not search a model-controlled PATH.
    const executable = gate.executable === 'node' ? await fs.realpath(process.execPath) : await exact(gate.executable, 'file');
    let identity = identities.get(executable);
    if (!identity) {
      const st = await fs.stat(executable, { bigint: true });
      identity = digest({ executable, dev: String(st.dev), ino: String(st.ino), size: String(st.size), mtimeNs: String(st.mtimeNs), mode: String(st.mode), bytes: await fileDigest(executable) });
      identities.set(executable, identity);
    }
    let testFiles: string[] | undefined;
    let executionArgv: string[] | undefined;
    let loader: TsxBinding | undefined;
    if (gate.claimKind === 'test') {
      const invocation = testInvocation(gate);
      testFiles = [];
      for (const file of invocation.files) {
        const target = await exact(path.resolve(cwd, file), 'file');
        if (!within(root, target)) throw new Rejected('TEST_OUTSIDE_WORKSPACE');
        testFiles.push(target);
      }
      if (invocation.tsx) {
        if (!tsx) {
          if (config.execution.backend) {
            const runtime = await bindRuntime(root);
            tsx = { version: TSX_VERSION, entry: path.join(root, 'node_modules/tsx/dist/loader.mjs'), packageDigest: runtime.packageDigest, runtime };
          } else tsx = await bindTsx(root);
        }
        loader = tsx;
        executionArgv = ['--import', config.execution.backend ? 'file:///vh-workspace/node_modules/tsx/dist/loader.mjs' : pathToFileURL(loader.entry).href, ...gate.argv.slice(2)];
      }
    }
    let launcherDigest: string | undefined;
    if (gate.executable === 'node' && gate.claimKind === 'check') {
      const inputFile = await exact(path.resolve(cwd, gate.argv.at(-1)!), 'file');
      if (!within(root, inputFile)) throw new Rejected('CHECK_OUTSIDE_WORKSPACE');
      if (gate.argv.length === 1) launcherDigest = await fileDigest(inputFile);
    }
    bindings[id] = { executable, identity, cwd, ...(testFiles ? { testFiles } : {}),
      ...(executionArgv ? { executionArgv, tsx: loader } : {}), ...(launcherDigest ? { launcherDigest } : {}) };
  }
  if (config.snapshot?.profile === 'workspace-inputs-v2') {
    const inputs = [file, ...Object.values(bindings).flatMap(b => [b.executable, ...(b.testFiles ?? []), ...(b.tsx ? [b.tsx.entry] : [])]),
      ...Object.values(config.gates).filter(g => g.executable === 'node' && g.claimKind === 'check').map(g => path.resolve(root, g.cwd, g.argv.at(-1)!))];
    if (config.snapshot.outputPaths.some(p => inputs.some(input => within(path.resolve(root, p), input)))) throw new Rejected('INVALID_OUTPUT_DECLARATION');
  }
  const configDigest = byteDigest(bytes);
  const backendIdentity = config.execution.backend ? await fileDigest(await exact(config.execution.backend.client, 'file')) : undefined;
  const backend = backendIdentity ? { backendIdentity } : {};
  return { workspace: root, configPath: file, config, configDigest, bindings, ...backend,
    planDigest: digest({ workspace: root, configDigest, bindings, nodeVersion: process.version, ...backend }) };
}
export function requestGate(input: unknown): string {
  if (input === null || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length !== 1 || !Object.hasOwn(input, 'gateId')) throw new Rejected('INVALID_REQUEST');
  const gateId = (input as { gateId: unknown }).gateId;
  if (typeof gateId !== 'string' || !ID.test(gateId)) throw new Rejected('INVALID_REQUEST');
  return gateId;
}

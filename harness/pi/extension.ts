import * as fs from 'node:fs/promises';
import path from 'node:path';
import { createVerifier, blocked, reason } from '../src/verifier.ts';
import type { Result } from '../src/verifier.ts';
import { digest, requestGate, NODE_VERSION, Rejected, exact } from '../src/config.ts';
import { stateRoot } from '../src/store.ts';
import { TaskStore } from '../src/task-store.ts';
import { createTaskVerifier } from '../src/task-verifier.ts';
import { randomUUID } from 'node:crypto';
import { localProfileDigest } from '../src/local-profile.ts';
import type { HostBinding } from '../src/local-policy.ts';
import { fileRequest } from '../src/coding.ts';
import type { FileKind } from '../src/coding.ts';
import { nativeIdentity, executeNative } from './native-tools.ts';
import type { NativeResult } from './native-tools.ts';
import type { BoundTaskVerifier } from '../src/task-verifier.ts';
import { projectUsageMetadata } from '../src/usage-policy.ts';
const loadedLocalProfile = localProfileDigest('pi-cli').catch(() => null);

// Structural subset of Pi CLI 1.4.0 ExtensionAPI. No host runtime/model client is bundled.
interface Context { cwd: string; mode: string; abort?(): void; sessionManager?: { getSessionId(): string }; ui: { notify(text: string, type?: string): void } }
interface ToolCall { toolName: string; toolCallId: string; input: unknown }
export interface PiPort {
  registerFlag(name: string, options: { type: 'string'; description: string }): void;
  getFlag(name: string): string | boolean | undefined;
  getAllTools(): { name: string }[];
  setActiveTools(names: string[]): void;
  on(name: string, handler: (event: any, context: Context) => any): void;
  registerCommand(name: string, options: { description: string; handler(args: string, ctx: Context): Promise<void> }): void;
  registerTool(tool: { name: string; label: string; description: string; executionMode: 'sequential'; parameters: object;
    execute(id: string, params: unknown, signal: AbortSignal | undefined, onUpdate: unknown, ctx?: Context): Promise<{ content: { type: 'text'; text: string }[]; details?: unknown; isError?: boolean }> }): void;
}
export async function supportedCli(): Promise<boolean> {
  try {
    if (process.platform !== 'linux' || process.version !== NODE_VERSION) return false;
    const entry = await fs.realpath(process.argv[1]);
    if (!entry.endsWith('/dist/bundle/cli.js')) return false;
    const pkg = JSON.parse(await fs.readFile(path.resolve(path.dirname(entry), '../../package.json'), 'utf8'));
    return pkg.name === '@earendil-works/pi-coding-agent' && pkg.version === '1.4.0';
  } catch { return false; }
}
export default function extension(pi: PiPort): void {
  for (const [name, description] of [
    ['vh-config', 'Explicit verifier-only config inside this workspace'],
    ['vh-approve', 'Operator-reviewed plan digest from veyrix2 harness inspect; not a human-authentication token'],
    ['vh-gates', 'Comma-separated operator-selected gate IDs'],
    ['vh-state-dir', 'Private evidence root (outside workspace)'],
    ['vh-task', 'Optional operator-selected existing bootstrap task ID; verifier-only bookkeeping, not Admission'],
    ['vh-task-digest', 'Exact reviewed task contract digest; required with vh-task; no task approval in Pi'],
    ['vh-mode', 'verifier (default) or coding (explicit approved pi-coding-v1 task only)'],
  ]) pi.registerFlag(name, { type: 'string', description });
  const flag = (name: string): string => { const value = pi.getFlag(name); return typeof value === 'string' ? value : ''; };
  const native = new Set(['read','write','edit','bash','powershell','grep','find','ls','vh_verify']);
  const preflight = new Map<string, string>();
  const processNonce = randomUUID();
  type BoundVerifier = { planDigest: string; workspace?: string; localSession?: boolean; close?(): Promise<void>;
    instructions?: string; file?: BoundTaskVerifier['file']; observeUsage?: BoundTaskVerifier['observeUsage'];
    usageStopEnabled?: boolean; checkUsageContinuation?: BoundTaskVerifier['checkUsageContinuation']; stopForUsageFailure?: BoundTaskVerifier['stopForUsageFailure'];
    verify(input: unknown, signal?: AbortSignal, host?: HostBinding): Promise<Result> };
  let verifier: BoundVerifier | undefined;
  let unavailable = 'SESSION_NOT_READY'; let generation = 0; let startedKey: string | undefined;
  let session = new AbortController(); let active: Promise<unknown> | undefined; let announced = false;
  let firstNativeDigest: string | undefined;
  let usageStatus = 'NOT_ENABLED';
  let usageStopArmed = false, usageBlocked = false, taskPolicyPending = false;
  const stopUsageContinuation = async (candidate: BoundVerifier, ctx: Context, code: string): Promise<void> => {
    usageBlocked = true; usageStatus = code; ctx.abort?.();
    try { await candidate.stopForUsageFailure?.(); } catch { usageStatus = 'USAGE_STOP_PUBLICATION_UNCONFIRMED'; }
    // Native abort is cooperative. A stopped/paused/missing transport hook is not a billing cap.
  };
  pi.on('input', (_event: unknown, ctx: Context) => {
    if(!taskPolicyPending&&!(usageStopArmed&&usageBlocked))return;
    try{ctx.ui.notify(`Harness BLOCKED: ${unavailable||usageStatus}; no new model request. Inspect the fixed task; do not reset counters or remove locks.`,'warning');}catch{/* Rendering cannot turn a denied input into a request. */}
    return {action:'handled'};
  });
  pi.on('before_provider_request', async (_event: unknown, ctx: Context) => {
    const candidate = verifier;
    if (taskPolicyPending || (usageStopArmed && usageBlocked)) { ctx.abort?.(); return; }
    if (!candidate?.checkUsageContinuation) return;
    try { await candidate.checkUsageContinuation(await localHost(ctx)); }
    catch (error) { if (verifier === candidate) await stopUsageContinuation(candidate,ctx,reason(error)); }
    // Never inspect, store, replace or fabricate the provider payload/response.
  });
  const localHost = async (ctx?: Context): Promise<HostBinding> => {
    const coding = flag('vh-mode') === 'coding';
    if (!ctx || (ctx.mode !== 'rpc' && !(coding && ctx.mode === 'tui')) || !ctx.sessionManager) throw new Rejected('UNSUPPORTED_LOCAL_SESSION');
    const profileDigest = await localProfileDigest('pi-cli');
    if (profileDigest !== await loadedLocalProfile) throw new Rejected('LOCAL_PROFILE_CHANGED');
    let codingBinding: HostBinding['coding'];
    if (coding) {
      const native = await nativeIdentity(process.argv[1]);
      firstNativeDigest ??= native.digest;
      if (native.digest !== firstNativeDigest) throw new Rejected('NATIVE_PROFILE_CHANGED');
      codingBinding = { profile: 'pi-coding-v1', nativeDigest: native.digest };
    }
    return { host: 'pi-cli', frontend: ctx.mode as 'rpc' | 'tui', version: '1.4.0', sessionId: ctx.sessionManager.getSessionId(),
      processId: process.pid, processNonce, profileDigest, ...(codingBinding ? { coding: codingBinding } : {}) };
  };
  const dispose = async (): Promise<void> => {
    const current = verifier; verifier = undefined; startedKey = undefined; announced = false; usageStatus = 'NOT_ENABLED'; session.abort(); if (active) await active.catch(() => {});
    if (current?.close) await current.close();
  };
  pi.on('session_start', async (_event: unknown, ctx: Context) => {
    const key = digest({ cwd: ctx.cwd, mode: ctx.mode, sessionId: ctx.sessionManager?.getSessionId() ?? null,
      flags: ['vh-config', 'vh-approve', 'vh-gates', 'vh-state-dir', 'vh-task', 'vh-task-digest', 'vh-mode'].map(flag), tools: pi.getAllTools().map(t => t.name).sort() });
    // Pi 1.4.0 can notify the same fresh session twice after runtime replacement.
    // Revalidate its disk/profile binding but do not mint a second admission for an identical notification.
    if (verifier && startedKey === key && !session.signal.aborted) {
      try { if (verifier.localSession) await localHost(ctx); return; }
      catch { /* Changed profile is disposed below, never silently retained. */ }
    }
    taskPolicyPending = !!flag('vh-task');
    if (usageStopArmed) usageBlocked = true;
    const mine = ++generation; preflight.clear(); unavailable = 'UNSUPPORTED_PI_PROFILE';
    try { await dispose(); } catch { unavailable = 'TASK_NEEDS_RECONCILIATION'; return; }
    session = new AbortController();
    // Explicit loading opts into an exclusive verifier-only session. No settings are written.
    pi.setActiveTools(['vh_verify']);
    if (!(await supportedCli()) || pi.getAllTools().some(t => !native.has(t.name))) return;
    if (!flag('vh-config') || !flag('vh-gates') || !flag('vh-approve')) { unavailable = 'OPERATOR_LAUNCH_APPROVAL_REQUIRED'; return; }
    try {
      const mode = flag('vh-mode') || 'verifier';
      if (mode !== 'verifier' && mode !== 'coding') throw new Rejected('INVALID_PI_MODE');
      const taskId = flag('vh-task'), contractDigest = flag('vh-task-digest');
      if (mode === 'coding' && !taskId) throw new Rejected('CODING_TASK_REQUIRED');
      if (!!taskId !== !!contractDigest) throw new Rejected('TASK_LAUNCH_BINDING_REQUIRED');
      const options = { workspace: ctx.cwd, configPath: flag('vh-config'), stateRoot: flag('vh-state-dir') || stateRoot(),
        approvedPlanDigest: flag('vh-approve'), allowedGateIds: flag('vh-gates').split(',') };
      if (taskId) {
        // /new can replace the extension runtime. Reload the immutable policy
        // before admission, including when that admission will reject a stopped task.
        const {contract} = await new TaskStore(options.stateRoot,await exact(ctx.cwd,'directory')).read(taskId);
        if(contract.integrityDigest!==contractDigest)throw new Rejected('TASK_CONTRACT_CHANGED');
        usageStopArmed=!!contract.usagePolicy?.stopPolicy;usageBlocked=usageStopArmed;taskPolicyPending=false;
      }
      const candidate: BoundVerifier = taskId ? await createTaskVerifier({ ...options, taskId, contractDigest, codingMode: mode === 'coding' }, () => localHost(ctx)) : await createVerifier(options);
      if (mine === generation) { verifier = candidate; startedKey = key; unavailable = ''; pi.setActiveTools(candidate.file ? ['read', 'write', 'edit', 'vh_verify'] : ['vh_verify']); }
      else if (candidate.close) await candidate.close();
      if (verifier === candidate && candidate.observeUsage) usageStatus = 'READY_PARTIAL';
      if (verifier === candidate && candidate.usageStopEnabled) { usageStopArmed = true; usageBlocked = false; }
    } catch (error) { unavailable = reason(error); }
  });
  pi.on('session_shutdown', async () => { ++generation; taskPolicyPending = !!flag('vh-task'); unavailable = 'SESSION_ENDED'; preflight.clear();
    try { await dispose(); } catch { unavailable = 'TASK_NEEDS_RECONCILIATION'; }
  });
  pi.on('tool_call', (event: ToolCall) => {
    const file = ['read', 'write', 'edit'].includes(event.toolName);
    if (event.toolName !== 'vh_verify' && !(file && verifier?.file)) return { block: true, reason: 'VERIFIER_ONLY_PROFILE' };
    try {
      if (file) fileRequest(event.toolName as FileKind, event.input); else requestGate(event.input);
      preflight.set(event.toolCallId, digest({ tool: event.toolName, input: event.input }));
    }
    catch { return { block: true, reason: 'INVALID_REQUEST' }; }
  });
  pi.on('tool_execution_end', (event: { toolCallId: string }) => { preflight.delete(event.toolCallId); });
  pi.on('before_agent_start', () => {
    if (verifier?.instructions && !announced) { announced = true; return { message: { customType: 'vh-coding-contract', content: verifier.instructions, display: true } }; }
  });
  pi.on('turn_end', async (event: {message: unknown; messageEntryId: string}, ctx: Context) => {
    const candidate = verifier, mine = generation;
    if (!candidate?.observeUsage) return;
    try {
      const metadata = projectUsageMetadata(event.message); if (!metadata) return;
      const input = {entryId: event.messageEntryId, ...metadata}; // Primitive/numeric projection only; no content/history clone.
      if (active) { usageStatus = 'USAGE_CAPTURE_BUSY'; if(candidate.usageStopEnabled) await stopUsageContinuation(candidate,ctx,usageStatus); return; }
      const run = (async () => {
        if (ctx.cwd !== candidate.workspace || mine !== generation || session.signal.aborted) throw new Rejected('LOCAL_SESSION_CHANGED');
        const host = await localHost(ctx);
        if (mine !== generation || verifier !== candidate || session.signal.aborted) throw new Rejected('LOCAL_SESSION_CHANGED');
        return candidate.observeUsage!(input, host);
      })();
      active = run;
      try { const captured = await run; if (mine === generation) {
        usageStatus = captured.state;
        if (captured.stopReason) { usageBlocked = true; usageStatus = captured.stopReason; ctx.abort?.(); }
      } }
      finally { if (active === run) active = undefined; }
    } catch (error) { if (mine === generation) {
      usageStatus = reason(error);
      if (candidate.usageStopEnabled && verifier === candidate) await stopUsageContinuation(candidate,ctx,usageStatus);
    } }
    // Legacy observation-only tasks never stop. Explicit stopPolicy uses native
    // cooperative abort; no continuation/model replacement or billing assertion.
  });
  pi.on('user_bash', () => ({ result: { output: 'HARNESS_FIXED_GATES_ONLY', exitCode: 1, cancelled: false, truncated: false } }));
  pi.registerCommand('vh', { description: 'Harness status. No approval, waive or finish commands.', async handler(_args, ctx) {
    ctx.ui.notify((taskPolicyPending || (usageStopArmed && usageBlocked)) ? `BLOCKED: ${unavailable||usageStatus}; observed-boundary stop, no reset/resume` : verifier ? `${verifier.file ? 'Guarded coding' : 'Verifier-only'} ready: ${verifier.planDigest}; live usage ${usageStatus} (partial, ${usageStopArmed ? 'observed-boundary stop; no hard billing cap' : 'no billing/cap'}); freshness UNKNOWN; completion UNAVAILABLE` : `BLOCKED: ${unavailable}`, 'info');
  } });
  const text = { type: 'string', maxLength: 131072 };
  const schemas: Record<FileKind, object> = {
    read: { type: 'object', additionalProperties: false, required: ['path'], properties: { path: text, offset: { type: 'integer', minimum: 1 }, limit: { type: 'integer', minimum: 1 } } },
    write: { type: 'object', additionalProperties: false, required: ['path', 'content'], properties: { path: text, content: text } },
    edit: { type: 'object', additionalProperties: false, required: ['path', 'edits'], properties: { path: text, edits: { type: 'array', minItems: 1, maxItems: 32,
      items: { type: 'object', additionalProperties: false, required: ['oldText', 'newText'], properties: { oldText: text, newText: text } } } } },
  };
  for (const kind of ['read', 'write', 'edit'] as const) pi.registerTool({ name: kind, label: kind,
    description: `${kind}: approved task paths only. Uses Pi native text operations; bounded UTF-8, exact paths, existing parent directories. No images, aliases, protected paths or scope expansion.`,
    executionMode: 'sequential', parameters: schemas[kind],
    async execute(id, params, signal, _onUpdate, ctx): Promise<NativeResult> {
      try {
        const request = fileRequest(kind, params);
        if (preflight.get(id) !== digest({ tool: kind, input: params })) throw new Rejected('INPUT_BINDING_CHANGED');
        const candidate = verifier;
        if (!candidate?.file) throw new Rejected(unavailable || 'VERIFIER_ONLY_PROFILE');
        if (pi.getAllTools().some(t => !native.has(t.name))) throw new Rejected('UNSUPPORTED_PI_PROFILE');
        if (active) throw new Rejected('BUSY');
        const boundSignal = signal ? AbortSignal.any([signal, session.signal]) : session.signal;
        const run = (async () => {
          if (ctx?.cwd !== candidate.workspace) throw new Rejected('LOCAL_SESSION_CHANGED');
          const host = await localHost(ctx);
          return candidate.file!(kind, request, boundSignal, host, (bound, operations) => executeNative(process.argv[1], kind, candidate.workspace!, bound,
            boundSignal, { cwd: candidate.workspace }, operations, host.coding!.nativeDigest));
        })();
        active = run;
        try { return await run; } finally { if (active === run) active = undefined; }
      } catch (error) { const code = reason(error); return { content: [{ type: 'text', text: code }], details: { reason: code, completion: 'UNAVAILABLE' }, isError: true }; }
    },
  });
  pi.registerTool({ name: 'vh_verify', label: 'Verify approved gate',
    description: 'Run one operator-approved fixed gate. Returns observed evidence, not VERIFIED completion. No command, argv, approval or capability input.', executionMode: 'sequential',
    parameters: { type: 'object', additionalProperties: false, required: ['gateId'], properties: { gateId: { type: 'string', pattern: '^[a-z0-9][a-z0-9-]{0,63}$' } } },
    async execute(id, params, signal, _onUpdate, ctx) {
      let result: Result;
      try {
        const gateId = requestGate(params); // Copy the primitive before awaiting anything.
        if (!preflight.has(id) || preflight.get(id) !== digest({ tool: 'vh_verify', input: params })) result = blocked('INPUT_BINDING_CHANGED');
        else if (!verifier) result = blocked(unavailable);
        else if (pi.getAllTools().some(t => !native.has(t.name))) result = blocked('UNSUPPORTED_PI_PROFILE');
        else if (active) result = blocked('BUSY', gateId);
        else {
          const candidate = verifier, boundSignal = signal ? AbortSignal.any([signal, session.signal]) : session.signal;
          const run = (async () => {
            if (candidate.workspace && ctx?.cwd !== candidate.workspace) throw new Rejected('LOCAL_SESSION_CHANGED');
            const host = candidate.localSession ? await localHost(ctx) : undefined;
            return candidate.verify({ gateId }, boundSignal, host);
          })();
          active = run;
          try { result = await run; } finally { if (active === run) active = undefined; }
        }
      } catch (error) { result = blocked(reason(error)); }
      return { content: [{ type: 'text', text: JSON.stringify(result) }], details: result, isError: result.status !== 'ACTUAL_PASS' };
    },
  });
}

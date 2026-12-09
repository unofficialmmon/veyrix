import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { observeInputs, domainReady } from './observation.ts';
import { requiredFilesView } from './input-check.ts';
import { loadPlan, digest, requestGate, NODE_VERSION, Rejected } from './config.ts';
import type { Config, Diagnostic, Plan } from './config.ts';
import { runCommand } from './runner.ts';
import { materialize, IMAGE_WORKSPACE } from './materialize.ts';
import type { Materialization } from './materialize.ts';
import { runDocker } from './docker-backend.ts';
import { SessionLeases } from './session-lease.ts';
import type { SessionEvidence, SessionHandle } from './local-policy.ts';
import type { Execution } from './runner.ts';
import { parseNodeTap } from './tap.ts';
import type { TestCounts } from './tap.ts';
import { unobservedExpectations } from './test-expectations.ts';
import type { TestExpectationResult } from './test-expectations.ts';
import { byteTail, failureTail, redact, EXCERPT_BYTES } from './redact.ts';
import { Store } from './store.ts';
import {validBinding,readBoundRun,type RunBinding} from './run-binding.ts';
import type { Evidence, Status } from './store.ts';
export { loadPlan } from './config.ts';

export interface Result {
  schemaVersion: 1; recordType: 'verification-result'; gateId: string | null; status: Status; claimKind: 'test' | 'check' | null;
  freshness: 'UNKNOWN'; completion: 'UNAVAILABLE'; assurance: 'advisory'; isolation: 'none';
  evidenceId: string | null; reasonCodes: string[]; tests: TestCounts | null;
  execution: Execution | null; failureExcerpt: string; diagnostic?: Diagnostic;
  session?: SessionEvidence;
  testExpectations?: TestExpectationResult;
}
export function view(evidence: Evidence): Result {
  return { schemaVersion: 1, recordType: 'verification-result', gateId: evidence.gateId, status: evidence.status, claimKind: evidence.claimKind,
    freshness: 'UNKNOWN', completion: 'UNAVAILABLE', assurance: 'advisory', isolation: 'none', evidenceId: evidence.id,
    reasonCodes: evidence.reasonCodes, tests: evidence.tests, execution: evidence.execution,
    failureExcerpt: evidence.status === 'ACTUAL_PASS' ? '' : failureTail(evidence.log, EXCERPT_BYTES),
    ...(evidence.session ? { session: evidence.session } : {}),
    ...(evidence.testExpectations ? { testExpectations: evidence.testExpectations } : {}) };
}
export function blocked(reason: string, gateId: string | null = null): Result {
  return { schemaVersion: 1, recordType: 'verification-result', gateId, status: 'BLOCKED', claimKind: null, freshness: 'UNKNOWN', completion: 'UNAVAILABLE', assurance: 'advisory', isolation: 'none', evidenceId: null, reasonCodes: [reason], tests: null, execution: null, failureExcerpt: '' };
}
export function reason(error: unknown): string { return error instanceof Rejected ? error.code : 'IO_OR_INTERNAL_ERROR'; }
export function blockedError(error: unknown): Result {
  const result = blocked(reason(error));
  if (error instanceof Rejected && error.diagnostic) {
    result.diagnostic = { message: byteTail(redact(error.diagnostic.message), 2048),
      ...(error.diagnostic.path ? { path: byteTail(redact(error.diagnostic.path), 2048) } : {}) };
  }
  return result;
}

// Shared eligibility check for the guided CLI and the authoritative runner path.
export function executionBlockReason(config: Config): string | undefined {
  if (process.platform !== 'linux' || process.version !== NODE_VERSION) return 'UNSUPPORTED_RUNTIME';
  if (config.execution.requiredControls.length) return 'REQUIRED_CONTROLS_UNSUPPORTED';
  if (!config.execution.trustedProjectCode) return 'PROJECT_CODE_NOT_TRUSTED';
  return undefined;
}

export interface Options {
  workspace: string; configPath: string; stateRoot: string;
  approvedPlanDigest: string; allowedGateIds: readonly string[]; approvedConfigDigest?: string;
  localSession?: SessionHandle;
  /** Internal v2 task path only, not part of the model request. */
  taskRun?:{binding:RunBinding;checkActive:()=>Promise<void>};
}
/** Trusted operator options, not model input. No approval file, token, or capability is accepted by verify(). */
export async function createVerifier(options: Options): Promise<{ planDigest: string; verify(input: unknown, signal?: AbortSignal): Promise<Result> }> {
  const binding=options.taskRun?structuredClone(options.taskRun.binding):undefined,checkActive=options.taskRun?.checkActive;
  let consumed=false;
  const plan = await loadPlan(options.workspace, options.configPath, options.approvedConfigDigest);
  const expected = options.approvedPlanDigest;
  const sessionHandle = options.localSession ? structuredClone(options.localSession) : undefined;
  const allowed = new Set(options.allowedGateIds);
  if (allowed.size === 0 || [...allowed].some(id => !Object.hasOwn(plan.config.gates, id))) throw new Rejected('INVALID_GATE_SELECTION');
  const store = new Store(options.stateRoot); const workspaceId = digest(plan.workspace);
  if(binding&&(!validBinding(binding)||!checkActive||binding.workspaceId!==workspaceId||binding.planDigest!==plan.planDigest||expected!==plan.planDigest||allowed.size!==1||!allowed.has(binding.gateId)))throw new Rejected('INVALID_RUN_BINDING');
  return Object.freeze({ planDigest: plan.planDigest, async verify(input: unknown, signal?: AbortSignal): Promise<Result> {
    let gateId: string | null = null; let validation: string | undefined;
    try { gateId = requestGate(input); } catch (e) { validation = reason(e); }
    if(binding){if(consumed||validation||gateId!==binding.gateId)return blocked('INVALID_BOUND_REQUEST',gateId);consumed=true;}
    const id = binding?.runId??randomUUID(); let release: (() => Promise<void>) | null = null;
    let dispatched = false; let cleanupConfirmed = true;
    let sessionEvidence: SessionEvidence | undefined;
    let expectationResult: TestExpectationResult | undefined;
    const finish = async (status: Status, reasons: string[], execution: Execution | null = null, tests: TestCounts | null = null, log = ''): Promise<Result> => {
      const gate = gateId && Object.hasOwn(plan.config.gates, gateId) ? plan.config.gates[gateId] : null;
      const evidence = await store.save({ schemaVersion: 1, recordType: 'verifier-evidence', id, gateId, workspaceId,
        planDigest: plan.planDigest, gateSpecDigest: gate ? digest(gate) : null, claimKind: gate?.claimKind ?? null,
        origin: 'runner', status, reasonCodes: reasons, execution, tests, log, nodeVersion: process.version, capturedAt: new Date().toISOString(),
        ...(sessionEvidence ? { session: sessionEvidence } : {}),
        ...(gate?.testExpectations ? { testExpectations: expectationResult ?? unobservedExpectations(gate.testExpectations) } : {}) });
      await store.state(id, cleanupConfirmed ? 'finished' : 'needs-reconciliation', plan.planDigest);
      if (release && cleanupConfirmed) { await release(); release = null; }
      return view(evidence);
    };
    try {
      await store.initialize(plan.workspace);
      if(binding){await checkActive!();await store.beginBound(binding);}else await store.begin(id);
      await store.state(id, 'reserved', plan.planDigest);
      if (validation) return await finish('BLOCKED', [validation]);
      if (!gateId || !allowed.has(gateId)) return await finish('BLOCKED', ['GATE_NOT_APPROVED']);
      if (expected !== plan.planDigest) return await finish('BLOCKED', ['PLAN_NOT_APPROVED']);
      const policyBlock = executionBlockReason(plan.config);
      if (policyBlock) return await finish('BLOCKED', [policyBlock]);
      if (signal?.aborted) return await finish('BLOCKED', ['CANCELLED_BEFORE_DISPATCH']);
      release = await store.acquire(workspaceId, id);
      if (!release) return await finish('BLOCKED', ['BUSY']);
      const leases = new SessionLeases(store.root);
      try { sessionEvidence = (await leases.access(workspaceId, sessionHandle)) ?? undefined; }
      catch (error) { return await finish('BLOCKED', [reason(error)]); }
      let current: Plan;
      try { current = await loadPlan(plan.workspace, plan.configPath, plan.configDigest); } catch { return await finish('BLOCKED', ['PLAN_DRIFT']); }
      if (current.planDigest !== expected) return await finish('BLOCKED', ['PLAN_DRIFT']);
      if (current.config.snapshot && (current.config.snapshot.requiredFiles?.length || current.config.snapshot.profile === 'workspace-inputs-v2')) {
        // Fixed operator policy, shared by every entry point; never accepted from the model request.
        const inputs = await observeInputs(current.workspace, current.configPath, current.config.snapshot, signal, plan.configDigest);
        const required = requiredFilesView(current.config.snapshot, inputs, path.relative(current.workspace, current.configPath));
        if (signal?.aborted) return await finish('BLOCKED', ['CANCELLED_BEFORE_DISPATCH']);
        if (required.state !== 'OBSERVED' && required.state !== 'NOT_CONFIGURED') {
          const known = Object.values(current.config.gates).flatMap(g => Object.values(g.env));
          const log = byteTail(redact('필수 입력을 확인하지 못해 실행하지 않았습니다.\n' + JSON.stringify(required), known), EXCERPT_BYTES);
          return await finish('BLOCKED', ['REQUIRED_INPUTS_UNOBSERVED'], null, null, log);
        }
        if (current.config.snapshot.profile === 'workspace-inputs-v2' && !domainReady(inputs)) {
          const log = byteTail(redact(JSON.stringify({ issues: inputs.issues, index: inputs.domain?.index.reason ?? null,
            trackedUnobserved: inputs.domain?.trackedUnobserved.slice(0, 16) ?? [], planInputsUnobserved: inputs.domain?.planInputsUnobserved.slice(0, 16) ?? [] }), Object.values(current.config.gates).flatMap(g => Object.values(g.env))), EXCERPT_BYTES);
          return await finish('BLOCKED', ['INPUT_DOMAIN_UNOBSERVED'], null, null, log);
        }
        // Observation can take time. Do not dispatch a changed config/launcher after that interval.
        try { current = await loadPlan(plan.workspace, plan.configPath, plan.configDigest); } catch { return await finish('BLOCKED', ['PLAN_DRIFT']); }
        if (current.planDigest !== expected) return await finish('BLOCKED', ['PLAN_DRIFT']);
        if (signal?.aborted) return await finish('BLOCKED', ['CANCELLED_BEFORE_DISPATCH']);
      }
      const gate = current.config.gates[gateId];
      let imageInput: Materialization | undefined;
      let dockerHome: string | undefined;
      if (current.config.execution.backend) {
        try { imageInput = await materialize(current, signal); }
        catch (error) { return await finish('BLOCKED', [reason(error)]); }
        try { current = await loadPlan(plan.workspace, plan.configPath, plan.configDigest); } catch { return await finish('BLOCKED', ['PLAN_DRIFT']); }
        if (current.planDigest !== expected) return await finish('BLOCKED', ['PLAN_DRIFT']);
        if (signal?.aborted) return await finish('BLOCKED', ['CANCELLED_BEFORE_DISPATCH']);
        dockerHome = await store.dockerHome(id, imageInput.manifest);
      }
      try { await leases.access(workspaceId, sessionHandle); }
      catch (error) { return await finish('BLOCKED', [reason(error)]); }
      if(binding){await checkActive!();if((await readBoundRun(store.root,binding)).phase!=='reserved')throw new Rejected('RUN_BINDING_MISMATCH');}
      await store.state(id, 'dispatching', plan.planDigest); dispatched = true; cleanupConfirmed = false;
      if(binding){await checkActive!();if((await readBoundRun(store.root,binding)).phase!=='dispatching')throw new Rejected('RUN_BINDING_MISMATCH');}
      const observed = imageInput && dockerHome ? await runDocker(current, gateId, imageInput, id, dockerHome, j => store.dockerState(id, j), signal) :
        await runCommand(gate, current.bindings[gateId], signal);
      cleanupConfirmed = observed.execution.cleanupConfirmed;
      const { execution } = observed;
      const completeLines = (text: string) => execution.outcome === 'exited' ? text : text.slice(0, text.lastIndexOf('\n') + 1);
      let log = execution.outputBytes > gate.maxOutputBytes ? '[output omitted: capture limit]' : completeLines(observed.stdout) + '\n' + completeLines(observed.stderr);
      log = failureTail(redact(log, Object.values(gate.env)), 16384);
      if (!cleanupConfirmed) return await finish('BLOCKED', ['NEEDS_RECONCILIATION'], execution, null, log);
      if ('reason' in observed && typeof observed.reason === 'string') return await finish('BLOCKED', [observed.reason], execution, null, log);
      if (execution.outcome === 'spawn-error') return await finish('BLOCKED', ['SPAWN_ERROR'], execution, null, log);
      if (execution.outputBytes > gate.maxOutputBytes) return await finish('BLOCKED', ['INCOMPLETE_OUTPUT'], execution, null, log);
      if (!execution.spawned && execution.outcome === 'cancelled') return await finish('BLOCKED', ['CANCELLED_BEFORE_DISPATCH'], execution, null, log);
      if (execution.outcome === 'descendants') return await finish('BLOCKED', ['UNEXPECTED_DESCENDANTS'], execution, null, log);
      if (execution.outcome !== 'exited') return await finish('ACTUAL_FAIL', [execution.outcome.toUpperCase()], execution, null, log);
      if (gate.parser === 'exit-code-v1') return await finish(execution.exitCode === 0 ? 'ACTUAL_PASS' : 'ACTUAL_FAIL', [execution.exitCode === 0 ? 'CHECK_EXIT_ZERO' : 'EXIT_NONZERO'], execution, null, log);
      const gateBinding = current.bindings[gateId];
      const testFiles = imageInput ? gateBinding.testFiles!.map(p => path.join(IMAGE_WORKSPACE, path.relative(current.workspace, p))) : gateBinding.testFiles!;
      const cwd = imageInput ? path.join(IMAGE_WORKSPACE, gate.cwd) : gateBinding.cwd;
      const parsed = parseNodeTap(observed.stdout, testFiles, cwd, gate.testExpectations);
      if (!parsed.complete) return await finish('BLOCKED', [parsed.reason], execution, null, log);
      const tests = parsed.tests; expectationResult = parsed.testExpectations;
      if (execution.exitCode !== 0 || tests.failed || tests.cancelled) return await finish('ACTUAL_FAIL', ['TEST_FAILURE'], execution, tests, log);
      if (tests.passed < gate.minimumTests!) return await finish('BLOCKED', ['INSUFFICIENT_ELIGIBLE_TESTS'], execution, tests, log);
      if (gate.testExpectations && expectationResult?.state !== 'SATISFIED') return await finish('BLOCKED', ['REQUIRED_TESTS_UNSATISFIED'], execution, tests, log);
      return await finish('ACTUAL_PASS', ['TESTS_PASSED'], execution, tests, log);
    } catch (error) {
      // Never return a pass if evidence/state commit failed. Unknown post-dispatch state keeps the lock.
      if (release && !dispatched) await release().catch(() => {});
      return blocked(dispatched ? 'EVIDENCE_OR_CLEANUP_FAILURE' : reason(error), gateId);
    }
  } });
}

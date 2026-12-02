import { digest, Rejected } from './config.ts';
import type { TaskContract, TaskState } from './task-store.ts';

/** Exactly one supported event per state publication. No general patch/reset,
 * orphan adoption or reconciliation authority is conferred by a revision bump. */
export function validateTaskTransition(contract: TaskContract, old: TaskState, next: TaskState): void {
  const same = (a: unknown, b: unknown) => digest(a) === digest(b);
  const body = ({ integrityDigest: _, ...s }: TaskState) => s;
  const expected: TaskState = structuredClone(old); expected.revision++;
  const reject = (): never => { throw new Rejected('INVALID_TASK_TRANSITION'); };
  if (!old.approval && next.approval) {
    expected.approval = next.approval;
    if (expected.local && next.local) expected.local.approvalId = next.local.approvalId;
  } else if (!old.active && next.active && !old.coding?.active && old.approval) {
    expected.active = next.active;
    if (expected.local && contract.localPolicy) {
      const reserve = Math.min(contract.localPolicy.attemptWindowMs, contract.localPolicy.maxVerificationMs - old.local!.chargedMs);
      if (next.active.local?.reservedMs !== reserve) reject();
      expected.local.chargedMs += reserve;
    }
  } else if (old.active && !next.active && next.attempts.length === old.attempts.length + 1) {
    const result = next.attempts.at(-1)!;
    if (result.id !== old.active.id || result.gateId !== old.active.gateId || (contract.runBinding && result.evidenceId !== old.active.boundRunId) ||
      (old.active.local && result.local?.admissionId !== old.active.local.admissionId)) reject();
    expected.active = null; expected.attempts.push(result);
    if (expected.local && old.active.local && result.local) expected.local.chargedMs += result.local.chargedMs - old.active.local.reservedMs;
  } else if (old.coding && next.coding && !old.coding.active && next.coding.active && !old.active && old.approval) {
    expected.coding!.active = next.coding.active;
  } else if (old.coding?.active && next.coding && !next.coding.active && next.coding.operations.length === old.coding.operations.length + 1) {
    const result = next.coding.operations.at(-1)!;
    if (result.id !== old.coding.active.id) reject();
    expected.coding!.active = null; expected.coding!.operations.push(result);
  } else if (old.local && next.local && !old.active && !old.coding?.active && old.approval &&
    old.local.admissionId !== next.local.admissionId) {
    if (old.local.admissionId && next.local.admissionId) reject();
    expected.local!.admissionId = next.local.admissionId;
    expected.local!.sessionEvents++;
    if (next.local.admissionId) expected.local!.epoch++;
  } else if (old.usage && next.usage && !old.active && !old.coding?.active && old.approval &&
    next.usage.samples.length === old.usage.samples.length + 1) {
    expected.usage!.samples.push(next.usage.samples.at(-1)!);
  } else reject();
  if (!same(body(expected), body(next))) reject();
}

import type { Evidence } from './store.ts';
import type { DockerJournal } from './docker-backend.ts';
import type { FileDiagnosis } from './file-diagnose.ts';

// Read-only projections of *already validated* investigation records, not inputs
// to admission or recovery. No backend observation or process/clock authority.
const states = {
  FINISHED_RUN_RESULT: 'HISTORICAL_RESULT_RECORDED',
  COMMITTED_WRITE_RESULT: 'HISTORICAL_RESULT_RECORDED',
  COMMITTED_NOT_WRITTEN_RESULT: 'HISTORICAL_RESULT_RECORDED',
  RUN_NOT_SETTLED: 'EFFECT_UNRESOLVED',
  EXECUTION_UNCONFIRMED: 'EFFECT_UNRESOLVED',
  ACTIVE_MUTATION_NO_RESULT: 'EFFECT_UNRESOLVED',
  MUTATION_RESULT_NOT_COMMITTED: 'EFFECT_UNRESOLVED',
  MUTATION_OUTCOME_UNKNOWN: 'EFFECT_UNRESOLVED',
  INVALID_EVIDENCE: 'INSUFFICIENT_RECORDS',
  MISSING_EVIDENCE: 'INSUFFICIENT_RECORDS',
  NO_GATE_EXECUTION_RECORD: 'INSUFFICIENT_RECORDS',
  BACKEND_RECORDS_DISAGREE: 'INSUFFICIENT_RECORDS',
  MUTATION_READS_UNCONFIRMED: 'INSUFFICIENT_RECORDS',
  MISSING_MUTATION_RECORD: 'INSUFFICIENT_RECORDS',
} as const;
type Basis = keyof typeof states;
export interface EffectReview {
  state: (typeof states)[Basis]; basis: Basis; recoveryAuthority: 'NONE';
}
function review(basis: Basis): EffectReview {
  return { state: states[basis], basis, recoveryAuthority: 'NONE' };
}

export function assessGateEffect(phase: string, evidence: Evidence | undefined, invalid: boolean, journal?: DockerJournal): EffectReview {
  if (invalid) return review('INVALID_EVIDENCE');
  const execution = evidence?.execution, backend = execution?.backend;
  if (journal && evidence && (!backend || backend.archiveDigest !== journal.archiveDigest ||
    backend.manifestDigest !== journal.manifestDigest || backend.daemonId !== journal.daemonId ||
    backend.containerId !== journal.runnerId || backend.inputImage !== journal.imageId)) return review('BACKEND_RECORDS_DISAGREE');
  if (phase === 'dispatching' || phase === 'needs-reconciliation' || (journal && journal.phase !== 'cleaned')) return review('RUN_NOT_SETTLED');
  if (!evidence) return review('MISSING_EVIDENCE');
  if (phase !== 'finished') return review('RUN_NOT_SETTLED'); // Result publication precedes the state update.
  if (!execution) return review('NO_GATE_EXECUTION_RECORD'); // e.g. refusal, not evidence of absence of effects.
  if (!execution.spawned || !execution.cleanupConfirmed || execution.outcome === 'unknown' || execution.outcome === 'spawn-error') return review('EXECUTION_UNCONFIRMED');
  if (backend && !journal) return review('BACKEND_RECORDS_DISAGREE');
  return review('FINISHED_RUN_RESULT');
}

export function assessFileEffect(consistency: FileDiagnosis['consistency']['state'], reference: FileDiagnosis['reference'],
  record: FileDiagnosis['operationRecord']): EffectReview {
  if (consistency !== 'MATCHED_RECORD_READS' || record.state === 'INVALID') return review('MUTATION_READS_UNCONFIRMED');
  if (!record.value) return review(reference === 'ACTIVE_RESERVATION' ? 'ACTIVE_MUTATION_NO_RESULT' : 'MISSING_MUTATION_RECORD');
  if (record.value.outcome === 'unknown') return review('MUTATION_OUTCOME_UNKNOWN');
  if (reference !== 'COMMITTED_REFERENCE') return review('MUTATION_RESULT_NOT_COMMITTED');
  return review(record.value.outcome === 'written' ? 'COMMITTED_WRITE_RESULT' : 'COMMITTED_NOT_WRITTEN_RESULT');
}

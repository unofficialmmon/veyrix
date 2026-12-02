import { excluded, inReadScope } from './observation.ts';
import type { InputEntry, InputObservation } from './observation.ts';
import type { SnapshotPolicy } from './config.ts';

export interface InputProblem { path: string; reason: string }
export interface ProblemSamples { samples: InputProblem[]; samplesTruncated: boolean }
export interface RequiredFilesView extends ProblemSamples {
  scope: 'declared-files-only'; state: 'NOT_CONFIGURED' | 'NOT_OBSERVED' | 'OBSERVED' | 'INCOMPLETE';
  declared: number; observed: number; unobserved: number | null;
}
export interface ObservationCoverage extends ProblemSamples {
  scope: 'recorded-entries-only'; entries: number; hashedFiles: number; problemEntries: number; bytesRead: number;
}
function samples(problems: InputProblem[]): ProblemSamples {
  const result: InputProblem[] = []; let bytes = 0;
  for (const problem of problems) {
    const size = Buffer.byteLength(JSON.stringify(problem));
    if (result.length === 16 || bytes + size > 4096) break;
    result.push(problem); bytes += size;
  }
  return { samples: result, samplesTruncated: result.length !== problems.length };
}
function entryReason(entry: InputEntry): string | null {
  if (entry.issue) return entry.issue;
  if (entry.kind === 'missing') return 'MISSING_INPUT';
  if (entry.kind === 'excluded') return 'INPUT_NOT_READ';
  if (entry.kind === 'symlink') return 'INPUT_ALIAS';
  if (entry.kind === 'special') return 'UNSUPPORTED_INPUT_TYPE';
  if (entry.kind === 'unknown' || !entry.contentDigest) return 'INPUT_UNOBSERVED';
  return null;
}
/** Counts only recorded entries, not all project files or the dependency closure. */
export function observationCoverage(observation: InputObservation): ObservationCoverage {
  const problems = observation.entries.flatMap(entry => {
    const reason = entryReason(entry); return reason ? [{ path: entry.path, reason }] : [];
  });
  return { scope: 'recorded-entries-only', entries: observation.entries.length,
    hashedFiles: observation.entries.filter(e => e.kind === 'file' && e.contentDigest && !e.issue).length,
    problemEntries: problems.length, bytesRead: observation.bytesRead, ...samples(problems) };
}
/** A named-file read check, never a complete/stable input snapshot or an execution binding. */
export function requiredFilesView(policy: SnapshotPolicy | undefined, observation: InputObservation | null, configRelative = ''): RequiredFilesView {
  const required = policy?.requiredFiles ?? [];
  const base = { scope: 'declared-files-only' as const, declared: required.length, observed: 0, ...samples([]) };
  if (!required.length) return { ...base, state: 'NOT_CONFIGURED', unobserved: null };
  if (!observation) return { ...base, state: 'NOT_OBSERVED', unobserved: null };
  const entries = new Map(observation.entries.map(e => [e.path, e])); const problems: InputProblem[] = [];
  const incompleteCapture = ['OBSERVATION_CANCELLED', 'UNSUPPORTED_OBSERVER_PLATFORM', 'OBSERVATION_TIME_LIMIT', 'OBSERVATION_ENTRY_LIMIT', 'OBSERVATION_BYTE_LIMIT', 'UNSUPPORTED_INPUT_PATH'].find(i => observation.issues.includes(i));
  for (const file of required) {
    let reason: string | null;
    const entry = entries.get(file);
    if (excluded(file, policy!, configRelative)) reason = 'INPUT_NOT_READ';
    else if (!inReadScope(file, policy!)) reason = 'OUTSIDE_READ_SCOPE';
    else if (!entry) reason = incompleteCapture ?? 'INPUT_UNOBSERVED';
    else if (entry.kind === 'directory') reason = 'REQUIRED_INPUT_NOT_FILE';
    else reason = entryReason(entry);
    if (reason) problems.push({ path: file, reason });
  }
  return { ...base, state: problems.length ? 'INCOMPLETE' : 'OBSERVED', observed: required.length - problems.length,
    unobserved: problems.length, ...samples(problems) };
}

#!/usr/bin/env node
// Operator-side history, not a model tool. Read only referenced, finished v2 attempts.
import {ID, exact} from '../dist/src/config.js';
import {TaskStore} from '../dist/src/task-store.js';

const usage = 'node tools/gate-history.mjs WORKSPACE STATE_DIR TASK_ID CONTRACT_DIGEST';
const fail = code => { throw Object.assign(new Error(code), {code}); };
async function history([workspace, stateDir, id, pin]) {
  if (!ID.test(id) || !/^sha256:[a-f0-9]{64}$/.test(pin)) fail('INVALID_HISTORY_ARGUMENTS');
  const store = new TaskStore(await exact(stateDir,'directory'), await exact(workspace,'directory'));
  const {contract, state} = await store.read(id);
  if (contract.integrityDigest !== pin) fail('CONTRACT_BINDING_MISMATCH');
  if (contract.runBinding !== 'task-gate-run-v1') fail('BOUND_RUN_HISTORY_REQUIRED');
  const rows = [];
  for (const attempt of state.attempts) {
    const e = await store.evidence(contract, attempt);
    rows.push({attemptId:attempt.id, gateId:attempt.gateId, evidenceId:e.id, status:e.status,
      reasonCodes:e.reasonCodes, tests:e.tests});
  }
  const end = await store.read(id);
  if (end.contract.integrityDigest !== pin || end.state.integrityDigest !== state.integrityDigest) fail('TASK_HISTORY_CHANGED');
  return {format:'vh-gate-history-v1', taskId:id, contractDigest:pin, revision:state.revision,
    selectedGates:contract.gateIds, recordedAttempts:rows, pendingGateAtObservation:state.active?.gateId ?? null,
    currentInputs:'NOT_OBSERVED', completion:'UNAVAILABLE', executionAuthority:'NONE'};
}
const args = process.argv.slice(2);
if (args.length === 1 && args[0] === '--help') console.log(usage);
else if (args.length !== 4) { console.error(usage); process.exitCode = 2; }
else try { console.log(JSON.stringify(await history(args), null, 2)); }
catch (e) { console.error(JSON.stringify({error: /^[A-Z0-9_]+$/.test(e?.code ?? '') ? e.code : 'HISTORY_UNAVAILABLE'})); process.exitCode = 2; }

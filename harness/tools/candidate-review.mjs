#!/usr/bin/env node
// Compare already-exported evidence, never launch a host, run a Gate or open a workspace.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { reviewStdin } from '../dist/src/detached-review.js';

const helper = fileURLToPath(new URL('./file-candidate.py', import.meta.url));
const usage = 'node tools/candidate-review.mjs --packet-pin SHA256 --receipt-pin SHA256 --file LABEL < packet.json 3< receipt.json 4< reviewed-base 5< candidate';
function compare(args) {
  const [p, packetPin, r, receiptPin, f, label] = args;
  if (args.length !== 6 || p !== '--packet-pin' || r !== '--receipt-pin' || f !== '--file') throw Error('INVALID_ARGUMENTS');
  const review = reviewStdin(packetPin);
  const entry = review.packet.files.find(file => file.path === label);
  if (!entry) throw Error('FILE_NOT_IN_PACKET');
  // Reuse the existing receipt reader (not a caller-supplied executable, receipt parser or path).
  // It verifies this packet's contract, the selected label, separate receipt pin and both file copies.
  const result = spawnSync('/usr/bin/python3', ['-I', '-B', helper, 'inspect', '--contract', review.packet.contractDigest,
    '--file', label, '--expect', receiptPin], {stdio:[3, 'pipe', 'pipe', 4, 5], env:{}, timeout:5000, maxBuffer:8192, encoding:'utf8'});
  if (result.error || result.status !== 0) throw Error('CANDIDATE_INSPECTION_FAILED');
  const inspected = JSON.parse(result.stdout);
  if (inspected.receiptPin !== receiptPin || inspected.candidate.contractDigest !== review.packet.contractDigest ||
      inspected.candidate.file !== label || inspected.candidate.candidateDigest !== entry.materializedDigest) throw Error('CANDIDATE_NOT_IN_RECORDED_INPUTS');
  return {method:'candidate-matches-pinned-review-input',taskId:review.packet.taskId,contractDigest:review.packet.contractDigest,
    packetPin,receiptPin,file:label,materializedDigest:entry.materializedDigest,recordedGates:review.packet.gates.map(({gateId,evidenceId})=>({gateId,evidenceId})),
    origin:'NOT_AUTHENTICATED',applicationOrder:'NOT_ESTABLISHED',evidenceRecheck:'NOT_RUN',currentInputs:'NOT_OBSERVED',
    claimTruth:'NOT_ESTABLISHED',executionAuthority:'NONE',freshness:'UNKNOWN',completion:'UNAVAILABLE'};
}
try {
  const args=process.argv.slice(2);
  if (args.length===1 && args[0]==='--help') console.log(usage);
  else console.log(JSON.stringify(compare(args)));
} catch (e) {
  const known=['INVALID_ARGUMENTS','FILE_NOT_IN_PACKET','CANDIDATE_INSPECTION_FAILED','CANDIDATE_NOT_IN_RECORDED_INPUTS'];
  // No Node system error, filesystem path, receipt or model text escapes on failure.
  const code=known.includes(e?.message)?e.message:'REVIEW_PACKET_UNAVAILABLE';
  console.error(JSON.stringify({error:code}));process.exitCode=2;
}

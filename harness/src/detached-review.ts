import { fstatSync, readSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { byteDigest, digest, ID, Rejected } from './config.ts';
import type { TaskHandoff } from './handoff.ts';

// Transport only a positive *historical review preparation*, never a resumable task.
const limit = 128 * 1024;
const format = 'vh-detached-review-v1';
interface Packet {
  format: typeof format; taskId: string; contractDigest: string; planDigest: string; handoffDigest: string;
  sourceStatus: 'REVIEW_INPUTS_AVAILABLE'; materializedInputDigest: string; attemptsUsed: number; maxAttempts: number; stopRequested: boolean;
  gates: { gateId: string; evidenceId: string; status: 'ACTUAL_PASS'; namedTests: 'SATISFIED' }[];
  criteria: { id: string; claimDigest: string; gateIds: string[] }[];
  files: { path: string; materializedDigest: string }[];
  executionAuthority: 'NONE'; freshness: 'UNKNOWN'; completion: 'UNAVAILABLE'; claimTruth: 'NOT_ESTABLISHED';
}
const obj = (properties:Record<string,object>)=>({type:'object',required:Object.keys(properties),additionalProperties:false,properties});
const list = (items:object,maxItems:number)=>({type:'array',items,minItems:1,maxItems});
const hash = {type:'string',minLength:71,maxLength:71,pattern:'^sha256:[0-9a-f]{64}$'};
const id = {type:'string',pattern:ID.source};
const uuid = {type:'string',minLength:36,maxLength:36,pattern:'^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'};
// Descriptive labels, never file references to resolve. v1 intentionally supports a narrow subset.
const label = {type:'string',maxLength:256,pattern:'^[A-Za-z0-9_-][A-Za-z0-9_.-]*(/[A-Za-z0-9_-][A-Za-z0-9_.-]*)*(?![\\s\\S])'};
const attempts = {type:'integer',minimum:1,maximum:100};
const validate = new Ajv2020({strict:true}).compile<Packet>(obj({format:{const:format},taskId:id,contractDigest:hash,planDigest:hash,handoffDigest:hash,
  sourceStatus:{const:'REVIEW_INPUTS_AVAILABLE'},materializedInputDigest:hash,attemptsUsed:attempts,maxAttempts:attempts,stopRequested:{type:'boolean'},
  gates:list(obj({gateId:id,evidenceId:uuid,status:{const:'ACTUAL_PASS'},namedTests:{const:'SATISFIED'}}),32),
  criteria:list(obj({id,claimDigest:hash,gateIds:{...list(id,32),uniqueItems:true}}),16),files:list(obj({path:label,materializedDigest:hash}),64),
  executionAuthority:{const:'NONE'},freshness:{const:'UNKNOWN'},completion:{const:'UNAVAILABLE'},claimTruth:{const:'NOT_ESTABLISHED'}}));
function check(value:unknown): asserts value is Packet {
  if(!validate(value))throw new Rejected('INVALID_REVIEW_PACKET');
  const ids=new Set(value.gates.map(g=>g.gateId));
  if(value.attemptsUsed>value.maxAttempts||value.attemptsUsed<ids.size||ids.size!==value.gates.length||
    new Set(value.gates.map(g=>g.evidenceId)).size!==ids.size||new Set(value.files.map(f=>f.path)).size!==value.files.length||
    new Set(value.criteria.map(c=>c.id)).size!==value.criteria.length||value.criteria.some(c=>c.gateIds.some(g=>!ids.has(g))))throw new Rejected('INVALID_REVIEW_BINDINGS');
}
export function encodeReview(h:TaskHandoff):Buffer {
  if(h.recordConsistency!=='MATCHED_RECORD_READS')throw new Rejected('REVIEW_RECORDS_UNSTABLE');
  if(h.pendingInvestigation.basis!=='NO_PENDING_RESERVATION'||h.task.pendingGateAttempt||h.task.pendingFileOperation||h.barriers.taskOperation||
    h.barriers.workspace!=='ABSENT'||h.barriers.session!=='ABSENT')throw new Rejected('PENDING_REVIEW_NOT_PORTABLE');
  if(h.status!=='REVIEW_INPUTS_AVAILABLE'||h.reasonCodes.length||h.currentInputs.method!=='observe'||h.currentInputs.comparison!=='MATCHED_OBSERVATIONS'||
    h.executionInputAgreement!=='MATCHED_RECORDED_INPUTS'||!h.acceptance||h.acceptance.criteria.some(c=>c.recordedGateCoverage!=='ALL_LATEST_PASS'))throw new Rejected('REVIEW_INPUTS_REQUIRED');
  const first=h.gates[0], files=first?.scopedRequiredFiles;
  if(!first?.materializedInputDigest||!files?.length||files.some(f=>!f.materializedDigest)||h.gates.some(g=>g.materializedInputDigest!==first.materializedInputDigest||
    digest(g.scopedRequiredFiles)!==digest(files)||g.window.before!=='MATCHED_MANIFEST'||g.window.after!=='MATCHED_MANIFEST'||g.window.planAfter!=='MATCH'))throw new Rejected('MATCHED_REVIEW_FILES_REQUIRED');
  const packet={format,taskId:h.taskId,contractDigest:h.contractDigest,planDigest:h.planDigest,handoffDigest:h.integrityDigest,sourceStatus:h.status,
    materializedInputDigest:first.materializedInputDigest,attemptsUsed:h.task.attemptsUsed,maxAttempts:h.task.maxAttempts,stopRequested:h.task.stopRequested,
    gates:h.gates.map(g=>({gateId:g.gateId,evidenceId:g.evidenceId,status:g.status,namedTests:g.testExpectationState})),
    criteria:h.acceptance.criteria.map(c=>({id:c.id,claimDigest:byteDigest(Buffer.from(c.claim,'utf8')),gateIds:c.gates.map(g=>g.gateId)})),
    files:files.map(({path,materializedDigest})=>({path,materializedDigest})),executionAuthority:'NONE',freshness:h.freshness,completion:h.completion,claimTruth:h.claimTruth};
  check(packet);const bytes=Buffer.from(JSON.stringify(packet)+'\n');if(bytes.length>limit)throw new Rejected('REVIEW_PACKET_TOO_LARGE');return bytes;
}
export function inspectReview(bytes:Buffer,expected:string) {
  if(bytes.length>limit)throw new Rejected('REVIEW_PACKET_TOO_LARGE');
  if(!expected||expected.length!==71||!/^sha256:[0-9a-f]{64}$/.test(expected))throw new Rejected('REVIEW_PIN_REQUIRED');
  if(byteDigest(bytes)!==expected)throw new Rejected('REVIEW_PIN_MISMATCH');
  let value:unknown;try{value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{throw new Rejected('INVALID_REVIEW_PACKET');}
  check(value);
  // Enforce writer encoding, including newline; JSON.parse alone loses duplicate keys.
  if(!Buffer.from(JSON.stringify(value)+'\n').equals(bytes))throw new Rejected('INVALID_REVIEW_ENCODING');
  return {method:'detached-pinned-bytes-only',pin:expected,origin:'NOT_AUTHENTICATED',evidenceRecheck:'NOT_RUN',currentInputs:'NOT_OBSERVED',packet:value};
}
/** Only an explicitly redirected private, finite regular file. No path/locator in either input is followed. */
function readPrivateInput(fd:0|3, max:number) {
  const missing=fd===0?'PRIVATE_REVIEW_FILE_REQUIRED':'PRIVATE_SUGGESTION_FILE_REQUIRED';
  let st;try{st=fstatSync(fd);}catch{throw new Rejected(missing);}
  if(!st.isFile()||st.uid!==process.getuid?.()||(st.mode&0o077)!==0)throw new Rejected(missing);
  if(st.size>max)throw new Rejected(fd===0?'REVIEW_PACKET_TOO_LARGE':'SUGGESTION_TOO_LARGE');
  const buf=Buffer.alloc(st.size+1);let n=0;
  while(n<buf.length){const got=readSync(fd,buf,n,buf.length-n,n);if(!got)break;n+=got;}
  if(n!==st.size)throw new Rejected('REVIEW_FILE_CHANGED');return buf.subarray(0,n);
}
export function reviewStdin(expected:string) { return inspectReview(readPrivateInput(0,limit),expected); }

const suggestionLimit=2048;
interface Suggestion {
  format:'vh-review-suggestion-v1';packetPin:string;criterionId:string;gateId:string;filePath:string;
  suggestion:'CHECK_ASSERTION_MEANING'|'COMPARE_REVIEWED_FILE';
}
const validSuggestion=new Ajv2020({strict:true}).compile<Suggestion>(obj({format:{const:'vh-review-suggestion-v1'},packetPin:hash,
  criterionId:id,gateId:id,filePath:label,suggestion:{enum:['CHECK_ASSERTION_MEANING','COMPARE_REVIEWED_FILE']}}));
/** Bind one untrusted suggestion to the separately pinned historical record. Not a host admission or task event. */
export function inspectSuggestion(packetBytes:Buffer, expected:string, bytes:Buffer){
  const {packet,pin}=inspectReview(packetBytes,expected);
  if(bytes.length>suggestionLimit)throw new Rejected('SUGGESTION_TOO_LARGE');
  let raw:string,value:unknown;
  try{raw=new TextDecoder('utf8',{fatal:true,ignoreBOM:true}).decode(bytes);value=JSON.parse(raw);}catch{throw new Rejected('INVALID_REVIEW_SUGGESTION');}
  // All keys and values allowed by this flat schema are whitespace-free ASCII. Ignore only JSON layout;
  // round-trip equality rejects duplicate keys and ambiguous/escaped spellings.
  if(!validSuggestion(value)||JSON.stringify(value)!==raw.replace(/[ \r\n\t]/g,''))throw new Rejected('INVALID_REVIEW_SUGGESTION');
  if(value.packetPin!==pin||!packet.criteria.find(c=>c.id===value.criterionId)?.gateIds.includes(value.gateId)||
    !packet.files.some(f=>f.path===value.filePath))throw new Rejected('SUGGESTION_BINDING_MISMATCH');
  return {method:'historical-reference-check-only',suggestion:value,origin:'NOT_AUTHENTICATED',executionAuthority:'NONE',
    evidenceRecheck:'NOT_RUN',currentInputs:'NOT_OBSERVED',claimTruth:'NOT_ESTABLISHED',completion:'UNAVAILABLE'};
}
export function reviewSuggestionInputs(expected:string){return inspectSuggestion(readPrivateInput(0,limit),expected,readPrivateInput(3,suggestionLimit));}

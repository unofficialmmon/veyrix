import { test } from 'node:test';
import assert from 'node:assert/strict';
import { byteDigest } from '../src/config.ts';
import { inspectReview, inspectSuggestion } from '../src/detached-review.ts';

// Synthetic bytes test shape/reader consistency only, never provenance.
const hash='sha256:'+'0'.repeat(64);
function sample(){return {format:'vh-detached-review-v1',taskId:'test',contractDigest:hash,planDigest:hash,handoffDigest:hash,
  sourceStatus:'REVIEW_INPUTS_AVAILABLE',materializedInputDigest:hash,attemptsUsed:1,maxAttempts:2,stopRequested:false,
  gates:[{gateId:'unit',evidenceId:'00000000-0000-4000-8000-000000000000',status:'ACTUAL_PASS',namedTests:'SATISFIED'}],
  criteria:[{id:'example',claimDigest:hash,gateIds:['unit']}],files:[{path:'notice/customer.md',materializedDigest:hash}],
  executionAuthority:'NONE',freshness:'UNKNOWN',completion:'UNAVAILABLE',claimTruth:'NOT_ESTABLISHED'};}
const bytes=(v:unknown)=>Buffer.from(JSON.stringify(v)+'\n');
const inspect=(b:Buffer)=>inspectReview(b,byteDigest(b));
const packet=bytes(sample()),pin=byteDigest(packet);
const suggestion={format:'vh-review-suggestion-v1',packetPin:pin,criterionId:'example',gateId:'unit',filePath:'notice/customer.md',suggestion:'CHECK_ASSERTION_MEANING'};
test('bound review suggestion only displays selected references, never host identity or execution authority',()=>{
 const r=inspectSuggestion(packet,pin,bytes(suggestion));assert.deepEqual(r.suggestion,suggestion);assert.equal(r.origin,'NOT_AUTHENTICATED');assert.equal(r.executionAuthority,'NONE');assert.equal(r.completion,'UNAVAILABLE');
});
for(const [name,patch] of Object.entries({approval:{approved:true},tool:{tool:'write'},prose:{suggestion:'deploy now'},absolute:{filePath:'/tmp/notice'},version:{format:'vh-review-suggestion-v2'},missing:{criterionId:undefined}}))test(`suggestion rejects ${name}`,()=>{
 assert.throws(()=>inspectSuggestion(packet,pin,bytes({...suggestion,...patch})),/INVALID_REVIEW_SUGGESTION/);
});
test('a known Gate outside the named criterion, unrelated file or different packet is not a bound suggestion',()=>{
 const p=sample();p.gates.push({...p.gates[0],gateId:'other',evidenceId:'00000000-0000-4000-8000-000000000001'});p.attemptsUsed=2;
 const b=bytes(p),expected=byteDigest(b);
 for(const patch of [{gateId:'other'},{filePath:'other.md'},{criterionId:'other'},{packetPin:pin}])assert.throws(()=>inspectSuggestion(b,expected,bytes({...suggestion,packetPin:expected,...patch})),/SUGGESTION_BINDING_MISMATCH/);
 assert.throws(()=>inspectSuggestion(b,pin,bytes(suggestion)),/REVIEW_PIN_MISMATCH/);
});
test('model streams, markdown, duplicate keys, invalid UTF8 and oversized output cannot become a suggestion',()=>{
 const s=JSON.stringify(suggestion);for(const text of [s+'\n'+s,'```json\n'+s+'\n```',s.replace('{','{"gateId":"other",')])assert.throws(()=>inspectSuggestion(packet,pin,Buffer.from(text)),/INVALID_REVIEW_SUGGESTION/);
 assert.throws(()=>inspectSuggestion(packet,pin,Buffer.from([255])),/INVALID_REVIEW_SUGGESTION/);assert.throws(()=>inspectSuggestion(packet,pin,Buffer.alloc(2049)),/SUGGESTION_TOO_LARGE/);
});
test('matching detached bytes are not authenticated, current evidence or authority',()=>{
 const r=inspect(bytes(sample()));assert.equal(r.origin,'NOT_AUTHENTICATED');assert.equal(r.currentInputs,'NOT_OBSERVED');assert.equal(r.evidenceRecheck,'NOT_RUN');assert.equal(r.packet.executionAuthority,'NONE');
});
test('any modification against a separately fixed pin fails, even with a valid other packet',()=>{
 const original=bytes(sample());assert.throws(()=>inspectReview(bytes({...sample(),taskId:'other'}),byteDigest(original)),/REVIEW_PIN_MISMATCH/);
 assert.throws(()=>inspectReview(original,''),/REVIEW_PIN_REQUIRED/);assert.throws(()=>inspect(Buffer.alloc(128*1024+1)),/REVIEW_PACKET_TOO_LARGE/);
});
for(const [name,change] of Object.entries({version:(p:ReturnType<typeof sample>)=>({...p,format:'vh-detached-review-v2'}),
 missing:(p:ReturnType<typeof sample>)=>({...p,planDigest:undefined}),pending:(p:ReturnType<typeof sample>)=>({...p,sourceStatus:'INCOMPLETE'}),
 instruction:(p:ReturnType<typeof sample>)=>({...p,argv:['echo','no']}),waiver:(p:ReturnType<typeof sample>)=>({...p,executionAuthority:'RESUME'}),
 unbound:(p:ReturnType<typeof sample>)=>({...p,criteria:[{...p.criteria[0],gateIds:['other']}]}),duplicate:(p:ReturnType<typeof sample>)=>({...p,gates:[...p.gates,...p.gates]}),
 overbudget:(p:ReturnType<typeof sample>)=>({...p,attemptsUsed:3}),unsafePath:(p:ReturnType<typeof sample>)=>({...p,files:[{...p.files[0],path:'../outside'}]}),
 command:(p:ReturnType<typeof sample>)=>({...p,files:[{...p.files[0],path:'$(touch BAD)'}]}),
 falsePass:(p:ReturnType<typeof sample>)=>({...p,gates:[{...p.gates[0],status:'ACTUAL_FAIL'}]})}))test(`matching pin cannot enable invalid ${name} packet`,()=>{
 assert.throws(()=>inspect(bytes(change(sample()))),/INVALID_REVIEW_/);
});
test('duplicate JSON keys, invalid UTF-8 and trailing/truncated data are rejected even if re-pinned',()=>{
 const s=bytes(sample()).toString();for(const b of [Buffer.from(s.replace('{','{"taskId":"other",')),Buffer.from(s.slice(0,-2)),Buffer.from(s+'\n'),Buffer.from([0xff])])assert.throws(()=>inspect(b),/INVALID_REVIEW_/);
});

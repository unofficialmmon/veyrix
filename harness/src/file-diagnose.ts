import * as fs from 'node:fs/promises';
import path from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { digest, exact, ID, Rejected } from './config.ts';
import { TaskStore } from './task-store.ts';
import type { TaskContract, TaskState } from './task-store.ts';
import type { FileOperation } from './coding-policy.ts';
import { SessionLeases } from './session-lease.ts';
import { UUID } from './store.ts';
import { reason } from './verifier.ts';
import { assessFileEffect } from './effect-review.ts';
import type { EffectReview } from './effect-review.ts';

export interface FileDiagnosisOptions { workspace: string; stateRoot: string; taskId: string; operationId: string }
const obj = (properties: Record<string, object>) => ({type:'object',additionalProperties:false,required:Object.keys(properties),properties});
const text = {type:'string',minLength:1,maxLength:4096};
const uuid = {type:'string',pattern:UUID.source,minLength:36,maxLength:36};
const ajv = new Ajv2020({strict:true});
const validOptions = ajv.compile<FileDiagnosisOptions>(obj({workspace:text,stateRoot:text,taskId:{type:'string',pattern:ID.source},operationId:uuid}));
const validTaskLock = ajv.compile<{nonce:string}>(obj({nonce:uuid}));
const validCoreLock = ajv.compile<{id:string;nonce:string;pid:number}>(obj({schemaVersion:{const:1},recordType:{const:'verifier-lock'},id:uuid,nonce:uuid,pid:{type:'integer',minimum:1}}));
interface Observation<T> { state:'PRESENT'|'ABSENT'|'INVALID'; reason:string|null; value:T|null }
type RecordSummary = Pick<FileOperation,'outcome'|'tool'|'path'|'requestDigest'|'admissionId'|'before'|'after'|'cancelled'|'capturedAt'>;
export interface FileDiagnosis {
  schemaVersion:1; recordType:'verifier-file-operation-diagnosis'; method:'read-only-investigation';
  taskId:string; operationId:string; workspaceId:string; contractDigest:string;
  status:'OBSERVED'|'BLOCKED';
  consistency:{state:'MATCHED_RECORD_READS'|'CHANGED_DURING_READ'|'UNKNOWN';reason:string|null};
  reference:'ACTIVE_RESERVATION'|'COMMITTED_REFERENCE'|'UNREFERENCED';
  taskState:{revision:number;digest:string;stopRequested:boolean;activeMutationId:string|null;activeGateAttemptId:string|null;
    committedMutations:number;mutationReservationsUsed:number;maxMutations:number;gateAttemptsUsed:number;verificationChargedMs:number};
  operationRecord:Observation<RecordSummary>;
  taskOperationLock:{state:'PRESENT'|'ABSENT'|'INVALID';reason:string|null};
  workspaceLock:{state:'RECORDED_THIS_OPERATION'|'RECORDED_OTHER_OPERATION'|'ABSENT'|'INVALID';reason:string|null;recordedId:string|null};
  sessionLease:Observation<{taskId:string;admissionId:string;epoch:number;association:'MATCHED_RECORDED_ADMISSION'|'OTHER_RECORDED_SESSION'}>;
  effectReview:EffectReview;ownerLiveness:'UNKNOWN';currentFileObservation:'NOT_RUN';effectAbsence:'NOT_ESTABLISHED';recovery:'MANUAL_DECISION_REQUIRED';
  freshness:'UNKNOWN';completion:'UNAVAILABLE';assurance:'advisory';isolation:'none';
}
async function exists(p:string):Promise<boolean>{try{await fs.lstat(p);return true;}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return false;throw e;}}
async function privatePath(p:string,kind:'file'|'directory'):Promise<void>{
  await exact(p,kind);const s=await fs.stat(p);if(s.uid!==process.getuid!()||(s.mode&0o077))throw new Rejected('INSECURE_DIAGNOSTIC_RECORD');
}
async function lockRecord<T>(dir:string,valid:(v:unknown)=>v is T):Promise<Observation<T>>{
  try{
    await privatePath(path.dirname(dir),'directory');if(!await exists(dir))return {state:'ABSENT',reason:null,value:null};
    await privatePath(dir,'directory');const p=path.join(dir,'owner.json');await privatePath(p,'file');
    if((await fs.stat(p)).size>16384)throw new Rejected('CORRUPT_DIAGNOSTIC_RECORD');
    const b=await fs.readFile(p);if(b.length>16384)throw new Rejected('CORRUPT_DIAGNOSTIC_RECORD');
    let v:unknown;try{v=JSON.parse(b.toString('utf8'));}catch{throw new Rejected('CORRUPT_DIAGNOSTIC_RECORD');}
    if(!valid(v))throw new Rejected('CORRUPT_DIAGNOSTIC_RECORD');return {state:'PRESENT',reason:null,value:v};
  }catch(e){return {state:'INVALID',reason:reason(e),value:null};}
}
async function operation(store:TaskStore,c:TaskContract,s:TaskState,id:string):Promise<Observation<FileOperation>>{
  try{
    const dir=path.join(store.location(c.id),'file-operations');
    if(!await exists(dir))return {state:'ABSENT',reason:null,value:null};await privatePath(dir,'directory');
    if(!await exists(path.join(dir,id+'.json')))return {state:'ABSENT',reason:null,value:null};
    const r=await store.fileOperation(c,id),a=await store.localAdmission(c,r.admissionId);
    if(a.epoch>(s.local?.epoch??0)||a.approvalId!==s.local?.approvalId||a.baselineId!==s.approval?.baselineId)throw new Rejected('FILE_DIAGNOSIS_BINDING_MISMATCH');
    const pending=s.coding!.active;
    if(pending?.id===id && (pending.tool!==r.tool||pending.path!==r.path||pending.requestDigest!==r.requestDigest||pending.admissionId!==r.admissionId))throw new Rejected('FILE_DIAGNOSIS_BINDING_MISMATCH');
    return {state:'PRESENT',reason:null,value:r};
  }catch(e){return {state:'INVALID',reason:reason(e),value:null};}
}
// Only a caller-selected task/UUID in an existing private store. No directory
// discovery, source/config/managed-file reads, process probe, daemon call, lock,
// initialization, state repair, adoption, counter refund, or retry.
export async function diagnoseFileOperation(input:FileDiagnosisOptions):Promise<FileDiagnosis>{
  let options:unknown;try{options=structuredClone(input);}catch{throw new Rejected('INVALID_FILE_DIAGNOSIS_REQUEST');}
  if(!validOptions(options))throw new Rejected('INVALID_FILE_DIAGNOSIS_REQUEST');
  const o=options,workspace=await exact(o.workspace,'directory'),store=new TaskStore(o.stateRoot,workspace),workspaceId=digest(workspace);
  const sample=async()=>{
    const {contract:c,state:s}=await store.read(o.taskId);
    if(!c.codingPolicy||!s.coding)throw new Rejected('CODING_POLICY_REQUIRED');
    const stop=await store.stopped(c),record=await operation(store,c,s,o.operationId);
    const taskLock=await lockRecord(path.join(store.location(c.id),'operation.lock'),validTaskLock);
    const coreLock=await lockRecord(path.join(store.root,'locks',workspaceId.slice(7)+'.lock'),validCoreLock);
    let lease:Observation<{taskId:string;admissionId:string;epoch:number;association:'MATCHED_RECORDED_ADMISSION'|'OTHER_RECORDED_SESSION'}>,leaseIdentity:unknown;
    try{
      const v=await new SessionLeases(store.root).read(workspaceId);leaseIdentity=v;
      if(!v)lease={state:'ABSENT',reason:null,value:null};else{
        const admission=s.local?.admissionId?await store.localAdmission(c,s.local.admissionId):null;
        const matched=v.taskId===c.id&&v.contractDigest===c.integrityDigest&&v.admissionId===s.local?.admissionId&&v.epoch===s.local?.epoch&&
          v.approvalId===s.local?.approvalId&&v.hostBindingDigest===admission?.hostBindingDigest;
        lease={state:'PRESENT',reason:null,value:{taskId:v.taskId,admissionId:v.admissionId,epoch:v.epoch,association:matched?'MATCHED_RECORDED_ADMISSION':'OTHER_RECORDED_SESSION'}};
      }
    }catch(e){lease={state:'INVALID',reason:reason(e),value:null};leaseIdentity=lease;}
    return {c,s,stop,record,taskLock,coreLock,lease,valid:[record,taskLock,coreLock,lease].every(v=>v.state!=='INVALID'),
      fingerprint:digest({contract:c.integrityDigest,state:s.integrityDigest,stop,record,taskLock,coreLock,leaseIdentity})};
  };
  const a=await sample();
  let consistency:FileDiagnosis['consistency'];
  try{const b=await sample();consistency=!a.valid||!b.valid?{state:'UNKNOWN',reason:'DIAGNOSIS_RECORD_INVALID'}:
    a.fingerprint===b.fingerprint?{state:'MATCHED_RECORD_READS',reason:null}:{state:'CHANGED_DURING_READ',reason:'DIAGNOSIS_RECORDS_CHANGED'};
  }catch(e){consistency={state:'UNKNOWN',reason:reason(e)};}
  const {c,s}=a,r=a.record.value;
  const summary:RecordSummary|null=r?{outcome:r.outcome,tool:r.tool,path:r.path,requestDigest:r.requestDigest,admissionId:r.admissionId,
    before:r.before,after:r.after,cancelled:r.cancelled,capturedAt:r.capturedAt}:null;
  const reference:FileDiagnosis['reference']=s.coding!.active?.id===o.operationId?'ACTIVE_RESERVATION':s.coding!.operations.some(v=>v.id===o.operationId)?'COMMITTED_REFERENCE':'UNREFERENCED';
  const operationRecord={state:a.record.state,reason:a.record.reason,value:summary};
  return {schemaVersion:1,recordType:'verifier-file-operation-diagnosis',method:'read-only-investigation',taskId:c.id,operationId:o.operationId,workspaceId,contractDigest:c.integrityDigest,
    status:consistency.state==='MATCHED_RECORD_READS'?'OBSERVED':'BLOCKED',consistency,
    reference,effectReview:assessFileEffect(consistency.state,reference,operationRecord),
    taskState:{revision:s.revision,digest:s.integrityDigest,stopRequested:a.stop,activeMutationId:s.coding!.active?.id??null,activeGateAttemptId:s.active?.id??null,
      committedMutations:s.coding!.operations.length,mutationReservationsUsed:s.coding!.operations.length+Number(!!s.coding!.active),maxMutations:c.codingPolicy!.maxMutations,
      gateAttemptsUsed:s.attempts.length+Number(!!s.active),verificationChargedMs:s.local?.chargedMs??0},
    operationRecord,taskOperationLock:{state:a.taskLock.state,reason:a.taskLock.reason},
    workspaceLock:{state:a.coreLock.state==='PRESENT'?(a.coreLock.value!.id===o.operationId?'RECORDED_THIS_OPERATION':'RECORDED_OTHER_OPERATION'):a.coreLock.state,
      reason:a.coreLock.reason,recordedId:a.coreLock.value?.id??null},sessionLease:a.lease,
    ownerLiveness:'UNKNOWN',currentFileObservation:'NOT_RUN',effectAbsence:'NOT_ESTABLISHED',recovery:'MANUAL_DECISION_REQUIRED',
    freshness:'UNKNOWN',completion:'UNAVAILABLE',assurance:'advisory',isolation:'none'};
}

import {randomUUID} from 'node:crypto';
import {digest,exact,Rejected} from './config.ts';
import {TaskStore} from './task-store.ts';
import type {TaskContract,TaskState} from './task-store.ts';
import {SessionLeases} from './session-lease.ts';
import {validateHostBinding} from './local-policy.ts';
import {localProfileDigest} from './local-profile.ts';
import type {HostBinding,SessionHandle} from './local-policy.ts';
import {validUsageInput,validateUsageMetadata,usageStopReason} from './usage-policy.ts';
import type {UsageInput,UsageRecord,UsageStopReason} from './usage-policy.ts';
export interface UsageContext {workspace:string;stateRoot:string;taskId:string;contractDigest:string;handle:SessionHandle;host:HostBinding}
export interface UsageCapture {state:'RECORDED'|'DUPLICATE'|'LIMIT_REACHED';id:string|null;stopReason?:UsageStopReason}
/** Read committed metadata only; also closes the crash gap between sample commit and stop publication. */
export async function assertUsageAllowance(store:TaskStore,c:TaskContract,s:TaskState):Promise<void>{
  if(!c.usagePolicy?.stopPolicy)return;
  const records=await Promise.all(s.usage!.samples.map(r=>store.usageRecord(c,r.id)));
  const why=usageStopReason(c.usagePolicy,records);if(why)throw new Rejected('TASK_OBSERVED_USAGE_STOP',{message:why});
}
// Trusted host metadata; optional observed-boundary stop is NOT a billing/hard model cap.
export async function recordTaskUsage(context:UsageContext,input:UsageInput):Promise<UsageCapture>{
  context=structuredClone(context);input=structuredClone(input);
  if(!validUsageInput(input))throw new Rejected('INVALID_USAGE_METADATA');validateUsageMetadata(input);validateHostBinding(context.host);
  if(context.host.host!=='pi-cli')throw new Rejected('USAGE_HOST_REQUIRED');
  const store=new TaskStore(context.stateRoot,await exact(context.workspace,'directory')),release=await store.acquire(context.taskId),leases=new SessionLeases(store.root);
  let uncertain=false;
  try{
    const{contract:c,state:s}=await store.read(context.taskId);
    if(c.integrityDigest!==context.contractDigest)throw new Rejected('TASK_CONTRACT_CHANGED');
    if(!c.usagePolicy||!s.usage||!s.local)throw new Rejected('USAGE_POLICY_REQUIRED');
    if(!s.approval)throw new Rejected('TASK_NOT_APPROVED');
    if(s.active||s.coding?.active)throw new Rejected('TASK_BUSY_OR_UNRECONCILED');
    if(s.local.admissionId!==context.handle.admissionId||s.local.epoch!==context.handle.epoch||digest(context.host)!==context.handle.hostBindingDigest)throw new Rejected('LOCAL_SESSION_CHANGED');
    if(context.host.profileDigest!==await localProfileDigest('pi-cli'))throw new Rejected('LOCAL_PROFILE_CHANGED');
    if((await leases.access(digest(store.workspace),context.handle))?.contractDigest!==c.integrityDigest)throw new Rejected('LOCAL_SESSION_CHANGED');
    if(await store.stopped(c))throw new Rejected('TASK_STOPPED');
    await assertUsageAllowance(store,c,s);
    const sourceKey=digest({sessionId:context.host.sessionId,entryId:input.entryId}),prior=s.usage.samples.find(r=>r.sourceKey===sourceKey);
    if(prior){
      const r=await store.usageRecord(c,prior.id);
      if(digest({tokens:r.tokens,reportedCostEstimate:r.reportedCostEstimate,stopReason:r.stopReason})!==digest({tokens:input.tokens,reportedCostEstimate:input.reportedCostEstimate,stopReason:input.stopReason}))throw new Rejected('USAGE_SOURCE_CHANGED');
      return {state:'DUPLICATE',id:prior.id};
    }
    if(s.usage.samples.length>=c.usagePolicy.maxSamples)return {state:'LIMIT_REACHED',id:null};
    const r:Omit<UsageRecord,'integrityDigest'>={schemaVersion:1,recordType:'verifier-host-usage',id:randomUUID(),taskId:c.id,contractDigest:c.integrityDigest,
      admissionId:context.handle.admissionId,hostBindingDigest:context.handle.hostBindingDigest,sourceKey,origin:'pi-cli-1.4.0-turn-end',
      tokens:input.tokens,reportedCostEstimate:input.reportedCostEstimate,stopReason:input.stopReason,capturedAt:new Date().toISOString()};
    uncertain=true;
    await store.saveUsageRecord(c,r);await store.usageRecord(c,r.id);
    // A known stop may still record already observed past usage. Failed stop/
    // lease/reference checks retain the task barrier; never retry/adopt an orphan.
    await store.stopped(c);if((await leases.access(digest(store.workspace),context.handle))?.contractDigest!==c.integrityDigest)throw new Rejected('LOCAL_SESSION_CHANGED');
    await store.writeState(c.id,{...s,revision:s.revision+1,usage:{samples:[...s.usage.samples,{id:r.id,sourceKey}]}},s.revision);
    const stopReason=c.usagePolicy.stopPolicy?usageStopReason(c.usagePolicy,[...await Promise.all(s.usage.samples.map(v=>store.usageRecord(c,v.id))),r]):null;
    if(stopReason)await store.stop(c.id); // Publication uncertainty keeps the task barrier. No reservation refund.
    uncertain=false;
    return {state:'RECORDED',id:r.id,...(stopReason?{stopReason}:{})};
  }catch(e){if(uncertain)throw new Rejected('TASK_NEEDS_RECONCILIATION');throw e;}
  finally{if(!uncertain)try{await release();}catch{throw new Rejected('TASK_NEEDS_RECONCILIATION');}}
}

import {constants} from 'node:fs';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import {digest,exact,ID,Rejected} from './config.ts';

export const bindingProfile='task-gate-run-v1';
export interface RunBinding { workspaceId:string;contractDigest:string;planDigest:string;taskId:string;attemptId:string;gateId:string;runId:string }
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const hash=(v:unknown)=>typeof v==='string'&&v.length===71&&/^sha256:[a-f0-9]{64}$/.test(v);
export function validBinding(b:RunBinding):boolean {
  return !!b&&Object.keys(b).sort().join(',')==='attemptId,contractDigest,gateId,planDigest,runId,taskId,workspaceId'&&
    [b.workspaceId,b.contractDigest,b.planDigest].every(hash)&&[b.taskId,b.gateId].every(x=>typeof x==='string'&&ID.test(x))&&
    [b.attemptId,b.runId].every(x=>typeof x==='string'&&x.length===36&&uuid.test(x))&&b.attemptId!==b.runId;
}
export function bindingFor(c:{workspace:string;integrityDigest:string;planDigest:string;id:string},attemptId:string,gateId:string,runId:string):RunBinding {
  const b={workspaceId:digest(c.workspace),contractDigest:c.integrityDigest,planDigest:c.planDigest,taskId:c.id,attemptId,gateId,runId};
  if(!validBinding(b))throw new Rejected('INVALID_RUN_BINDING');return b;
}
export function ownerRecord(binding:RunBinding){
  if(!validBinding(binding))throw new Rejected('INVALID_RUN_BINDING');
  const body={recordType:'verifier-task-run-owner',profile:bindingProfile,binding};return {...body,integrityDigest:digest(body)};
}
async function readSmall(file:string){
  await exact(file,'file');const fd=await fs.open(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try{const st=await fd.stat();if(!st.isFile()||st.nlink!==1||st.uid!==process.getuid!()||(st.mode&0o077)||st.size>4096)throw new Rejected('INVALID_BOUND_RUN_RECORD');
    const bytes=Buffer.alloc(st.size+1);let n=0;while(n<bytes.length){const r=await fd.read(bytes,n,bytes.length-n,n);if(!r.bytesRead)break;n+=r.bytesRead;}
    if(n!==st.size)throw new Rejected('INVALID_BOUND_RUN_RECORD');
    const raw=bytes.subarray(0,n),value=JSON.parse(raw.toString('utf8'));
    if(!raw.equals(Buffer.from(JSON.stringify(value)+'\n')))throw new Rejected('INVALID_BOUND_RUN_RECORD');return value;
  }finally{await fd.close();}
}
/** Exact, bounded lookup only. No run enumeration, resource inspection, task completion or recovery. */
export async function readBoundRun(root:string,b:RunBinding){
  const expected=ownerRecord(b),runs=path.join(root,'runs'),dir=path.join(runs,b.runId);
  for(const p of [root,runs,dir]){await exact(p,'directory');const st=await fs.stat(p);if(st.uid!==process.getuid!()||(st.mode&0o077))throw new Rejected('INVALID_BOUND_RUN_RECORD');}
  const owner=await readSmall(path.join(dir,'task-run-owner.json')),state=await readSmall(path.join(dir,'state.json'));
  if(digest(owner)!==digest(expected)||!state||Object.keys(state).sort().join(',')!=='id,phase,planDigest,recordType,schemaVersion,updatedAt'||
    state.schemaVersion!==1||state.recordType!=='verifier-run-state'||state.id!==b.runId||state.planDigest!==b.planDigest||
    !['reserved','dispatching','finished','needs-reconciliation'].includes(state.phase)||typeof state.updatedAt!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(state.updatedAt)||state.updatedAt.length!==24)throw new Rejected('RUN_BINDING_MISMATCH');
  return {runId:b.runId,phase:state.phase as string,fingerprint:digest({owner,state})};
}

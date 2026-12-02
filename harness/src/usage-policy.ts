import { Ajv2020 } from 'ajv/dist/2020.js';
import { Rejected } from './config.ts';
import { objectSchema, hashSchema, uuidSchema } from './local-policy.ts';
export interface UsageStopPolicy { profile:'observed-usage-stop-v1';maxKnownTokens:number;maxPositiveCostEstimate?:number }
export interface UsagePolicy { profile:'pi-live-usage-v1';maxSamples:number;stopPolicy?:UsageStopPolicy }
export type UsageStopReason = 'KNOWN_TOKEN_THRESHOLD'|'POSITIVE_COST_ESTIMATE_THRESHOLD'|'TOKEN_USAGE_UNKNOWN'|'COST_ESTIMATE_UNKNOWN'|'USAGE_SAMPLE_CAP';
export interface UsageState { samples:{id:string;sourceKey:string}[] }
export interface ReportedTokens { input:number;output:number;cacheRead:number;cacheWrite:number;total:number }
export interface UsageMetadata { tokens:ReportedTokens|null;reportedCostEstimate:number|null;stopReason:'stop'|'length'|'toolUse'|'error'|'aborted'|'deferred'|'unknown' }
export interface UsageInput extends UsageMetadata { entryId:string }
export interface UsageRecord extends UsageMetadata {
  schemaVersion:1;recordType:'verifier-host-usage';id:string;taskId:string;contractDigest:string;admissionId:string;hostBindingDigest:string;
  sourceKey:string;origin:'pi-cli-1.4.0-turn-end';capturedAt:string;integrityDigest:string;
}
export interface UsageView {
  profile:'pi-live-usage-v1';state:'PARTIAL_HOST_REPORTED'|'UNKNOWN';samples:number;maxSamples:number;captureLimitReached:boolean;
  knownTokenSubtotal:ReportedTokens|null;unknownTokenSamples:number;positiveCostEstimateSubtotal:number|null;unknownCostEstimateSamples:number;
  coverage:'partial-live-main-assistant-metadata';fullTaskUsage:'UNKNOWN';actualBilling:'UNKNOWN';enforcement:'none'|'observed-turn-boundary';
  stopControl?:{policy:UsageStopPolicy;decision:'CONTINUE'|'STOP_REQUIRED';reason:UsageStopReason|null;scope:'committed-main-assistant-samples';hardBillingCap:false};
}
const stopProperties={profile:{const:'observed-usage-stop-v1'},maxKnownTokens:{type:'integer',minimum:1,maximum:1e12}};
const stopSchema={...objectSchema(stopProperties),properties:{...stopProperties,maxPositiveCostEstimate:{type:'number',exclusiveMinimum:0,maximum:1e6}}};
const policyProperties={profile:{const:'pi-live-usage-v1'},maxSamples:{type:'integer',minimum:1,maximum:64}};
export const usagePolicySchema={...objectSchema(policyProperties),properties:{...policyProperties,stopPolicy:stopSchema}};
export const usageStateSchema=objectSchema({samples:{type:'array',maxItems:64,items:objectSchema({id:uuidSchema,sourceKey:hashSchema})}});
const n={type:'integer',minimum:0,maximum:1e12},nullable=(v:object)=>({anyOf:[v,{type:'null'}]});
const metadataProperties={tokens:nullable(objectSchema({input:n,output:n,cacheRead:n,cacheWrite:n,total:{...n,maximum:4e12}})),
  reportedCostEstimate:nullable({type:'number',exclusiveMinimum:0,maximum:1e6}),stopReason:{enum:['stop','length','toolUse','error','aborted','deferred','unknown']}};
const ajv=new Ajv2020({strict:true});
const validPolicy=ajv.compile<UsagePolicy>(usagePolicySchema);
export const validUsageInput=ajv.compile<UsageInput>(objectSchema({entryId:{type:'string',pattern:'^[A-Za-z0-9_-]{1,64}$',maxLength:64},...metadataProperties}));
export const validUsageRecord=ajv.compile<UsageRecord>(objectSchema({schemaVersion:{const:1},recordType:{const:'verifier-host-usage'},id:uuidSchema,
  taskId:{type:'string',pattern:'^[a-z0-9][a-z0-9-]{0,63}$',maxLength:64},contractDigest:hashSchema,admissionId:uuidSchema,hostBindingDigest:hashSchema,
  sourceKey:hashSchema,origin:{const:'pi-cli-1.4.0-turn-end'},capturedAt:{type:'string',pattern:'^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z$',maxLength:24},...metadataProperties,integrityDigest:hashSchema}));
export function validateUsagePolicy(p:UsagePolicy):void{if(!validPolicy(p))throw new Rejected('INVALID_USAGE_POLICY');}
export function validateUsageMetadata(m:UsageMetadata):void{
  const t=m.tokens;if(t&&(!t.total||t.total!==t.input+t.output+t.cacheRead+t.cacheWrite))throw new Rejected('INVALID_USAGE_METADATA');
}
// Project ONLY named numeric fields from a live terminal assistant event. Never
// clone/serialize content, thoughts, diagnostics, model IDs or session history.
export function projectUsageMetadata(message:unknown):UsageMetadata|null{
  if(!message||typeof message!=='object'||(message as {role?:unknown}).role!=='assistant')return null;
  const m=message as {usage?:any;stopReason?:unknown},u=m.usage;
  let tokens:ReportedTokens|null=null;
  if(u&&[u.input,u.output,u.cacheRead,u.cacheWrite].every(v=>Number.isSafeInteger(v)&&v>=0&&v<=1e12)){
    const total=u.input+u.output+u.cacheRead+u.cacheWrite;
    if(total>0&&u.totalTokens===total)tokens={input:u.input,output:u.output,cacheRead:u.cacheRead,cacheWrite:u.cacheWrite,total};
  }
  const cost=u?.cost;let reportedCostEstimate:number|null=null;
  if(cost&&[cost.input,cost.output,cost.cacheRead,cost.cacheWrite,cost.total].every(v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1e6)&&cost.total>0&&
    Math.abs(cost.total-cost.input-cost.output-cost.cacheRead-cost.cacheWrite)<=1e-8*Math.max(1,cost.total))reportedCostEstimate=cost.total;
  const stops=['stop','length','toolUse','error','aborted','deferred'];
  return {tokens,reportedCostEstimate,stopReason:typeof m.stopReason==='string'&&stops.includes(m.stopReason)?m.stopReason as UsageMetadata['stopReason']:'unknown'};
}
export function usageStopReason(p:UsagePolicy,records:UsageMetadata[]):UsageStopReason|null{
  const s=p.stopPolicy;if(!s)return null;
  if(records.some(r=>!r.tokens))return 'TOKEN_USAGE_UNKNOWN';
  if(s.maxPositiveCostEstimate!==undefined&&records.some(r=>r.reportedCostEstimate===null))return 'COST_ESTIMATE_UNKNOWN';
  if(records.reduce((n,r)=>n+(r.tokens?.total??0),0)>=s.maxKnownTokens)return 'KNOWN_TOKEN_THRESHOLD';
  if(s.maxPositiveCostEstimate!==undefined&&records.reduce((n,r)=>n+(r.reportedCostEstimate??0),0)>=s.maxPositiveCostEstimate)return 'POSITIVE_COST_ESTIMATE_THRESHOLD';
  return records.length>=p.maxSamples?'USAGE_SAMPLE_CAP':null;
}
export function usageView(p:UsagePolicy,records:UsageRecord[]):UsageView{
  const known=records.filter(r=>r.tokens),costs=records.filter(r=>r.reportedCostEstimate!==null);
  const sum:ReportedTokens={input:0,output:0,cacheRead:0,cacheWrite:0,total:0};
  for(const r of known)for(const k of Object.keys(sum) as (keyof ReportedTokens)[])sum[k]+=r.tokens![k];
  return {profile:p.profile,state:known.length||costs.length?'PARTIAL_HOST_REPORTED':'UNKNOWN',samples:records.length,maxSamples:p.maxSamples,captureLimitReached:records.length>=p.maxSamples,
    knownTokenSubtotal:known.length?sum:null,unknownTokenSamples:records.length-known.length,
    positiveCostEstimateSubtotal:costs.length?costs.reduce((s,r)=>s+r.reportedCostEstimate!,0):null,unknownCostEstimateSamples:records.length-costs.length,
    coverage:'partial-live-main-assistant-metadata',fullTaskUsage:'UNKNOWN',actualBilling:'UNKNOWN',enforcement:p.stopPolicy?'observed-turn-boundary':'none',
    ...(p.stopPolicy?{stopControl:{policy:structuredClone(p.stopPolicy),decision:usageStopReason(p,records)?'STOP_REQUIRED' as const:'CONTINUE' as const,
      reason:usageStopReason(p,records),scope:'committed-main-assistant-samples' as const,hardBillingCap:false as const}}:{})};
}

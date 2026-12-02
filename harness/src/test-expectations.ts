import {Ajv2020} from 'ajv/dist/2020.js';
import {createHash} from 'node:crypto';
export interface TestExpectations {profile:'node-required-leaves-v1';requiredPaths:string[][]}
export interface TestExpectationResult {
  profile:'node-required-leaves-v1';policyDigest:string;state:'NOT_OBSERVED'|'SATISFIED'|'UNSATISFIED';expected:number;matched:number;
  unmet:{index:number;reason:'MISSING'|'NON_PASSING'|'AMBIGUOUS'}[];
}
const obj=(properties:Record<string,object>)=>({type:'object',additionalProperties:false,required:Object.keys(properties),properties});
export const testExpectationsSchema=obj({profile:{const:'node-required-leaves-v1'},requiredPaths:{type:'array',minItems:1,maxItems:32,uniqueItems:true,
  items:{type:'array',minItems:1,maxItems:8,items:{type:'string',minLength:1,maxLength:200}}}});
export const testExpectationResultSchema=obj({profile:{const:'node-required-leaves-v1'},policyDigest:{type:'string',pattern:'^sha256:[a-f0-9]{64}$',minLength:71,maxLength:71},
  state:{enum:['NOT_OBSERVED','SATISFIED','UNSATISFIED']},expected:{type:'integer',minimum:1,maximum:32},matched:{type:'integer',minimum:0,maximum:32},
  unmet:{type:'array',maxItems:32,items:obj({index:{type:'integer',minimum:0,maximum:31},reason:{enum:['MISSING','NON_PASSING','AMBIGUOUS']}})}});
const ajv=new Ajv2020({strict:true}),policyValid=ajv.compile<TestExpectations>(testExpectationsSchema),resultValid=ajv.compile<TestExpectationResult>(testExpectationResultSchema);
export function validTestExpectations(v:unknown):v is TestExpectations {
  return policyValid(v)&&Buffer.byteLength(JSON.stringify(v))<=8192&&v.requiredPaths.every(p=>p.every(s=>s.trim()===s&&/^[\x20-\x7e]+$/u.test(s)&&!/[#\\]/u.test(s)));
}
// Fixed shape/key order is identical to canonical JSON for this value. No config
// dependency here: config imports the schema, while TAP imports the assessor.
export function expectationDigest(p:TestExpectations):string{
  return 'sha256:'+createHash('sha256').update(JSON.stringify({profile:p.profile,requiredPaths:p.requiredPaths})).digest('hex');
}
export function unobservedExpectations(p:TestExpectations):TestExpectationResult{
  return {profile:p.profile,policyDigest:expectationDigest(p),state:'NOT_OBSERVED',expected:p.requiredPaths.length,matched:0,unmet:[]};
}
export function validTestExpectationResult(v:unknown):v is TestExpectationResult{
  if(!resultValid(v)||v.matched>v.expected||new Set(v.unmet.map(x=>x.index)).size!==v.unmet.length||v.unmet.some(x=>x.index>=v.expected))return false;
  if(v.state==='NOT_OBSERVED')return v.matched===0&&v.unmet.length===0;
  return v.matched+v.unmet.length===v.expected&&(v.state==='SATISFIED'?v.matched===v.expected:v.matched<v.expected);
}
export function requiredLeafTracker(p:TestExpectations){
  if(!validTestExpectations(p))throw new Error('INVALID_TEST_EXPECTATIONS');
  const indices=new Map(p.requiredPaths.map((names,i)=>[JSON.stringify(names),i])),seen=p.requiredPaths.map(()=>({count:0,passing:0}));
  return {
    observe(names:readonly string[],passed:boolean):void{
      const index=indices.get(JSON.stringify(names));if(index===undefined)return;
      const entry=seen[index];entry.count=Math.min(2,entry.count+1);if(passed)entry.passing=Math.min(2,entry.passing+1);
    },
    result():TestExpectationResult{
      const unmet:TestExpectationResult['unmet']=[];let matched=0;
      for(const [index,s]of seen.entries())if(s.count===1&&s.passing===1)matched++;else unmet.push({index,reason:s.count>1?'AMBIGUOUS':s.count===0?'MISSING':'NON_PASSING'});
      return {...unobservedExpectations(p),state:unmet.length?'UNSATISFIED':'SATISFIED',matched,unmet};
    },
  };
}

#!/usr/bin/env node
// Local stdio bridge, not an editor adapter. The operator binds one contract at launch.
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import { isAbsolute, normalize, dirname, join, sep } from 'node:path';
import { mkdir, realpath, stat, writeFile } from 'node:fs/promises';
import { taskStatus } from '../dist/src/tasks.js';

const help = `Usage: node tools/host-link.mjs status WORKSPACE STATE_DIR TASK_ID CONTRACT_DIGEST
       node tools/host-link.mjs config claude|codex|pi WORKSPACE STATE_DIR TASK_ID CONTRACT_DIGEST
       node tools/host-link.mjs room NEW_DIR WORKSPACE STATE_DIR TASK_ID CONTRACT_DIGEST
       node tools/host-link.mjs serve WORKSPACE STATE_DIR TASK_ID CONTRACT_DIGEST
config prints a project-scoped stdio MCP config fragment, never writes settings.
status reports recorded task state only. No approval, edit, Gate or host launch.`;
const self = fileURLToPath(import.meta.url);
const [mode,...argv] = process.argv.slice(2);
const host = mode === 'config' ? argv.shift() : undefined;
const roomPath = mode === 'room' ? argv.shift() : undefined;
const [workspace,stateRoot,taskId,expected] = argv;
const tool = {name:'vh_task_status',description:'Read recorded progress for the one operator-selected Veyrix Harness contract. Does not verify, approve or edit.',inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:true,openWorldHint:false}};
const object = x => x !== null && typeof x === 'object' && !Array.isArray(x);
function checkArgs() {
  // No host-specific ${VAR}, {file:...}, tilde, shell or template interpretation in generated config.
  const literalPath = p => typeof p === 'string' && isAbsolute(p) && normalize(p) === p && !p.endsWith('/') && /^[A-Za-z0-9_./ -]+$/.test(p) && !p.includes('\n');
  if(argv.length!==4 || ![workspace,stateRoot,process.execPath,self].every(literalPath) || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(taskId) || taskId.includes('\n') || !/^sha256:[a-f0-9]{64}$/.test(expected) || expected.length!==71 || (mode==='config' && !['claude','codex','pi'].includes(host))) throw Error('INVALID_BINDING_ARGUMENTS');
}
async function status(){
  const s = await taskStatus({workspace,stateRoot},taskId,false); // no current-input observation or model-selected locator
  if(s.contractDigest!==expected) throw Error('CONTRACT_BINDING_MISMATCH');
  return {format:'vh-host-status-v1',taskId,contractDigest:expected,phase:s.phase,stopRequested:s.stopRequested,operationPending:s.operationPending,attemptsUsed:s.attemptsUsed,maxAttempts:s.maxAttempts,gates:s.gates.map(({gateId,latestStatus})=>({gateId,latestStatus})),executionAuthority:'NONE',currentInputs:'NOT_OBSERVED',freshness:s.freshness,completion:s.completion,assurance:s.assurance,isolation:s.isolation};
}
function config(host){
  const command=process.execPath, args=[self,'serve',...argv];
  if(host==='codex') return `[mcp_servers.veyrix_harness]\ncommand = ${JSON.stringify(command)}\nargs = ${JSON.stringify(args)}`;
  if(host==='pi') return JSON.stringify({mcpServers:{veyrix_harness:{command,args,toolExposure:{vh_task_status:'direct'}}}},null,2);
  return JSON.stringify({mcpServers:{veyrix_harness:{type:'stdio',command,args}}},null,2);
}
async function createRoom() {
  const parent=dirname(roomPath), pathOK=await realpath(parent)===parent && normalize(roomPath)===roomPath;
  const st=await stat(parent); // Path setup is an operator action; require an existing private, trusted parent.
  const inside=(p,base)=>p===base||p.startsWith(base+sep);
  if(!pathOK || !isAbsolute(roomPath) || !st.isDirectory() || st.uid!==process.getuid?.() || (st.mode & 0o077) || [workspace,stateRoot].some(p=>inside(roomPath,p)||inside(p,roomPath))) throw Error('PRIVATE_SEPARATE_ROOM_REQUIRED');
  await mkdir(roomPath,{mode:0o700}); // exclusive, never merge/replace an existing project or config
  for(const sub of ['.pi','.codex'])await mkdir(join(roomPath,sub),{mode:0o700});
  for(const [h,p] of [['pi','.pi/mcp.json'],['codex','.codex/config.toml'],['claude','.mcp.json']]) await writeFile(join(roomPath,p),config(h)+'\n',{flag:'wx',mode:0o600});
  // Portable fallback, including OpenCode. The literal argv was validated before emitting this script.
  await writeFile(join(roomPath,'vh-status'),'#!/bin/sh\nexec '+[process.execPath,self,'status',...argv].map(v=>`'${v}'`).join(' ')+'\n',{flag:'wx',mode:0o700});
  return 'Host review room ready. No workspace copied, no host launched, no editing authority granted.';
}
async function serve(){
  let phase='new';
  const reply=async msg=>{if(!process.stdout.write(JSON.stringify({jsonrpc:'2.0',...msg})+'\n')) await once(process.stdout,'drain');};
  async function line(bytes){
    let m;try{m=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{return reply({id:null,error:{code:-32700,message:'Parse error'}});}
    const validId=typeof m?.id==='string' || Number.isSafeInteger(m?.id);
    if(!object(m)||m.jsonrpc!=='2.0'||typeof m.method!=='string'||('id' in m&&!validId))return reply({id:null,error:{code:-32600,message:'Invalid request'}});
    const {id,method,params}=m;
    if(id===undefined){if(method==='notifications/initialized'&&phase==='initializing')phase='ready';return;}
    const err=(code,message)=>reply({id,error:{code,message}});
    const result=value=>reply({id,result:value});
    if(method==='ping')return result({});
    if(method==='initialize'&&phase==='new'&&object(params)&&typeof params.protocolVersion==='string'){
      phase='initializing';const versions=['2025-11-25','2025-06-18','2025-03-26','2024-11-05'];
      return result({protocolVersion:versions.includes(params.protocolVersion)?params.protocolVersion:versions[0],capabilities:{tools:{}},serverInfo:{name:'veyrix-harness',version:'0.1.0'}});
    }
    if(phase!=='ready')return err(-32600,'Not initialized');
    if(method==='tools/list')return result({tools:[tool]});
    if(method!=='tools/call')return err(-32601,'Method not found');
    if(!object(params)||params.name!==tool.name||Object.keys(params).some(k=>!['name','arguments','_meta'].includes(k))||('arguments' in params&&(!object(params.arguments)||Object.keys(params.arguments).length)))return err(-32602,'Expected vh_task_status with no arguments');
    try{return result({content:[{type:'text',text:JSON.stringify(await status())}]});}catch{return result({isError:true,content:[{type:'text',text:'BOUND_TASK_UNAVAILABLE'}]});}
  }
  // Bound the unfinished frame and process calls serially, including split UTF-8 / frames.
  let pending=Buffer.alloc(0);
  for await(const chunk of process.stdin){let start=0;
    while(start<chunk.length){const end=chunk.indexOf(10,start);const part=chunk.subarray(start,end<0?chunk.length:end);
      if(pending.length+part.length>32768)throw Error('MCP_FRAME_TOO_LARGE');
      pending=Buffer.concat([pending,part]);if(end<0)break;
      await line(pending);pending=Buffer.alloc(0);start=end+1;
    }
  }
  if(pending.length)throw Error('MCP_INCOMPLETE_FRAME');
}
try {
  if(mode==='--help'&&!argv.length)console.log(help);
  else {if(!['serve','config','status','room'].includes(mode))throw Error('INVALID_COMMAND');checkArgs();const initial=await status();
    if(mode==='serve')await serve();else console.log(mode==='room'?await createRoom():mode==='config'?config(host):JSON.stringify(initial));}
} catch(e){console.error(['INVALID_COMMAND','INVALID_BINDING_ARGUMENTS','CONTRACT_BINDING_MISMATCH','MCP_FRAME_TOO_LARGE','MCP_INCOMPLETE_FRAME','PRIVATE_SEPARATE_ROOM_REQUIRED'].includes(e.message)?e.message:e.code==='EEXIST'?'ROOM_EXISTS':'BOUND_TASK_UNAVAILABLE');process.exitCode=2;}

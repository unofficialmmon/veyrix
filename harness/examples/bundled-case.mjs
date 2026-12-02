// Two reviewed *bundled* consumers. No external manifests, plugin lookup, arbitrary argv, or install.
import {execFileSync} from 'node:child_process';
import {mkdir,mkdtemp,open,lstat,realpath,writeFile} from 'node:fs/promises';
import {constants} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {byteDigest,exact,DOCKER_IMAGE,NODE_VERSION,validateConfig} from '../dist/src/config.js';

const cases = new Map([
  ['pilot',{project:'pilot-cart',prefix:'vh-pilot-',hash:'90c2f80cad864c1a5f944eaaea89dcb2222cc4485add569eb235e0e7e5e14bea'}],
  ['document-qa',{project:'document-qa',prefix:'vh-document-qa-',hash:'54bdf6d17732c54eb2ee0a2efdac6d65aba71f5c8c1edfa7720f73d4f68a860c'}],
]);
async function pinned(file,hash){
  await exact(file,'file');const fd=await open(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try {
    const st=await fd.stat();if(!st.isFile()||st.size>65536)throw Error('unsupported bundled file');
    const buf=Buffer.alloc(st.size+1);let n=0;
    while(n<buf.length){const {bytesRead}=await fd.read(buf,n,buf.length-n,n);if(!bytesRead)break;n+=bytesRead;}
    const bytes=buf.subarray(0,n);if(n!==st.size||byteDigest(bytes)!=='sha256:'+hash)throw Error('bundled input pin mismatch');return bytes;
  }finally{await fd.close();}
}
const keys=(o,wanted)=>o&&Object.keys(o).sort().join('|')===wanted.sort().join('|');
export async function prepareCase(id){
  const c=cases.get(id);if(!c||process.argv.length!==2||process.version!==NODE_VERSION||process.platform!=='linux'||process.arch!=='x64')throw Error('unsupported bundled case, arguments or runtime');
  const {VH_DOCKER_CLIENT:client,VH_DOCKER_SOCKET:socket,VH_DOCKER_DAEMON_ID:daemonId}=process.env;
  if(!client||!socket||!daemonId||!path.isAbsolute(client)||!path.isAbsolute(socket)||!(await lstat(client)).isFile()||!(await lstat(socket)).isSocket())throw Error('승인된 기존 Docker client/socket 절대 경로와 daemon ID가 필요합니다.');
  const base=fileURLToPath(new URL('./'+id+'/',import.meta.url));const spec=JSON.parse(await pinned(path.join(base,'case.json'),c.hash));
  if(!keys(spec,['format','projectId','files','gates'])||spec.format!=='vh-bundled-qa-case-v1'||spec.projectId!==c.project)throw Error('unsupported case format');
  const names=Object.keys(spec.files),dirs=[...new Set(names.map(p=>p.split('/')[0]))];
  if(!names.length||names.length>64||names.some(p=>! /^(src|source|notice|test)\/[a-z0-9-]+(?:\.[a-z0-9]+)+(?![\s\S])/.test(p)))throw Error('invalid case input');
  const gates=Object.fromEntries(spec.gates.map(g=>{
    if(!keys(g,['id','test','facts','leaves'])||!g.test.startsWith('test/')||![g.test,...g.facts].every(p=>names.includes(p)))throw Error('unbound case gate');
    return [g.id,{kind:'command',claimKind:'test',executable:'node',cwd:'.',argv:['--test','--test-reporter=tap',g.test],env:{},envPassthrough:[],home:'temp',parser:'node-test-tap-v1',minimumTests:g.leaves.length,timeoutMs:10000,maxOutputBytes:1048576,waivable:false,
      testExpectations:{profile:'node-required-leaves-v1',requiredPaths:g.leaves.map(name=>[name])},testInputs:{profile:'fixed-test-inputs-v1',files:[g.test,...g.facts].map(path=>({path,digest:'sha256:'+spec.files[path]}))}}];
  }));
  const config=validateConfig({schemaVersion:1,recordType:'verifier-config',projectId:c.project,execution:{trustedProjectCode:true,requiredControls:[],backend:{profile:'docker-input-image-v1',client,socket,daemonId,image:DOCKER_IMAGE,platform:'linux/amd64',watchdog:'container-gate-timeout-v1'}},snapshot:{profile:'workspace-inputs-v2',readPaths:dirs,excludePaths:[],requiredFiles:names,dependencyRoots:[],outputPaths:[]},taskGatePolicy:{profile:'required-test-gates-v1',requiredGateIds:spec.gates.map(g=>g.id)},gates});
  const inputs=await Promise.all(names.map(async p=>[p,await pinned(path.join(base,p),spec.files[p])]));
  const root=await mkdtemp(path.join(await realpath('/tmp'),c.prefix)),workspace=path.join(root,'workspace');
  try{
    for(const dir of [...dirs,'.veyrix-harness'])await mkdir(path.join(workspace,dir),{recursive:true,mode:0o700});
    await mkdir(path.join(root,'state'),{mode:0o700});
    for(const [p,bytes] of [...inputs,['.veyrix-harness/config.json',JSON.stringify(config,null,2)+'\n']])await writeFile(path.join(workspace,p),bytes,{flag:'wx',mode:0o600});
    for(const args of [['init','-q','--object-format=sha1','--template='],['add','--',...dirs]])execFileSync('/usr/bin/git',['-c','core.hooksPath=/dev/null',...args],{cwd:workspace,env:{PATH:'/usr/bin:/bin',HOME:root,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null'}});
    return root;
  }catch(error){console.error(`부분 준비 디렉터리 보존(사용하지 마세요): ${root}`);throw error;}
}

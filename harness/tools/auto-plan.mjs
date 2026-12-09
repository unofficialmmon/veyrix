// Static discovery only: no git invocation, project imports, shell, or package scripts.
import fs from 'node:fs/promises';
import path from 'node:path';
import {constants} from 'node:fs';
import os from 'node:os';
import {exact,within,byteDigest,validateConfig,DOCKER_IMAGE,Rejected} from '../dist/src/config.js';
import {packageChecks} from './package-plan.mjs';
import {observeIndex} from '../dist/src/git-index.js';
import {executionBlockReason} from '../dist/src/verifier.js';
import {protectedCodingPath,checkCodingWorkspace,rejectVeyrix2Project,validateCodingPolicy} from '../dist/src/coding-policy.js';

// Callers running from TypeScript source have a different Rejected constructor than the built planner.
export {reason as planFailureReason} from '../dist/src/verifier.js';
export const fail=code=>{throw new Rejected(code);};
export async function stat(p){try{return await fs.lstat(p);}catch(e){if(e.code==='ENOENT')return null;throw e;}}
export async function textFile(p,max=65536,privateOnly=false){
  await exact(path.dirname(p),'directory');const fd=await fs.open(p,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try{const st=await fd.stat({bigint:true});if(!st.isFile()||st.nlink!==1n||st.size>BigInt(max)||(privateOnly&&(st.uid!==BigInt(process.getuid())||st.mode&0o077n)))fail('UNSUPPORTED_AUTO_FILE');
    const b=Buffer.alloc(Number(st.size)+1);let n=0;while(n<b.length){const r=await fd.read(b,n,b.length-n,n);if(!r.bytesRead)break;n+=r.bytesRead;}
    const after=await fs.lstat(p,{bigint:true});if(n!==Number(st.size)||after.ino!==st.ino||after.dev!==st.dev||after.ctimeNs!==st.ctimeNs)fail('AUTO_FILE_CHANGED');
    return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(b.subarray(0,n));
  }finally{await fd.close();}
}
const manifests=['package.json','pyproject.toml','pytest.ini','Cargo.toml','go.mod','Makefile'];
export async function projectRoot(cwd,home,isRegistered=async()=>false){
  cwd=await exact(cwd,'directory');let boundary,manifest,registered,depth=0;
  for(let d=cwd;d!==home&&d!==path.dirname(d);d=path.dirname(d)){
    if(++depth>64)fail('DISCOVERY_LIMIT');
    // An existing route may select a nested package, but cannot opt out of an enclosing v2 project.
    await rejectVeyrix2Project(d);
    if(registered)continue;
    if(await isRegistered(d)){if(boundary&&boundary!==d)fail('NESTED_MANAGED_PROJECT');registered=d;continue;}
    if(!boundary&&(await stat(path.join(d,'.git'))||await stat(path.join(d,'.veyrix-harness'))))boundary=d;
    if(!boundary&&!manifest){for(const m of manifests)if(await stat(path.join(d,m))){manifest=d;break;}}
  }
  if(registered)return registered;
  // An unbound nested package must not auto-enroll unrelated source from the outer Git project.
  return manifest&&boundary&&manifest.startsWith(boundary+'/')&&!await stat(path.join(boundary,'.veyrix-harness'))?manifest:boundary??manifest??cwd;
}
const none=(reason,hint=null)=>({mode:'native',reason,hint});
async function filesIn(root,dir,test){
  const result=[];let count=0;
  async function visit(prefix,depth){if(depth>5)fail('DISCOVERY_LIMIT');const d=await fs.opendir(await exact(path.join(root,prefix),'directory'));
    for await(const e of d){if(++count>128)fail('DISCOVERY_LIMIT');const p=prefix+'/'+e.name;if(!/^[A-Za-z0-9_+./-]+$/.test(p)||e.name.startsWith('.')||protectedCodingPath(p,true))fail('NONSTANDARD_LAYOUT');
      if(e.isDirectory())await visit(p,depth+1);else if(e.isFile()&&(test?/\.(test|spec)\.(mjs|cjs|js)$/:/\.(mjs|cjs|js)$/).test(e.name)&&(!test?!/\.(test|spec)\./.test(e.name):true))result.push(p);else fail('NONSTANDARD_LAYOUT');}}
  await visit(dir,0);return result.sort();
}
// Shared with interactive enrollment. A standalone draft always passes false;
// only enrollment's separately confirmed creation flow may persist a trusted config.
export function proposedConfig(p,{client,socket,daemonId},trustedProjectCode){
  const paths=[...p.scope,...p.context,...p.inputs];
  return validateConfig({schemaVersion:1,recordType:'verifier-config',projectId:'auto-project',
    execution:{trustedProjectCode,requiredControls:[],backend:{profile:'docker-input-image-v1',client,socket,daemonId,image:DOCKER_IMAGE,platform:'linux/amd64',watchdog:'container-gate-timeout-v1'}},
    snapshot:{profile:'workspace-inputs-v2',readPaths:paths,requiredFiles:paths,excludePaths:[],dependencyRoots:[],outputPaths:[]},
    taskGatePolicy:{profile:'required-test-gates-v1',requiredGateIds:['unit']},gates:{unit:{kind:'command',claimKind:'test',executable:'node',
      argv:['--test','--test-reporter=tap',...p.context],cwd:'.',env:{},envPassthrough:[],home:'temp',parser:'node-test-tap-v1',
      minimumTests:p.leaves.length,timeoutMs:10000,maxOutputBytes:1048576,waivable:false,
      testExpectations:{profile:'node-required-leaves-v1',requiredPaths:p.leaves.map(n=>[n])},testInputs:{profile:'fixed-test-inputs-v1',files:p.pins}}}});
}

export async function draftConfig(workspace,backend,reference){
  if(!workspace||path.resolve(workspace)!==workspace||within(workspace,os.homedir()))fail('DRAFT_REQUIRES_PROJECT_ROOT');
  if(workspace.split(path.sep).some(part=>part.startsWith('.'))||protectedCodingPath(workspace))fail('DRAFT_REQUIRES_STANDALONE_PROJECT');
  const root=await exact(workspace,'directory');
  if(!backend?.client||!backend.socket||!backend.daemonId)fail('DRAFT_REQUIRES_DOCKER_ENDPOINT');
  if([backend.client,backend.socket].some(p=>p!==path.resolve(p)||within(root,p)||/[\p{Cc}\p{Cf}]/u.test(p))||
    backend.client===backend.socket||!/^[-a-zA-Z0-9:]{1,128}(?![\s\S])/u.test(backend.daemonId))fail('INVALID_DOCKER_ENDPOINT');
  if(reference!==undefined&&!['TASK.md','README.md'].includes(reference))fail('UNSUPPORTED_DRAFT_REFERENCE');
  // Never infer a replacement for an enclosing project's policy. Do not inspect the user's global HOME metadata.
  let depth=0;
  for(let d=path.dirname(root);d!==path.dirname(d)&&d!==os.homedir();d=path.dirname(d)){
    if(++depth>64)fail('DISCOVERY_LIMIT');
    await rejectVeyrix2Project(d);
    for(const marker of ['.git','.veyrix-harness','veyrix.yml','veyrix.yaml','veyrix.lock.json','.agents']){
      if(await stat(path.join(d,marker)))fail('DRAFT_REQUIRES_STANDALONE_PROJECT');
    }
  }
  await checkCodingWorkspace(root);
  const p=await discover(root,backend,{draftOnly:true});
  if(p.mode!=='proposed')fail(p.reason??'NO_COMPATIBLE_ROOM_PLAN');
  if(reference!==undefined){
    if(!p.inputs.includes(reference))fail('DRAFT_REFERENCE_NOT_IN_INPUTS');
    p.pins.push({path:reference,digest:byteDigest(Buffer.from(await textFile(path.join(root,reference))))});
  }
  return proposedConfig(p,backend,false);
}

export async function discover(root,backend,{draftOnly=false}={}){
  const at=n=>path.join(root,n),has=async n=>Boolean(await stat(at(n)));
  await rejectVeyrix2Project(root);
  // Existing control data is never replaced by a guessed or weaker plan.
  if(await has('.veyrix-harness')){
    if(draftOnly)fail('DRAFT_CONFIG_ALREADY_EXISTS');
    const raw=await textFile(at('.veyrix-harness/config.json'),131072);const c=JSON.parse(raw),b=c.execution?.backend;
    if(backend&&!b&&c.recordType==='verifier-config'&&!Object.hasOwn(c,'snapshot')){
      validateConfig(c);const blocked=executionBlockReason(c);if(blocked)fail(blocked);
      return {mode:'package-copy',...packageChecks(raw,await textFile(at('package.json')))};
    }
    if(!backend||!b||['client','socket','daemonId'].some(k=>b[k]!==backend[k]))fail('SELECTED_BACKEND_MISMATCH');
    validateConfig(c);const blocked=executionBlockReason(c);if(blocked)fail(blocked);
    const required=c.snapshot?.requiredFiles;if(!Array.isArray(required)||!required.length||required.length>64)fail('EXPLICIT_ROOM_SCOPE_NEEDED');
    const refs=new Set(Object.values(c.gates??{}).flatMap(g=>(g.testInputs?.files??[]).map(x=>x.path)));
    const scope=required.filter(p=>/^src\/[A-Za-z0-9_+.\/-]+$/.test(p)&&!refs.has(p)&&!/\.(test|spec)\./.test(p)&&!protectedCodingPath(p));
    if(!scope.length)fail('EXPLICIT_ROOM_SCOPE_NEEDED');
    const context=required.filter(p=>refs.has(p)&&!protectedCodingPath(p,false));validateCodingPolicy({profile:'room-coding-v1',writePaths:scope,roomContext:context,maxMutations:20});
    return {mode:'configured',scope,context,configPin:byteDigest(Buffer.from(raw)),gates:Object.keys(c.gates)};
  }
  if(draftOnly&&(!(await stat(at('.git')))?.isDirectory()||!(await stat(at('.git/index')))?.isFile()))fail('NO_LOCAL_GIT_INDEX');
  if(await has('pyproject.toml')||await has('pytest.ini'))return none('PYTHON_PROJECT',await has('pytest.ini')?'pytest (감지한 설정)':'Python 테스트 설정 확인');
  if(await has('go.mod'))return none('GO_PROJECT','go test ./...');if(await has('Cargo.toml'))return none('RUST_PROJECT','cargo test');
  if(await has('Makefile'))return none('MAKE_PROJECT','Makefile의 테스트 target 확인');
  let pkg=false,explicitTests;
  if(await has('package.json')){pkg=true;let m;try{m=JSON.parse(await textFile(at('package.json')));}catch(e){if(e instanceof SyntaxError||e.code==='UNSUPPORTED_AUTO_FILE')return none('UNREADABLE_PACKAGE_MANIFEST');throw e;}
    if(!m||Array.isArray(m)||typeof m!=='object')return none('UNREADABLE_PACKAGE_MANIFEST');const script=m.scripts?.test;
    if(typeof script==='string'&&/^node --test(?: (?:test|tests)\/[A-Za-z0-9_./+-]+\.(?:test|spec)\.(?:js|mjs|cjs))+$/u.test(script))explicitTests=script.split(' ').slice(2);
    if((script!==undefined&&script!=='node --test'&&!explicitTests)||m.scripts?.pretest!==undefined||m.scripts?.posttest!==undefined||m.workspaces||Object.keys(m.dependencies??{}).length||Object.keys(m.devDependencies??{}).length)return none('PROJECT_TEST_REQUIRES_NATIVE_TOOLCHAIN',script?'package.json scripts.test (자동 실행 안 함)':null);
  }
  if(!backend)return none('DOCKER_NOT_CONFIGURED');
  if(!(await stat(at('.git')))?.isDirectory()||!(await stat(at('.git/index')))?.isFile())return none('NO_LOCAL_GIT_INDEX');
  const srcDirs=[],testDirs=[];for(const d of ['src','lib'])if(await has(d))srcDirs.push(d);for(const d of ['test','tests'])if(await has(d))testDirs.push(d);
  if(!srcDirs.length||!testDirs.length)return none('NO_COMPATIBLE_ROOM_PLAN');
  const agents=await stat(at('.agents'));if(await has('veyrix.yml')||await has('veyrix.yaml')||await has('veyrix.lock.json')||(agents&&(!agents.isDirectory()||await has('.agents/veyrix'))))return none('MANAGED_OWNERSHIP_REQUIRES_EXPLICIT_PLAN');
  try{await checkCodingWorkspace(root);
    const scope=(await Promise.all(srcDirs.map(d=>filesIn(root,d,false)))).flat();let tests=(await Promise.all(testDirs.map(d=>filesIn(root,d,true)))).flat();
    const allTests=tests;
    if(explicitTests){if(!explicitTests.every(t=>tests.includes(t))||new Set(explicitTests).size!==explicitTests.length)return none('PROJECT_TEST_LIST_MISMATCH');tests=explicitTests;}
    // The Gate requires every tracked file to be accounted for. Do not widen host context
    // or read unfamiliar tracked files to make the observation pass. Only propose named,
    // bounded auxiliary files as Gate inputs, visible before any project change.
    const index=await observeIndex(root);if(index.state!=='OBSERVED')return none('UNSUPPORTED_GIT_INDEX');
    const inputs=new Set(pkg?['package.json']:[]);const known=new Set([...scope,...tests,...inputs]);
    for(const e of index.entries){if(e.mode===0o120000||e.skipWorktree||e.intentToAdd||e.assumeValid)return none('UNSUPPORTED_TRACKED_INPUT');
      if(known.has(e.path))continue;
      if(!allTests.includes(e.path)&&!['README.md','TASK.md','LICENSE','LICENSE.md','.gitignore','package-lock.json'].includes(e.path))return none('TRACKED_SCOPE_REQUIRES_REVIEW');
      inputs.add(e.path);
    }
    let size=0;for(const p of [...scope,...tests,...inputs]){const st=await fs.lstat(path.join(root,p));if(!st.isFile()||st.nlink!==1||st.uid!==process.getuid()||st.size>65536||(size+=st.size)>2*1024*1024)return none('ROOM_FILE_LIMIT');}
    if(!scope.length||!tests.length||scope.length+tests.length+inputs.size>32)return none('DISCOVERY_LIMIT');
    const leaves=[],pins=[];for(const p of tests){const text=await textFile(at(p));const matches=[...text.matchAll(/^test\(\s*(['"])([^'"\\\r\n]{1,120})\1\s*,/gm)];if(!matches.length)return none('TEST_NAMES_NOT_INFERRED');leaves.push(...matches.map(m=>m[2]));pins.push({path:p,digest:byteDigest(Buffer.from(text))});}
    if(new Set(leaves).size!==leaves.length||leaves.length>32)return none('AMBIGUOUS_TEST_NAMES');
    return {mode:'proposed',scope,context:tests,inputs:[...inputs],indexDigest:index.digest,leaves,pins,gates:['unit']};
  }catch(e){if(['NONSTANDARD_LAYOUT','DISCOVERY_LIMIT','UNSUPPORTED_CODING_PATH','CODING_SELF_MODIFICATION_UNSUPPORTED','UNSUPPORTED_ALIAS'].includes(e.code))return none(e.code);throw e;}
}

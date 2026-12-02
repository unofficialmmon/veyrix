// Closed, copy-only package rehearsal. A legacy Gate is retained, not converted to a weaker exit check.
import path from 'node:path';
import fs from 'node:fs/promises';
import {byteDigest,validateConfig,testInvocation} from '../dist/src/config.js';
import {executionBlockReason} from '../dist/src/verifier.js';
import {protectedCodingPath} from '../dist/src/coding-policy.js';

const reject=code=>{throw Object.assign(new Error(code),{code});};
const testPath=/^tests?\/(?:[\w+-]+\/)*[\w.+-]+\.test\.(?:ts|js|mjs|cjs)$/u;
export function packageChecks(raw,manifest){
  const c=validateConfig(JSON.parse(raw)),blocked=executionBlockReason(c);if(blocked)reject(blocked);
  if(c.execution.backend||c.snapshot||c.taskGatePolicy)reject('PACKAGE_POLICY_UNSUPPORTED');
  const pkg=JSON.parse(manifest),s=pkg?.scripts;
  if(!s||typeof s.test!=='string'||pkg.workspaces||pkg.config||['test','build','typecheck'].some(n=>Object.hasOwn(s,'pre'+n)||Object.hasOwn(s,'post'+n)))reject('PACKAGE_LIFECYCLE_UNSUPPORTED');
  const args=s.test.split(' '),offset=args[1]==='--import'&&args[2]==='tsx'?3:1,tests=args.slice(offset+1);
  if(args[0]!=='node'||args[offset]!=='--test'||!tests.length||tests.length>64||new Set(tests).size!==tests.length||tests.some(t=>!testPath.test(t)))reject('PACKAGE_TEST_SCRIPT_UNSUPPORTED');
  if(s.typecheck!=='tsc --noEmit'||!['tsc --noEmit','npm run typecheck && vite build','npm run typecheck && vite build && tsc -p tsconfig.server.json'].includes(s.build))reject('PACKAGE_BUILD_SCRIPT_UNSUPPORTED');
  const gates=Object.entries(c.gates).map(([id,g])=>{
    if(g.claimKind!=='test'||g.cwd!=='.'||Object.keys(g.env).length||g.envPassthrough.length||g.testInputs)reject('PACKAGE_GATE_UNSUPPORTED');
    const files=testInvocation(g).files;if(files.some(f=>!testPath.test(f)))reject('PACKAGE_GATE_UNSUPPORTED');
    return {id,argv:[g.executable,...g.argv],files,minimumTests:g.minimumTests,timeoutMs:g.timeoutMs,maxOutputBytes:g.maxOutputBytes,...(g.testExpectations?{expectations:g.testExpectations}:{})};
  });
  return {configPin:byteDigest(Buffer.from(raw)),packagePin:byteDigest(Buffer.from(manifest)),scripts:{test:s.test,build:s.build,typecheck:s.typecheck},tests,gates};
}
// A subdirectory invocation narrows the editor view, not the verifier's input or Gate list.
export async function packageScope(root,cwd){
  const sub=path.relative(root,cwd);if(sub&&!/^(?:src|lib)(?:\/[\w+-]+)*$/.test(sub))reject('START_FROM_SOURCE_DIRECTORY');
  let seen=0;const scope=[];async function walk(rel,depth){if(depth>6)reject('PACKAGE_SCOPE_LIMIT');const folder=path.join(root,rel);if(await fs.realpath(folder)!==folder)reject('UNSUPPORTED_ALIAS');const entries=await fs.opendir(folder);
    for await(const e of entries){if(++seen>4096)reject('PACKAGE_SCOPE_LIMIT');const p=rel+'/'+e.name;if(e.name.startsWith('.')||protectedCodingPath(p,true))continue;if(e.isDirectory()){await walk(p,depth+1);continue;}if(!/\.(?:css|jsx?|mjs|tsx?)$/u.test(e.name)||/\.(?:test|spec)\./u.test(e.name))continue;
      if(!/^[\w./+-]+$/.test(p)||!e.isFile())reject('UNSUPPORTED_PACKAGE_SOURCE');scope.push(p);if(scope.length>64)reject('START_FROM_SOURCE_DIRECTORY');}}
  await walk(sub||'src',0);if(!scope.length)reject('NO_EDITABLE_PACKAGE_SOURCE');return scope.sort();
}

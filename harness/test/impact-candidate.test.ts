/** Developer experiment, not used for real-project reads, Gate selection or admission. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {digest} from '../src/config.ts';

// Input already selected by the fixture; never resolve through the actual filesystem.
function build(inputs:Map<string,string>){
 const edges=new Map<string,Set<string>>(),unknown=new Set<string>();
 for(const [name,text] of inputs){
  const seen=new Set<string>();edges.set(name,seen);
  function edge(spec:ts.Expression|undefined,cwd:string){
   if(!spec||!ts.isStringLiteral(spec)){unknown.add(name);return;}
   const target=path.posix.normalize(path.posix.join(cwd,spec.text));
   if(inputs.has(target))seen.add(target);else unknown.add(name); // Never open missing paths.
  }
  function visit(n:ts.Node){
   if(ts.isImportDeclaration(n)||ts.isExportDeclaration(n)){
    const m=n.moduleSpecifier;if(m&&ts.isStringLiteral(m)&&!m.text.startsWith('node:'))edge(m,path.posix.dirname(name));
   }else if(ts.isCallExpression(n)){
    if(n.expression.kind===ts.SyntaxKind.ImportKeyword)edge(n.arguments[0],path.posix.dirname(name));
    else if(ts.isIdentifier(n.expression)&&n.expression.text==='readFileSync')edge(n.arguments[0],'.');
   }
   ts.forEachChild(n,visit);
  }
  if(name.endsWith('.mjs'))visit(ts.createSourceFile(name,text,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS));
 }
 return {edges,unknown};
}
function experiment(){
 let entry:{key:string;graph:ReturnType<typeof build>}|undefined,parses=0;
 return (inputs:Map<string,string>,target:string,cache:boolean)=>{
  // Bounded one-entry experiment. Membership + exact bytes keyed BEFORE accessing the old graph.
  const key=digest([...inputs]);if(!cache||entry?.key!==key){entry={key,graph:build(inputs)};parses++;}
  const reached=new Set([target]);let size;
  do{size=reached.size;for(const [name,deps] of entry.graph.edges)if([...deps].some(d=>reached.has(d)))reached.add(name);}while(reached.size!==size);
  return {candidates:inputs.has(target)?[...reached].filter(n=>n.endsWith('.test.mjs')).sort():[],unknown:[...entry.graph.unknown],parses,coverage:'PARTIAL',gatePolicy:'UNCHANGED'};
 };
}
for(const [kit,target,files] of [ ['pilot','src/cart.mjs',['src/cart.mjs','test/cart-update.test.mjs','test/cart-remove.test.mjs']],['document-qa','notice/customer.md',['notice/customer.md','source/change.json','test/impact.test.mjs','test/window.test.mjs']] ] as const)test(`scoped impact candidate: ${kit}, hot/cold agree; scope shrink invalidates`,async()=>{
 const inputs=new Map<string,string>();for(const name of files)inputs.set(name,await readFile(new URL('../examples/'+kit+'/'+name,import.meta.url),'utf8'));
 const hot=experiment(),cold=experiment(),measure=(fn:()=>void)=>{const start=performance.now();fn();return performance.now()-start;};
 const a=measure(()=>{for(let i=0;i<12;i++)cold(inputs,target,false);}),b=measure(()=>{for(let i=0;i<12;i++)hot(inputs,target,true);});
 const expected=[...files].filter(f=>f.endsWith('.test.mjs')).sort();assert.deepEqual(hot(inputs,target,true).candidates,expected);
 assert.deepEqual(cold(inputs,target,false).candidates,expected);assert.equal(hot(inputs,target,true).parses,1);assert.equal(cold(inputs,target,false).parses,14);
 console.log(JSON.stringify({fixture:kit,queries:12,coldMs:a,hotMs:b,coldParsePasses:12,hotParsePasses:1,inputBytes:[...inputs.values()].reduce((n,s)=>n+Buffer.byteLength(s),0),coverage:'PARTIAL'}));
 inputs.delete(expected[0]);const shrunk=hot(inputs,target,true);assert.deepEqual(shrunk.candidates,expected.slice(1));assert.equal(shrunk.parses,2);
 inputs.set(expected[1],"await import(process.env.TEST_TARGET)");const changed=hot(inputs,target,true);assert.deepEqual(changed.candidates,[]);assert.deepEqual(changed.unknown,[expected[1]]);assert.equal(changed.parses,3);
});
test('static re-export chain is a candidate; dynamic consumer stays unknown, never a reason to skip its Gate',()=>{
 const inputs=new Map([['src/api.mjs','export const value=1'],['src/barrel.mjs',"export {value} from './api.mjs'"],['test/static.test.mjs',"import {value} from '../src/barrel.mjs'"],['test/dynamic.test.mjs',"await import('../src/'+process.env.IMPL)"]]);
 const r=experiment()(inputs,'src/api.mjs',true);assert.deepEqual(r.candidates,['test/static.test.mjs']);assert.deepEqual(r.unknown,['test/dynamic.test.mjs']);assert.equal(r.coverage,'PARTIAL');assert.equal(r.gatePolicy,'UNCHANGED');
});

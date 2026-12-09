import { test } from 'node:test';
import assert from 'node:assert/strict';
const {default: install, review} = await import(new URL('../../tools/pi-assist.mjs',import.meta.url).href);
const msg = (id:string,role:string,content:unknown,more={}) => ({type:'message',id,message:{role,content,...more}});
const call = (id:string,path:string) => ({type:'toolCall',name:'edit',id,arguments:{path}});
const result = (id:string,content:unknown,isError:boolean) => msg('result'+id,'toolResult',content,{toolCallId:id,toolName:'edit',isError});

test('a failed edit and an assistant assertion alone do not establish an intervention or recovery',()=>{
  const s=review([msg('u','user','Review this'),msg('a','assistant',[call('e','same')]),result('e',[{type:'text',text:'tool output should not be copied'}],true),msg('b','assistant',[{type:'thinking',thinking:'private reasoning'},{type:'text',text:'I solved it'}])]);
  assert.match(s,/개입 미관측/);assert.match(s,/개선 후보/);assert.match(s,/모델: I solved it/);assert.doesNotMatch(s,/개입 확인|후속 관측|private reasoning|tool output should not be copied/);
});
test('only a receipt present in the final result counts; sibling, other-path and later-request success do not count as recovery',()=>{
  const entries:any[]=[msg('u','user','Repair'),msg('a','assistant',[call('x','one'),call('sibling','one')])];
  const hooks=new Map(); const ctx={sessionManager:{getBranch:()=>entries},hasUI:false};
  install({on:(n:string,h:unknown)=>hooks.set(n,h),registerCommand:()=>{},appendEntry:(customType:string,data:object)=>entries.push({type:'custom',customType,data})});
  const e={toolName:'edit',toolCallId:'x',isError:true,content:[{type:'text',text:'mismatch'}]};
  assert.equal(hooks.get('tool_result')({...e,parentToolCallId:'parent'},ctx),undefined);
  assert.equal(hooks.get('tool_result')({...e,isError:false},ctx),undefined);
  const patched=hooks.get('tool_result')(e,ctx); assert.deepEqual(patched.content[0],e.content[0]); assert.ok(!('isError' in patched));
  assert.doesNotMatch(review([...entries,result('x',e.content,true)]),/개입 확인/);
  entries.push(result('x',patched.content,true),result('sibling',[],false),msg('b','assistant',[call('other','two')]),result('other',[],false));
  assert.match(review(entries),/개입 확인 1건/);assert.doesNotMatch(review(entries),/후속 관측/);
  const later=[msg('c','assistant',[call('new','one')]),result('new',[],false)];assert.match(review([...entries,...later]),/후속 관측/);assert.doesNotMatch(review([...entries,msg('u2','user','New task'),...later]),/후속 관측/);
});

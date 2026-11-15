'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const ui=fs.readFileSync(path.join(__dirname,'../src/rd-care-dmc-history-addon.js'),'utf8');
const first=ui.indexOf(' async function search(){');
const last=ui.indexOf('\n async function view(no){',first);
if(first<0||last<first)throw Error('Could not isolate the student search controller');
const logic=ui.slice(first,last);
function harness(initial='student'){
 const output={results:['old result'],profile:['old pupil identity','old pupil portrait','old scores'],pending:[],messages:[]};
 const target={isConnected:true,replaceChildren(){output.results.length=0},
  append(value){output.results.push(value)}};
 const profile={replaceChildren(){output.profile.length=0}};
 const input={value:initial};
 const dialog={querySelector(key){
  return {'.rd-dmc-search':input,'.rd-dmc-results':target,'.rd-dmc-profile':profile}[key]||null;
 }};
 const req=()=>new Promise((resolve,reject)=>output.pending.push({resolve,reject}));
 const say=(message,warning)=>output.messages.push({message,warning});
 const make=(tag,value)=>({tag,text:value});
 const button=(value,handler)=>({text:value,handler});
 const view=()=>{};
 const state=new Function('dialog','req','say','make','button','view',
  'let seq=0,viewSeq=4;\n'+logic+'\nreturn {search,get:()=>({seq,viewSeq})};')(
  dialog,req,say,make,button,view);
 return {output,target,profile,input,...state};
}
test('search click clears old pupil photo, scores and results BEFORE the network finishes',async()=>{
 const h=harness('ตัวอย่าง'),pending=h.search();
 assert.deepEqual(h.output.results,[]);
 assert.deepEqual(h.output.profile,[]);
 assert.equal(h.get().viewSeq,5);
 assert.equal(h.output.messages.at(-1).message,'กำลังค้นหานักเรียน...');
 assert.equal(h.output.pending.length,1);
 h.output.pending[0].resolve({items:[{student_no:'S001',full_name:'นักเรียนใหม่',classroom_label:'ม.1/1'}]});
 await pending;
 assert.equal(h.output.results.length,1);
 assert.equal(h.output.profile.length,0,'old profile must not reappear after search returns');
});
test('empty/short query still clears previous student without querying server',async()=>{
 const h=harness(' ');
 await h.search();
 assert.deepEqual(h.output.profile,[]);
 assert.deepEqual(h.output.results,[]);
 assert.equal(h.output.pending.length,0);
 assert.match(h.output.messages.at(-1).message,/อย่างน้อย 2/);
});
test('stale response from previous search never overwrites the newest results',async()=>{
 const h=harness('นักเรียนแรก'),old=h.search();
 h.input.value='นักเรียนใหม่';const newer=h.search();
 assert.equal(h.output.pending.length,2);
 h.output.pending[1].resolve({items:[]});
 await newer;
 assert.equal(h.output.results[0].text,'ไม่พบนักเรียนในทะเบียน');
 h.output.pending[0].resolve({items:[{student_no:'old',full_name:'ชื่อเดิม',classroom_label:'ม.1/1'}]});
 await old;
 assert.equal(h.output.results.length,1);
 assert.equal(h.output.results[0].text,'ไม่พบนักเรียนในทะเบียน');
 assert.deepEqual(h.output.profile,[]);
});
test('changing classroom cancels prior search and old pupil detail requests',()=>{
 assert.match(ui,/const clearSelection=\(\)=>\{[\s\S]*?results\?\.replaceChildren\(\);profile\?\.replaceChildren\(\);[\s\S]*?\+\+seq;\+\+viewSeq;/);
 assert.match(ui,/if\(requestSeq!==seq\|\|!dialog\|\|!target\.isConnected\)return/);
 assert.match(ui,/nextView!==viewSeq/);
});

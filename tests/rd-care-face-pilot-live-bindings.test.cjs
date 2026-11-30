'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

const pilot=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-face-pilot.js'),'utf8');
const preview=fs.readFileSync(path.resolve(__dirname,'../src/legacy-preview.cjs'),'utf8');

// Exercise the production pilot open() event wiring with a stubbed DOM whose
// simulation-only controls have actually been removed. This used to throw
// "Cannot read properties of null (reading 'addEventListener')" on page open.
function openHarness(production){
 const begin=pilot.indexOf(' function open(options){');
 const end=pilot.indexOf('\n window.RDFacePilot=rootApi;',begin);
 assert.ok(begin>=0&&end>begin,'open() source is present');
 const listeners=new Map();
 const nodes=new Map();
 let cleared=0,mounted=0;
 const node=name=>({
  addEventListener(type,fn){
   listeners.set(name+':'+type,fn);
  },
  replaceChildren(){cleared++}
 });
 for(const key of [
  '[data-face-start]','[data-face-stop]','[data-face-search]',
  '[data-face-verify]','[data-face-clear]','[data-face-sessions]'
 ])nodes.set(key,node(key));
 const host={isConnected:true,querySelector:selector=>nodes.get(selector)||null};
 const doc={hidden:false,addEventListener(){},getElementById(){return null}};
 const win={RDFaceEnrollmentUI:{mount(){mounted++}},
  addEventListener(){},removeEventListener(){}};
 const render=(_host,isReal)=>{
  assert.equal(isReal,production);
  if(isReal){
   nodes.delete('[data-face-clear]');
   nodes.delete('[data-face-sessions]');
  }
 };
 const open=new Function('stop','render','window','document','within',
  'MutationObserver','show','start','cameraStopped','search','verify',
  'let state=null;\n'+pilot.slice(begin,end)+'\nreturn open;')(
   ()=>{},render,win,doc,selector=>nodes.get(selector)||null,
   undefined,()=>{},()=>{},()=>{},()=>{},()=>{});
 const options={host,search:async()=>({items:[]})};
 if(production)options.enrollment={
  status:async()=>({enabled:false}),register:async()=>({ok:false}),
  revoke:async()=>({ok:false})
 };
 assert.doesNotThrow(()=>open(options));
 return {listeners,cleared:()=>cleared,mounted};
}

test('production enrollment opens with removed simulation buttons without throwing',()=>{
 const h=openHarness(true);
 assert.equal(h.mounted,1);
 assert.ok(h.listeners.has('[data-face-start]:click'));
 assert.ok(h.listeners.has('[data-face-stop]:click'));
 assert.ok(h.listeners.has('[data-face-search]:input'));
 assert.equal(h.listeners.has('[data-face-clear]:click'),false);
 assert.equal(h.listeners.has('[data-face-verify]:click'),true);
 // Manual staff-selected overlay is available; automatic identification is not.
});

test('opt-in camera pilot retains its manual confirmation and clear list controls',()=>{
 const h=openHarness(false);
 assert.equal(h.mounted,0);
 assert.ok(h.listeners.has('[data-face-verify]:click'));
 assert.ok(h.listeners.has('[data-face-clear]:click'));
 h.listeners.get('[data-face-clear]:click')();
 assert.equal(h.cleared(),1);
});

test('LIVE registration loads the corrected camera script rather than the previous cached URL',()=>{
 assert.ok(preview.includes('face-pilot.js?rd_face=pilot_08_live_enrollment_openfix02_manual_name'),
  'the LIVE HTML must include the exact cache-busted pilot URL');
});

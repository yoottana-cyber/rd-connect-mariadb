'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-student-photo-display.js'),'utf8');

function fixture(total=560){
 const frames=[],requests=[],slots=Array.from({length:total},(_,i)=>({
  dataset:{rdPhotoId:String(i+1),photoState:''},
  textContent:'',
  replaceChildren(){this.textContent=''},
  removeAttribute(){},setAttribute(){},
  append(){throw Error('no image exists in this mocked response')}
 }));
 let rootPresent=true,outstanding=0,maxOutstanding=0,observer;
 const document={
  currentScript:{src:'https://school.invalid/web/rd-care/original-ui/student-photo-display.js'},
  body:{style:{overflow:''}},
  querySelector(selector){
   if(selector==='.rd-shell,.rd-portal-mobile'||selector==='.rd-shell')
    return rootPresent?{}:null;
   if(selector==='#app')return {};
   return null;
  },
  querySelectorAll(selector){
   if(selector==='[data-rd-photo-id]')return slots;
   if(selector.startsWith('[data-rd-photo-id="')){
    const id=selector.slice(19,-2);
    return slots.filter(el=>el.dataset.rdPhotoId===id);
   }
   return [];
  },
  addEventListener(){}
 };
 class Observer{
  constructor(callback){this.callback=callback;observer=this}
  observe(){}
 }
 const fetch=(url,options)=>{
  assert.match(url,/api\/student-photos\/visible\?ids=/);
  assert.equal(options.credentials,'same-origin');
  assert.equal(options.cache,'no-store');
  const ids=new URL(url,'https://school.invalid').searchParams.get('ids').split(',');
  assert.ok(ids.length>0&&ids.length<=80,'preserve server 80-ID limit');
  outstanding++;maxOutstanding=Math.max(maxOutstanding,outstanding);
  return new Promise((resolve,reject)=>{
   let finished=false;
   requests.push({ids,respond(items=[]){
    assert.equal(finished,false);finished=true;outstanding--;
    resolve({ok:true,json:async()=>({items})});
   },reject(){
    assert.equal(finished,false);finished=true;outstanding--;
    reject(Error('network unavailable'));
   }});
  });
 };
 vm.runInNewContext(source,{
  document,MutationObserver:Observer,URL,fetch,
  location:{href:'https://school.invalid/web/rd-care/'},
  window:{addEventListener(){}},
  requestAnimationFrame:fn=>{frames.push(fn)},
  queueMicrotask,console
 },{timeout:1000});
 const nextFrame=()=>{
  assert.ok(frames.length,'expected a scheduled frame');
  frames.shift()();
 };
 const mutate=()=>observer.callback([{type:'childList',addedNodes:[]}]);
 const tick=()=>new Promise(resolve=>setImmediate(resolve));
 return {slots,requests,frames,nextFrame,mutate,tick,
  get outstanding(){return outstanding},
  get maxOutstanding(){return maxOutstanding},
  set rootPresent(v){rootPresent=v}};
}
test('560 visible pupils are fetched in at most 3 simultaneous private batches of 80',async()=>{
 const f=fixture();
 f.nextFrame();
 assert.equal(f.requests.length,3);
 assert.equal(f.outstanding,3);
 f.mutate();f.nextFrame();
 assert.equal(f.requests.length,3,'pending pupils must not be requested twice');
 let i=0;
 while(i<7){
  assert.ok(f.requests[i],'batch '+i+' should be dispatched');
  f.requests[i++].respond();
  await f.tick();
 }
 assert.equal(f.requests.length,7,'560 pupils require exactly 7 batches');
 assert.equal(f.outstanding,0);
 assert.equal(f.maxOutstanding,3);
 assert.ok(f.slots.every(s=>s.dataset.photoState==='none'),'all slots resolved');
 f.mutate();f.nextFrame();
 assert.equal(f.requests.length,7,'resolved metadata is reused in memory within session');
});
test('an old session response cannot overwrite the newer session photo state',async()=>{
 const f=fixture(160);
 f.nextFrame();
 assert.equal(f.requests.length,2);
 f.rootPresent=false;
 f.mutate();f.nextFrame();
 f.rootPresent=true;
 f.mutate();f.nextFrame();
 assert.equal(f.requests.length,4,'new session starts clean, not blocked by stale requests');
 for(const old of f.requests.slice(0,2))old.respond(
  old.ids.map(id=>({id:Number(id),photo_version:'obsolete'})));
 await f.tick();
 assert.ok(f.slots.every(s=>s.dataset.photoState!== 'obsolete'));
 for(const fresh of f.requests.slice(2,4))fresh.respond();
 await f.tick();
 assert.ok(f.slots.every(s=>s.dataset.photoState==='none'),
  'new session resolves correctly despite older responses');
});
test('metadata network failure degrades into placeholders without blocking attendance',async()=>{
 const f=fixture(161);
 f.nextFrame();
 assert.equal(f.requests.length,3);
 for(const request of f.requests)request.reject();
 await f.tick();
 assert.equal(f.outstanding,0);
 assert.ok(f.slots.every(s=>s.dataset.photoState==='none'));
 f.mutate();f.nextFrame();
 assert.equal(f.requests.length,3,'network errors must not start infinite retries');
});
test('one-pass metadata painting avoids a document-wide scan for every student',()=>{
 assert.match(source,/const PHOTO_BATCH_SIZE=80,MAX_ACTIVE_PHOTO_BATCHES=3/);
 assert.match(source,/const receivedIds=new Set\(ids\)/);
 assert.match(source,/document\.querySelectorAll\('\[data-rd-photo-id\]'\)\.forEach\(slot=>/);
 assert.match(source,/if\(stored\.has\(id\)\)paint\(id,\[s\]\)/);
 assert.match(source,/requestAnimationFrame\(inspect\)/);
 assert.match(source,/if\(seq===requestNumber\)for\(const id of ids\)pending\.delete\(id\)/);
 assert.doesNotMatch(source,/localStorage|sessionStorage|caches\.open|CacheStorage/);
});

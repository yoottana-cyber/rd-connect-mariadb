'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const Guard=require('../src/rd-care-score-retry-guard.cjs');
const Live=require('../src/legacy-live-ui.cjs'),Preview=require('../src/legacy-preview.cjs');
const root=path.resolve(__dirname,'../legacy-original-web');
const original=name=>fs.readFileSync(path.join(root,name),'utf8');
const strip=s=>s.replace(/^export /gm,'');
const originalConduct=original('score-recording.js');
const originalAdjustment=original('behavior-adjustment.js');
const readyAdjustment=Preview.patchAdjustmentUi(originalAdjustment);
const conduct=Live.cleanLiveUi('score-recording.js',originalConduct);
const adjustment=Live.cleanLiveUi('behavior-adjustment.js',readyAdjustment.text);
function fakeDocument(){
 const nodes=new Map(),multi=new Map();
 function elem(key){
  if(!nodes.has(key))nodes.set(key,{
   value:'',disabled:false,isConnected:true,
   listeners:{},dataset:{},addEventListener(type,handler){this.listeners[type]=handler},
   remove(){this.removed=true}
  });
  return nodes.get(key);
 }
 const document={
  querySelector:selector=>elem(selector),
  querySelectorAll:selector=>multi.get(selector)||[]
 };
 const choice=elem('choice');
 choice.dataset.adjustmentStudent='11';
 const conductChoice=elem('conductChoice');
 conductChoice.dataset.scoreChoice='11';
 multi.set('[data-adjustment-student]',[choice]);
 multi.set('[data-score-choice]',[conductChoice]);
 return {document,elem,choice,conductChoice};
}
test('LIVE score and adjustment modules are compiled, idempotent, and keep original RAR modules byte-immutable',()=>{
 assert.equal(readyAdjustment.reason,'installed');
 assert.match(conduct,/RD_CARE_SCORE_RETRY_GUARD_V1/);
 assert.match(adjustment,/RD_CARE_ADJUSTMENT_RETRY_GUARD_V1/);
 assert.equal(Live.cleanLiveUi('score-recording.js',conduct),conduct);
 assert.equal(Live.cleanLiveUi('behavior-adjustment.js',adjustment),adjustment);
 assert.doesNotThrow(()=>new Function(strip(conduct)));
 assert.doesNotThrow(()=>new Function(strip(adjustment)));
 assert.match(conduct,/maxlength="255"/);
 assert.match(adjustment,/maxlength="255"/);
 assert.match(conduct,/pendingRequestId&&u\.pendingFingerprint!==fingerprint/);
 assert.match(adjustment,/state\.pendingRequestId&&state\.pendingFingerprint!==fingerprint/);
 assert.match(adjustment,/if\(!state\.pendingRequestId\)\{/);
 assert.match(adjustment,/Do not re-preview the reduced balance/);
 assert.equal((adjustment.match(/const fingerprint=JSON\.stringify/g)||[]).length,1);
 assert.doesNotMatch(originalConduct,/RD_CARE_SCORE_RETRY_GUARD_V1/);
 assert.doesNotMatch(originalAdjustment,/RD_CARE_ADJUSTMENT_RETRY_GUARD_V1/);
});
test('live HTTP module adapter delivers guards after optional UUID injection',()=>{
 const cfg={mount:'/web/rd-connect-rebuild-lab',env:{
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:'live'
 }};
 function served(name){
  const out={};
  const result=Preview.preview({method:'GET'},{
   writeHead(status){out.status=status},
   end(body){out.body=String(body||'')}
  },{pathname:'/original-ui/'+name},cfg,
  ()=>({'Content-Security-Policy':"default-src 'self'; img-src 'self' data:"}),
  ()=>{throw Error('static response rejected')});
  assert.equal(result,true);assert.equal(out.status,200);
  return out.body;
 }
 assert.match(served('score-recording.js'),/RD_CARE_SCORE_RETRY_GUARD_V1/);
 const js=served('behavior-adjustment.js');
 assert.match(js,/RD_CARE_ADJUSTMENT_RETRY_GUARD_V1/);
 assert.match(js,/request_id:state\.pendingRequestId/);
 assert.doesNotThrow(()=>new Function(strip(js)));
});
test('ambiguous adjustment POST retries same UUID WITHOUT stale balance preview; changed draft is blocked',async()=>{
 const ui=fakeDocument(),feedback=[],calls=[],today='2026-11-10';
 ui.elem('#adjustmentRule').value='2';
 ui.elem('#adjustmentReason').value='ช่วยเหลืองาน';
 const make=new Function('document','crypto',strip(adjustment)+'\nreturn createBehaviorAdjustment;')(
  ui.document,crypto);
 let previewCalls=0,creditWrites=0,first=true,firstId='';
 const api=async(url,options={})=>{
  calls.push({url,body:options.body});
  if(url.startsWith('/api/students?'))return {items:[{
   id:11,roll_no:1,full_name:'Student',student_no:'70011',classroom_id:4
  }]};
  if(url==='/api/affairs/behavior/approved-adjustments')return {items:[{id:2,name:'งานดูแล',points:5}]};
  if(url==='/api/affairs/behavior/adjust/preview'){
   previewCalls++;return {rule:{id:2,points:5},items:[{student_id:11,remaining:5,eligible:true}],all_eligible:true};
  }
  if(url==='/api/affairs/behavior/adjust/bulk'){
   const {request_id}=options.body;
   assert.match(request_id,/^[a-f0-9-]{36}$/);
   if(!firstId)firstId=request_id;
   assert.equal(request_id,firstId,'retry must have original committed request id');
   if(first){first=false;creditWrites++;throw new Error('response lost AFTER commit')}
   return {ok:true,count:1,replayed:true,adjusted_total:5};
  }
  throw Error('Unexpected API '+url);
 };
 const instance=make({api,mount:()=>{},safeRun:fn=>fn(),toast:(x,b)=>feedback.push({x,b}),
  rooms:()=>[{id:4,label:'ม.1/4'}],getRoomId:()=>4,setRoomId(){},
  getTab:()=> 'adjustment',escapeHtml:String,scorePopup:{open:async()=>{}}});
 await instance.load();
 ui.choice.listeners.change({currentTarget:{dataset:{adjustmentStudent:'11'},checked:true}});
 const submit=()=>ui.elem('#adjustmentRecordForm').listeners.submit({preventDefault(){}});
 await assert.rejects(submit,/response lost AFTER commit/);
 assert.equal(previewCalls,1);assert.equal(creditWrites,1);
 ui.elem('#adjustmentReason').value='เปลี่ยนรายละเอียด';
 await submit();
 assert.equal(feedback.at(-1).b,true);
 assert.match(feedback.at(-1).x,/คำขอบันทึกก่อนหน้ายังไม่ทราบผล/);
 assert.equal(calls.filter(x=>x.url.endsWith('/adjust/bulk')).length,1,
  'changed draft must not issue a second UUID');
 ui.elem('#adjustmentReason').value='ช่วยเหลืองาน';
 await submit();
 assert.equal(previewCalls,1,'do not reject a committed request based on reduced balance');
 assert.equal(calls.filter(x=>x.url.endsWith('/adjust/bulk')).length,2);
 assert.equal(creditWrites,1,'ledger changes once even though client resubmits');
});
test('ambiguous conduct POST cannot silently switch to new UUID if user changes the reason',async()=>{
 const ui=fakeDocument(),feedback=[],today=new Date(Date.now()+7*3600*1000).toISOString().slice(0,10);
 ui.elem('#scoreRule').value='12';
 ui.elem('#scoreReason').value='เหตุการณ์ที่บันทึก';
 ui.elem('#scoreSchoolDate').value=today;
 const make=new Function('document','crypto',strip(conduct)+'\nreturn createScoreRecording;')(
  ui.document,crypto);
 let bulkCount=0,first=true,requestId=null;
 const api=async(url,options={})=>{
  if(url==='/api/classrooms/catalog')return {items:[{id:4,label:'ม.1/4'}]};
  if(url.startsWith('/api/score/roster?'))return {items:[{
   id:11,roll_no:1,student_no:'70011',full_name:'Student',classroom_id:4
  }]};
  if(url==='/api/affairs/behavior/rules')return {items:[{
   id:12,name:'เกณฑ์ทั่วไป',category:'minor',points:-5,active:1,automatic:0
  }]};
  if(url==='/api/affairs/behavior/record/bulk'){
   bulkCount++;
   if(requestId===null)requestId=options.body.request_id;
   assert.equal(options.body.request_id,requestId);
   if(first){first=false;throw new Error('response lost')}
   return {count:1,warned:1,deducted:0,replayed:true};
  }
  throw Error('Unexpected API '+url);
 };
 const instance=make({api,mount:()=>{},safeRun:fn=>fn(),
  toast:(x,b)=>feedback.push({x,b}),rooms:()=>[{id:4,label:'ม.1/4'}],
  getRoomId:()=>4,setRoomId(){},getTab:()=> 'behavior',getUser:()=>({role:'teacher'}),
  escapeHtml:String,scorePopup:{open:async()=>{}}});
 await instance.load();
 ui.conductChoice.listeners.change({currentTarget:{dataset:{scoreChoice:'11'},checked:true}});
 const submit=()=>ui.elem('#scoreForm').listeners.submit({preventDefault(){}});
 await assert.rejects(submit,/response lost/);
 assert.equal(bulkCount,1);
 ui.elem('#scoreReason').value='แก้ข้อความ';
 await submit();
 assert.equal(bulkCount,1);
 assert.match(feedback.at(-1).x,/คำขอบันทึกก่อนหน้ายังไม่ทราบผล/);
 ui.elem('#scoreReason').value='เหตุการณ์ที่บันทึก';
 await submit();
 assert.equal(bulkCount,2);
});
test('definite rejected adjustment POST clears the blocked UUID so teacher can correct',async()=>{
 assert.match(adjustment,/Number\(error\?\.httpStatus\)>=400&&Number\(error\?\.httpStatus\)<500/);
 assert.match(conduct,/Number\(error\?\.httpStatus\)>=400&&Number\(error\?\.httpStatus\)<500/);
});
test('older variants cannot accidentally install only half an idempotency adapter',()=>{
 const unknown="export const unrecognized=true;";
 assert.equal(Guard.patchBehaviorAdjustment(unknown),unknown);
 assert.equal(Guard.patchScoreRecording(unknown),unknown);
});

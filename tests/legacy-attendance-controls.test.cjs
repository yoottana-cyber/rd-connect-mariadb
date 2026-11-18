'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),
 fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {preview}=require('../src/legacy-preview.cjs');
const original=path.resolve(__dirname,'../legacy-original-web/app.js');
function serve(write,mode='lab'){
 const output={};
 const res={
  writeHead(status,headers){output.status=status;output.headers=headers},
  end(bytes){output.js=String(bytes)}
 };
 preview({method:'GET'},res,{pathname:'/original-ui/app.js'},
  {mount:'/web/rd-connect-rebuild-lab',env:{
   RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',
   RD_LEGACY_PERIOD_WRITE_LAB:write?'1':'0',RD_OPERATION_MODE:mode
  }},
  ()=>({'Content-Security-Policy':"default-src 'self'; img-src 'self' data:"}),
  ()=>{throw Error('unexpected response')});
 assert.equal(output.status,200);
 return output.js;
}
test('served LAB attendance UI uses an iterable querySelectorAll collection, for both write modes',()=>{
 const raw=fs.readFileSync(original,'utf8');
 assert.ok(raw.includes("const controls=$('#room,#day,#periodDay,#slot,#markAll,#teachingNote,[data-student]');"),
  'original RAR web assets must remain byte-exact');
 for(const enabled of [false,true]){
  const served=serve(enabled);
  assert.ok(served.includes("const controls=$$('#room,#day,#periodDay,#slot,#markAll,#teachingNote,[data-student]');"),
   'must invoke the already-declared iterable $$ helper, not a single DOM Element');
  assert.equal(served.includes("const controls=$('#room,#day,#periodDay,#slot,#markAll,#teachingNote,[data-student]');"),false);
  assert.ok(served.includes("for(const input of controls)input.disabled=true;"));
  assert.ok(served.includes("for(const input of controls)if(input.isConnected)input.disabled=false;"));
  assert.ok(served.includes('function $$(sel){return [...document.querySelectorAll(sel)]}'));
 }
 assert.match(serve(true),/ยังไม่ส่ง Push ไปยังผู้ปกครองหรือครูที่ปรึกษา/);
 assert.equal(fs.readFileSync(original,'utf8'),raw,'serving LAB patches never modifies original app.js');
});
test('clicking save disables every control, submits once, then restores even on network error',async()=>{
 const source=serve(true);
 const start=source.indexOf('async function saveAttendance(){');
 const end=source.indexOf('\nasync function loadLate()',start);
 assert.ok(start>0&&end>start,'original saveAttendance function found');
 const fnText=source.slice(start,end);
 const savedButton={textContent:'✓ ยืนยันและบันทึกทั้งห้อง',disabled:false,isConnected:true};
 const controls=[{disabled:false,isConnected:true},{disabled:false,isConnected:true},{disabled:false,isConnected:true}];
 const state={kind:'period',date:'2026-11-04',roomId:3,slotId:55,
  students:[{id:11},{id:12}],statuses:{11:'present',12:'leave'},
  teachingNote:'',attendanceSaving:false,pushFeedback:null};
 let calls=0,reloads=0,networkError=false;
 const ctx={
  state,
  $:selector=>selector==='#saveAttendance'?savedButton:null,
  $$:()=>controls,
  confirm:()=>true,
  api:async(route,options)=>{
   calls++;
   assert.equal(route,'/api/attendance');
   assert.equal(options.method,'POST');
   assert.ok(state.attendanceSaving);
   assert.ok(controls.every(item=>item.disabled));
   assert.ok(savedButton.disabled);
   assert.equal(options.body.entries.length,2);
   if(networkError)throw Error('temporary connection failure');
   return {saved:2,push:{ready:false,reason:'lab_push_disabled',events:0}};
  },
  toast:()=>{},loadAttendance:async()=>{reloads++},
  takeAttendanceSnapshot:()=>({snapshot:true}),
  updateAttendanceDraftNotice:()=>{}
 };
 const save=vm.runInNewContext('('+fnText+')',ctx,{filename:'served-app.js'});
 await save();
 assert.equal(calls,1);assert.equal(reloads,1);
 assert.equal(state.attendanceSaving,false);
 assert.equal(savedButton.disabled,false);
 assert.ok(controls.every(item=>!item.disabled));
 networkError=true;
 await assert.rejects(()=>save(),/ยังไม่สามารถยืนยันผลการบันทึกได้/);
 assert.equal(calls,2);assert.equal(reloads,1);
 assert.equal(state.attendanceSaving,false);
 assert.equal(savedButton.disabled,false);
 assert.ok(controls.every(item=>!item.disabled));
});

test('LIVE period save reports attendance and adds a delivery warning only for changed truancy',async()=>{
 const source=serve(false,'live');
 const start=source.indexOf('async function saveAttendance(){');
 const end=source.indexOf('\nasync function loadLate()',start);
 assert.ok(start>0&&end>start);
 const state={
  kind:'period',date:'2026-11-18',roomId:3,slotId:55,
  students:[{id:11}],statuses:{11:'truancy'},teachingNote:''
 };
 const notices=[];
 let result;
 const context={
  state,$:()=>null,$$:()=>[],confirm(message){
   assert.match(message,/คำนวณคะแนนพฤติกรรมตามเกณฑ์ของโรงเรียน/);
   assert.doesNotMatch(message,/หักคะแนนพฤติกรรม -10|ยังไม่ส่ง Push/);
   return true;
  },
  async api(route,{method}){
   assert.equal(route,'/api/attendance');
   assert.equal(method,'POST');
   return result;
  },
  toast:message=>notices.push(message),
  loadAttendance:async()=>{},
  takeAttendanceSnapshot:()=>({})
 };
 const save=vm.runInNewContext('('+source.slice(start,end)+')',context);
 for(const [reason,created,reversed,showWarning] of [
  ['queued_for_dispatch',1,0,false],
  ['push_not_ready',0,0,false],
  ['push_not_ready',1,0,true],
  ['push_not_ready',0,1,true]
 ]){
  result={saved:1,push:{reason},truancy_new:created,truancy_reversed:reversed};
  await save();
  assert.equal(notices.pop(),'บันทึกเช็กชื่อสำเร็จ 1 คน'+
   (showWarning?' • ยังไม่สามารถส่งการแจ้งเตือนเหตุหนีเรียนได้':''));
 }
 assert.equal(Object.hasOwn(state,'pushFeedback'),false);
});

'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const Live=require('../src/legacy-live-ui.cjs');
const Guard=require('../src/rd-care-attendance-draft-guard.cjs');
const archive=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/app.js'),'utf8');
const served=Live.cleanLiveUi('app.js',archive);
const strip=source=>source.replace(/^import .*?;\s*$/gm,'').replace(/^export /gm,'');

test('LIVE staff attendance protects unsaved teaching notes on period date change',()=>{
 assert.match(served,/RD_CARE_ATTENDANCE_DATE_DRAFT_GUARD_V1/);
 assert.match(served,/RD_CARE_ATTENDANCE_STALE_WRITE_GUARD_V2/);
 assert.match(served,/attendanceServerStatuses=Object.fromEntries\(entries.map/);
 assert.doesNotMatch(archive,/RD_CARE_ATTENDANCE_DATE_DRAFT_GUARD_V1/);
 assert.equal(Live.cleanLiveUi('app.js',served),served);
 assert.doesNotThrow(()=>new Function(strip(served)));
 const section=served.slice(served.indexOf('function renderAttendance(){'),
  served.indexOf('function updateAttendanceControls(){'));
 assert.match(section,/if\(!confirmAttendanceExit\(\)\)\{e\.target\.value=state\.date;return\}/);
 assert.match(section,/state\.date=e\.target\.value;state\.slotId=null;await loadAttendance\(\)/);
 // The already guarded empty-timetable handler must remain untouched.
 assert.match(served,/if\(!confirmAttendanceExit\(\)\)\{e\.target\.value=state\.date;return\}\s*state\.date=e\.target\.value;state\.slotId=null;await loadAttendance\(\)/);
});
function harness(permission){
 const section=served.slice(served.indexOf('function renderAttendance(){'),
  served.indexOf('function updateAttendanceControls(){'));
 const start=section.indexOf(" $('#periodDay')?.addEventListener('change',");
 const end=section.indexOf("\n $('#slot')?.addEventListener",start);
 assert.ok(start>=0&&end>start,'period date listener exists inside attendance screen');
 const code=section.slice(start,end).trim();
 const state={date:'2026-11-09',slotId:55,teachingNote:'บันทึกกิจกรรมที่ยังไม่บันทึก'};
 const input={value:'2026-11-10'},listeners=new Map();
 let checks=0,load=0;
 const safeRun=cb=>cb();
 const dollar=selector=>selector==='#periodDay'?{
  addEventListener:(type,cb)=>listeners.set(type,cb)
 }:null;
 new Function('$','safeRun','state','confirmAttendanceExit','loadAttendance',code)(
  dollar,safeRun,state,()=>{checks++;return permission},async()=>{load++});
 return {state,input,checks:()=>checks,loads:()=>load,listener:listeners.get('change')};
}
test('canceling date change preserves unsaved attendance draft and restores old picker value',async()=>{
 const h=harness(false);
 await h.listener({target:h.input});
 assert.equal(h.checks(),1);
 assert.equal(h.loads(),0);
 assert.equal(h.state.date,'2026-11-09');
 assert.equal(h.state.slotId,55);
 assert.equal(h.input.value,'2026-11-09');
 assert.equal(h.state.teachingNote,'บันทึกกิจกรรมที่ยังไม่บันทึก');
});
test('confirming date change reloads exactly once and clears prior timetable selection',async()=>{
 const h=harness(true);
 await h.listener({target:h.input});
 assert.equal(h.checks(),1);
 assert.equal(h.loads(),1);
 assert.equal(h.state.date,'2026-11-10');
 assert.equal(h.state.slotId,null);
});
test('unknown older staff layout is returned unchanged instead of partially patched',()=>{
 const old="export const legacy=true;";
 assert.equal(Guard.patchAttendanceDraftGuard(old),old);
});

test('confirmed attendance POST is not reported as an uncertain save when a readback GET fails',async()=>{
 const Preview=require('../src/legacy-preview.cjs');
 let code='',status=0;
 const handled=Preview.preview({method:'GET'},{
  writeHead(n){status=n},end(bytes){code=String(bytes||'')}
 },{pathname:'/original-ui/app.js'},
 {mount:'/web/rd-connect-rebuild-lab',env:{
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:'live'
 }},
 ()=>({'Content-Security-Policy':"default-src 'self'; img-src 'self' data:"}),
 ()=>{throw Error('unexpected static response')});
 assert.equal(handled,true);assert.equal(status,200);
 assert.match(code,/RD_CARE_ATTENDANCE_DATE_DRAFT_GUARD_V1/);
 assert.match(code,/const controls=\$\$\('#room,#day,#periodDay,#slot,#markAll,#teachingNote,\[data-student\]'\)/);
 const from=code.indexOf('async function saveAttendance(){');
 const end=code.indexOf('\nasync function loadLate(){',from);
 assert.ok(from>0&&end>from);
 const src=code.slice(from,end);
 let postCount=0,refreshes=0,postFails=false,refreshFails=true;
 const feedback=[],controls=[{disabled:false,isConnected:true},{disabled:false,isConnected:true}];
 const button={disabled:false,isConnected:true,textContent:'ยืนยันและบันทึกทั้งห้อง'};
 const state={kind:'daily',tab:'attendance',roomId:4,date:'2026-11-10',slotId:null,
  students:[{id:17},{id:18}],statuses:{17:'present',18:'absent'},
  teachingNote:'',attendanceSaving:false,attendanceBaseline:null,pushFeedback:null,
  attendanceServerStatuses:{17:'present',18:'leave'}};
 const ctx={
  state,
  $:sel=>sel==='#saveAttendance'?button:null,
  $$:()=>controls,
  api:async(route,opts)=>{
   assert.ok(route.startsWith('/api/attendance'));
   if(!opts)throw Error('readback unavailable');
   assert.equal(route,'/api/attendance');
   assert.equal(opts.method,'POST');postCount++;
   assert.deepEqual(opts.body.entries.map(entry=>entry.expected_status),['present','leave']);
   if(postFails)throw Error('write request timed out');
   return {saved:2};
  },
  loadAttendance:async()=>{refreshes++;if(refreshFails)throw Error('follow-up read failed')},
  toast:(message,bad)=>feedback.push({message,bad}),
  takeAttendanceSnapshot:()=>({committed:true}),
  updateAttendanceDraftNotice:()=>{},
  confirm:()=>true
 };
 const save=new Function(...Object.keys(ctx),src+'\nreturn saveAttendance;')(...Object.values(ctx));
 await save();
 assert.equal(postCount,1);
 assert.equal(refreshes,1);
 assert.equal(state.attendanceBaseline.committed,true);
 assert.equal(feedback.at(-1).bad,true);
 assert.match(feedback.at(-1).message,/บันทึกเช็กชื่อสำเร็จแล้ว/);
 assert.match(feedback.at(-1).message,/ไม่ต้องกดบันทึกซ้ำ/);
 assert.doesNotMatch(feedback.at(-1).message,/ยังไม่สามารถยืนยันผลการบันทึกได้/);
 assert.equal(state.attendanceSaving,false);
 assert.ok(controls.every(c=>!c.disabled));
 assert.equal(button.disabled,false);
 // An unconfirmed POST remains uncertain: do not announce a successful save.
 feedback.length=0;postFails=true;refreshFails=false;
 await assert.rejects(()=>save(),/ยังไม่สามารถยืนยันผลการบันทึกได้/);
 assert.equal(postCount,2);
 assert.equal(refreshes,1);
 assert.equal(feedback.some(x=>/บันทึกเช็กชื่อสำเร็จแล้ว/.test(x.message)),false);
 assert.equal(state.attendanceSaving,false);
});

test('attendance browser explains definite 409 as a conflict and never retries the POST automatically',async()=>{
 const begin=served.indexOf('async function saveAttendance(){');
 const end=served.indexOf('\nasync function loadLate(){',begin);
 // Legacy Preview also fixes the archived single-element controls selector.
 const src=served.slice(begin,end).replace(
  "const controls=$('#room,#day,#periodDay,#slot,#markAll,#teachingNote,[data-student]');",
  ()=>"const controls="+String.fromCharCode(36,36)+"('#room,#day,#periodDay,#slot,#markAll,#teachingNote,[data-student]');"
 );
 const button={disabled:false,isConnected:true,textContent:'ยืนยัน'};
 const controls=[{disabled:false,isConnected:true}];
 const state={kind:'daily',date:'2026-11-10',roomId:4,slotId:null,
  students:[{id:17}],statuses:{17:'absent'},attendanceServerStatuses:{17:'present'},
  attendanceSaving:false,attendanceBaseline:null,pushFeedback:null};
 let posts=0;
 const ctx={
  state,$:()=>button,$$:()=>controls,confirm:()=>true,
  api:async()=>{posts++;const err=new Error('ข้อมูลเช็กชื่อถูกแก้ไข');
   err.httpStatus=409;err.errorCode='attendance_changed_reload';throw err;},
  toast:()=>{},takeAttendanceSnapshot:()=>({}),
  loadAttendance:async()=>{throw Error('should not reload draft automatically')},
  updateAttendanceDraftNotice:()=>{}
 };
 const save=new Function(...Object.keys(ctx),src+'\nreturn saveAttendance;')(...Object.values(ctx));
 await assert.rejects(()=>save(),/ระบบไม่ได้เขียนทับ/);
 assert.equal(posts,1);
 assert.equal(state.attendanceSaving,false);
 assert.equal(state.statuses[17],'absent','local unsaved changes retained');
 assert.equal(button.disabled,false);
});

test('uncertain attendance POST performs read-only reconciliation and does not send twice',async()=>{
 const Preview=require('../src/legacy-preview.cjs');
 let code='';
 Preview.preview({method:'GET'},{
  writeHead(){},end(bytes){code=String(bytes||'')}
 },{pathname:'/original-ui/app.js'},
 {mount:'/web/rd-connect-rebuild-lab',env:{
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:'live'
 }},
 ()=>({'Content-Security-Policy':"default-src 'self'"}),
 ()=>{throw Error('unexpected response')});
 const start=code.indexOf('async function saveAttendance(){');
 const end=code.indexOf('\nasync function loadLate(){',start);
 const src=code.slice(start,end);
 const state={kind:'daily',date:'2026-11-10',roomId:4,slotId:null,
  students:[{id:17},{id:18}],statuses:{17:'present',18:'leave'},
  attendanceServerStatuses:{17:null,18:null},attendanceSaving:false,
  attendanceBaseline:null,pushFeedback:null};
 const controls=[{disabled:false,isConnected:true}];
 const button={disabled:false,isConnected:true,textContent:'ยืนยัน'};
 let posts=0,gets=0;
 const feedback=[];
 const ctx={
  state,$:()=>button,$$:()=>controls,confirm:()=>true,
  api:async(route,opts)=>{
   if(opts?.method==='POST'){
    posts++;
    throw Error('network timeout after server commit');
   }
   gets++;
   assert.match(route,/^\/api\/attendance\?kind=daily/);
   return {items:[{student_id:17,status:'present'},{student_id:18,status:'leave'}]};
  },
  toast:(message)=>feedback.push(message),
  loadAttendance:async()=>{throw Error('should not load entire screen')},
  takeAttendanceSnapshot:()=>({verifiedCurrentValues:true}),
  updateAttendanceDraftNotice:()=>{}
 };
 const save=new Function(...Object.keys(ctx),src+'\nreturn saveAttendance;')(...Object.values(ctx));
 await save();
 assert.equal(posts,1,'automatic retry must never cause a second POST');
 assert.equal(gets,1,'only one read-only check');
 assert.equal(state.attendanceBaseline.verifiedCurrentValues,true);
 assert.match(feedback.at(-1),/สถานะในระบบตรงกับรายการที่ส่ง/);
 assert.equal(state.attendanceSaving,false);
 assert.equal(button.disabled,false);
});

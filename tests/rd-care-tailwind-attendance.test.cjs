'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const {preview}=require('../src/legacy-preview.cjs');
const Attendance=require('../src/rd-care-tailwind-attendance.cjs');
const root=path.resolve(__dirname,'..');
const original=fs.readFileSync(path.join(root,'legacy-original-web/app.js'),'utf8');
const compiled=fs.readFileSync(path.join(root,'src/rd-care-tailwind-live.css'),'utf8');

function served(name='app.js',mode='live'){
 const result={status:null,body:'',headers:{}};
 const res={writeHead(code,headers){result.status=code;result.headers=headers},end(body){result.body=String(body||'')}};
 const cfg={mount:'/web/rd-care',env:{
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:mode
 }};
 const uri=new URL('https://school.invalid/original-ui/'+name);
 assert.equal(preview({method:'GET',url:'/web/rd-care/original-ui/'+name},res,uri,cfg,
  ()=>({'Content-Security-Policy':"default-src 'self'"}),
  (_r,code,body)=>{result.status=code;result.body=JSON.stringify(body)}),true);
 assert.equal(result.status,200);
 return result.body;
}
function fragment(js){
 const a=js.indexOf('function renderAttendance(){');
 const b=js.indexOf('\nfunction updateAttendanceControls(){',a);
 assert.ok(a>=0&&b>a);
 return js.slice(a,b);
}
test('LIVE attendance uses already compiled prefixed v4 utilities; RAR and LAB stay untouched',()=>{
 const live=served();
 assert.equal(live.split(Attendance.MARK).length-1,1);
 assert.equal(Attendance.patch('app.js',live),live);
 const body=fragment(live);
 const tokens=[...new Set(body.match(/\btw:[\w:!-]+/g)||[])];
 assert.ok(tokens.length>=9,'attendance must receive nontrivial utility styling');
 for(const name of tokens){
  const selector='.'+name.replace(/([!:])/g,'\\$1');
  assert.ok(compiled.includes(selector),'missing compiled utility '+name);
 }
 assert.match(live,/RD_CARE_ATTENDANCE_PARALLEL_READ_V1/);
 assert.match(live,/RD_CARE_DUPLICATE_ROLL_NOTICE_V1/);
 assert.match(live,/RD_CARE_STAFF_NAV_SCROLL_TOP_V1/);
 assert.match(live,/RD_CARE_DASHBOARD_V1/);
 assert.doesNotMatch(original,/RD_CARE_TAILWIND_ATTENDANCE_V1/);
 assert.doesNotMatch(served('app.js','lab'),/RD_CARE_TAILWIND_ATTENDANCE_V1/);
 assert.doesNotMatch(served('portal-ui.js'),/RD_CARE_TAILWIND_ATTENDANCE_V1/);
 assert.equal(Attendance.patch('portal-ui.js',original),original);
 assert.equal(Attendance.patch('app.js',original),original,
  'adapter must leave uninstrumented/older builds intact');
});
test('rendered daily register retains student IDs, current statuses and draft-save controls',()=>{
 const live=served(),render=fragment(live);
 const state={kind:'daily',user:{id:1,role:'admin'},rooms:[{id:10,label:'ม.1/1'}],
  roomId:10,date:'2026-11-17',slotId:null,slots:[],
  students:[{id:4,roll_no:2,full_name:'นักเรียน ก',student_no:'19460'}],
  statuses:{4:'late'},savedCount:1,rosterInfo:{source:'current'},teachingNote:'',
  teachingNoteUpdatedAt:null,pushFeedback:null};
 let markup='';
 const element={addEventListener(){},textContent:''};
 const env={
  state,mount:html=>{markup=html},dateToday:()=>state.date,esc:String,
  canTeach:()=>true,dailyReferenceStatus:()=> 'present',
  names:{present:'มา',absent:'ขาด',late:'สาย',leave:'ลา'},
  periodNames:{present:'มา',absent:'ขาด',late:'สาย',leave:'ลา',truancy:'หนีเรียน'},
  statusSummary:()=> 'มา 0 • สาย 1',renderDailyOverview:()=>'',emptyRosterHint:()=> '',
  bindFilters:()=>{},$ :()=>element,$$:()=>[],safeRun:()=>{},
  loadAttendance:()=>{},confirmAttendanceExit:()=>true,
  updateAttendanceControls:()=>{},updateAttendanceDraftNotice:()=>{},
  saveAttendance:()=>{}
 };
 const load=new Function(...Object.keys(env),render+'\nreturn renderAttendance;');
 load(...Object.values(env))();
 assert.match(markup,/tw:!rounded-2xl/);
 assert.match(markup,/tw:font-sarabun/);
 assert.match(markup,/data-id="4"/);
 assert.match(markup,/data-student="4" data-status="late" class="pill late" aria-pressed="true"/);
 assert.match(markup,/id="room"/);
 assert.match(markup,/id="day"/);
 assert.match(markup,/id="saveAttendance"/);
 assert.match(markup,/id="attendanceDraftNotice"/);
 assert.match(markup,/รหัส 19460/);
 assert.match(markup,/รายชื่อนักเรียน \(1 คน\)/);
 assert.ok(!markup.includes('data-status="truancy"'),'daily status still excludes period truancy');
});
test('rendered period register retains truancy choice, daily reference and teaching notes',()=>{
 const live=served(),render=fragment(live);
 const state={kind:'period',user:{id:1,role:'admin'},rooms:[{id:10,label:'ม.1/1'}],
  roomId:10,date:'2026-11-17',slotId:5,
  slots:[{id:5,period:2,end_period:2,classroom_label:'ม.1/1',subject_code:'ค101',subject:'คณิต'}],
  students:[{id:4,roll_no:2,full_name:'นักเรียน ก',student_no:'19460'}],
  statuses:{4:'truancy'},savedCount:1,rosterInfo:{source:'current'},teachingNote:'ทบทวน',
  teachingNoteUpdatedAt:null,pushFeedback:null};
 let markup='';
 const element={addEventListener(){},textContent:''};
 const env={
  state,mount:html=>{markup=html},dateToday:()=>state.date,esc:String,
  canTeach:()=>true,dailyReferenceStatus:()=> 'present',
  names:{present:'มา',absent:'ขาด',late:'สาย',leave:'ลา'},
  periodNames:{present:'มา',absent:'ขาด',late:'สาย',leave:'ลา',truancy:'หนีเรียน'},
  statusSummary:()=> 'หนีเรียน 1',renderDailyOverview:()=>'<p>ภาพรวมรายวัน</p>',
  emptyRosterHint:()=>'',bindFilters:()=>{},$ :()=>element,$$:()=>[],safeRun:()=>{},
  loadAttendance:()=>{},confirmAttendanceExit:()=>true,
  updateAttendanceControls:()=>{},updateAttendanceDraftNotice:()=>{},
  saveAttendance:()=>{}
 };
 const load=new Function(...Object.keys(env),render+'\nreturn renderAttendance;');
 load(...Object.values(env))();
 assert.match(markup,/data-student="4" data-status="truancy" class="pill truancy" aria-pressed="true"/);
 assert.match(markup,/daily-student-badge/);
 assert.match(markup,/id="periodDay"/);
 assert.match(markup,/id="slot"/);
 assert.match(markup,/id="teachingNote"/);
 assert.match(markup,/ทบทวน/);
 assert.match(markup,/หนีเรียน/);
 assert.match(markup,/tw:!rounded-2xl/);
});
test('Tailwind migration never changes attendance event handlers, POST or state-selection algorithm',()=>{
 const live=served();
 const after=live.slice(live.indexOf('\nfunction updateAttendanceControls(){'));
 assert.match(after,/el\.className='pill '\+\(chosen\?el\.dataset\.status:''\)/);
 assert.match(live,/state\.statuses\[Number\(btn\.dataset\.student\)\]=btn\.dataset\.status/);
 assert.match(live,/api\('\/api\/attendance',\{method:'POST',body\}\)/);
 assert.match(live,/takeAttendanceSnapshot\(state\)/);
 assert.match(live,/confirmAttendanceExit\(\)/);
 assert.match(live,/rdRepeatedRolls/);
 const oldUI=fragment(original);
 assert.match(oldUI,/class="pill /);
 assert.match(fragment(live),/class="pill /);
 assert.doesNotMatch(fragment(live),/class="pill [^"]*tw:/);
 const check=cp.spawnSync(process.execPath,['--input-type=module','--check'],
  {input:live,encoding:'utf8'});
 assert.equal(check.status,0,check.stderr);
});

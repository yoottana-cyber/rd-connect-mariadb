'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
const {preview}=require('../src/legacy-preview.cjs');
const base='/web/rd-connect-rebuild-lab/';
const old=base+'original-ui/api/';
function setup(role='teacher',labOptions={}){
 const calls=[],csrf='c'.repeat(64);
 const raw=async(url,options={})=>{
  calls.push({url:String(url),method:options.method||'GET',headers:new Headers(options.headers||{}),body:options.body,credentials:options.credentials});
  const route=String(url).slice((base+'api/').length);
  let result={ok:true};
  if(route==='auth/login')result={ok:true,account:{id:3,username:'lab_teacher',display_name:'LAB TEST',role},csrf};
  else if(route==='me')result={ok:true,account:{id:3,username:'lab_teacher',display_name:'LAB TEST',role},csrf};
  else if(route==='admin/rd-care/readiness'){
   if(role!=='admin')return new Response(JSON.stringify({ok:false,error:'admin_only'}),{
    status:403,headers:{'Content-Type':'application/json'}});
   result={ok:true,report:'RD_CARE_READ_ONLY_ADMIN_READINESS_V1',
    readiness:'WARNINGS_PRESENT',check_summary:{PASS:12,WARN:1,FAIL:0,UNKNOWN:0},
    production_accepted:false,checks:[{id:'ACTIVE_ADMIN',status:'PASS',detail:{count:1}}]};
  }
  else if(route==='admin/rd-care/advisor-gaps'){
   if(role!=='admin')return new Response(JSON.stringify({ok:false,error:'admin_only'}),{
    status:403,headers:{'Content-Type':'application/json'}});
   result={ok:true,report:'RD_CARE_ADVISOR_GAPS_READ_ONLY_V1',read_only:true,
    items:[{id:'41',label:'ม.1/1',grade:1,room:1}],more:false};
  }
  else if(route==='admin/rd-care/menu-api-audit'){
   if(role!=='admin')return new Response(JSON.stringify({ok:false,error:'admin_only'}),{
    status:403,headers:{'Content-Type':'application/json'}});
   result={ok:true,report:'RD_CARE_MENU_API_STATIC_AUDIT_V1',read_only:true,
    total_routes:70,summary:{UNMAPPED_501:2,FORWARDED_BACKEND_UNVERIFIED:47},routes:[]};
  }
  else if(route==='dashboard')result={students:3,day:'2026-11-04',attendance:{present:2,absent:1}};
  else if(route.startsWith('legacy-preview/history/dashboard?date='))result={
   rooms:1,students:3,daily:3,period:2,absent_period:1,alerts:1,late:1,
   day:route.split('date=')[1],daily_statuses:{present:2,absent:1,late:0,leave:0},
   daily_trend:[],verified_source:'mariadb_committed_records',lab_partial_metrics:false
  };
  else if(route==='classrooms')result={items:[{id:1,label:'ม.1/1'}]};
  else if(route==='timetable')result={items:[{id:55,teacher_id:3,classroom_id:1,day_of_week:3,period_start:2,period_end:3,subject_code:'T101',subject:'Computer',classroom_label:'ม.1/1'}]};
  else if(route==='legacy-preview/classrooms/catalog'){
   if(role==='admin')return new Response(JSON.stringify({ok:false,error:'teacher_account_required'}),{status:403,headers:{'Content-Type':'application/json'}});
   result={items:[{id:1,label:'ม.1/1'},{id:2,label:'ม.1/2'}]};
  }
  else if(route.startsWith('legacy-preview/my-timetable')){
   const status=labOptions.timetableEnabled?200:403;
   return new Response(JSON.stringify(labOptions.timetableEnabled?{ok:true,id:76}: {ok:false,error:'lab_timetable_write_disabled'}),{status,headers:{'Content-Type':'application/json'}});
  }
  else if(route.startsWith('legacy-preview/period-week-status'))result={items:[{timetable_id:55,school_date:'2026-11-04',recorded:2,absent:1}]};
  else if(route==='legacy-preview/period-clock')result={first_period_start_time:'08:30',period_duration_minutes:50,lunch_after_period:0,lunch_break_minutes:0,between_period_break_minutes:0,lab_clock_defaults_used:false};
  else if(route.startsWith('legacy-preview/history/period?classroom_id=1&date='))result={
   items:[{student_id:11,status:'present'},{student_id:12,status:'absent'}],
   daily_items:[{student_id:11,status:'late'},{student_id:12,status:'absent'}],
   teaching_note:labOptions.savedNote||'',teaching_note_updated_at:labOptions.savedNote?'2026-11-04T02:00:00.000Z':null,
   teaching_note_available:labOptions.notesInstalled!==false};
  else if(route==='legacy-preview/attendance/period'){
   let payload={};
   try{payload=JSON.parse(options.body||'{}')}catch{}
   const missingNote=labOptions.notesInstalled===false&&Boolean(payload.teaching_note?.trim());
   const status=!labOptions.periodWriteEnabled?403:missingNote?409:200;
   const value=!labOptions.periodWriteEnabled?{ok:false,error:'lab_period_write_disabled'}:
    missingNote?{ok:false,error:'teaching_note_schema_not_installed'}:
    {ok:true,saved:2,lab_only:true,teaching_note_saved:!!payload.teaching_note,push:{ready:false,reason:'lab_push_disabled',events:0}};
   return new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
  }
  else if(route.startsWith('legacy-preview/advisor-rooms'))result={items:[{id:1,label:'ม.1/1',students:3,checked:2}]};
  else if(route.startsWith('legacy-preview/history/roster?classroom_id=1&date='))result={items:[{id:11,full_name:'LAB A',student_no:'1',roll_no:1,classroom_id:1},{id:12,full_name:'LAB B',student_no:'2',roll_no:2,classroom_id:1}],roster_info:{source:'student_enrollments'}};
  else if(route.startsWith('legacy-preview/history/daily?classroom_id=1&date='))result={items:[{student_id:11,status:'present'},{student_id:12,status:null}]};
  else if(route==='legacy-preview/attendance/daily'){
   const status=labOptions.writeEnabled?200:403;
   return new Response(JSON.stringify(labOptions.writeEnabled?{ok:true,saved:2,lab_only:true}:{ok:false,error:'lab_daily_write_disabled'}),{status,headers:{'Content-Type':'application/json'}});
  }
  return new Response(JSON.stringify(result),{status:200,headers:{'Content-Type':'application/json'}});
 };
 const win={fetch:raw,confirm:()=>labOptions.confirm!==false},doc={currentScript:{src:'https://ratsada.ac.th'+base+(labOptions.mainMount?'':'original-ui/')+'compat-preview.js'}};
 const ctx={window:win,document:doc,location:{href:'https://ratsada.ac.th'+base+'original-ui/',origin:'https://ratsada.ac.th'},URL,Headers,Response,console};
 vm.runInNewContext(source,ctx,{filename:'legacy-compat-preview.js'});
 return {fetch:win.fetch,calls,csrf};
}
test('LAB compatibility login returns NON-SECRET placeholder but uses only HttpOnly session cookie',async()=>{
 const {fetch,calls}=setup();
 const response=await fetch(old+'auth/login',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer secret-from-old-site'},body:JSON.stringify({username:'lab_teacher',password:'test1234',remember:true})});
 const data=await response.json();
 assert.equal(response.status,200);assert.equal(data.user.role,'teacher');
 assert.equal(data.token,'0'.repeat(64));assert.equal(data.expires_in,2592000);
 assert.equal(calls.length,1);assert.equal(calls[0].url,base+'api/auth/login');
 assert.equal(calls[0].credentials,'same-origin');
 assert.equal(calls[0].headers.has('authorization'),false);
 assert.equal(calls[0].body,JSON.stringify({username:'lab_teacher',password:'test1234',remember:true}));
});
test('legacy /auth/me obtains session from cookie and adapts user role',async()=>{
 const {fetch,calls}=setup('affairs');
 const response=await fetch(old+'auth/me',{headers:{Authorization:'Bearer real-old-token'}});
 const d=await response.json();
 assert.equal(d.user.role,'staff');assert.equal(d.user.student_affairs,1);
 assert.equal(calls[0].url,base+'api/me');assert.equal(calls[0].headers.has('authorization'),false);
});
test('logout sends CSRF when cookie session is active',async()=>{
 const {fetch,calls,csrf}=setup();
 const response=await fetch(old+'auth/logout',{method:'POST',headers:{Authorization:'Bearer legacy-token'}});
 assert.equal(response.status,200);
 assert.deepEqual(calls.map(c=>c.url),[base+'api/me',base+'api/auth/logout']);
 assert.equal(calls[1].headers.get('X-RD-CSRF'),csrf);
 assert.equal(calls[1].headers.has('authorization'),false);
});
test('unsupported writes and unmapped requests NEVER reach MariaDB',async()=>{
 const {fetch,calls}=setup();
 for(const [route,method] of [['attendance/daily','POST'],['behavior/incident','POST'],['my-timetable/report/unsupported','GET']]){
  const r=await fetch(old+route,{method,body:method==='POST'?'{}':undefined});
  assert.equal(r.status,501);
 }
 assert.equal(calls.length,0);
});
test('student must not gain staff preview access even with successful session creation',async()=>{
 const {fetch,calls}=setup('student');
 const r=await fetch(old+'auth/login',{method:'POST',body:'{"username":"student","password":"1234"}'});
 assert.equal(r.status,403);
 assert.equal(calls.length,2);assert.equal(calls[1].url,base+'api/auth/logout');
});
test('Dashboard selects real dated MariaDB metrics instead of synthetic zero placeholders',async()=>{
 const {fetch,calls}=setup();
 const yes=await fetch(old+'dashboard?date=2026-11-04'),data=await yes.json();
 assert.equal(yes.status,200);assert.equal(data.students,3);
 assert.equal(data.rooms,1);assert.equal(data.daily,3);
 assert.equal(data.period,2);assert.equal(data.absent_period,1);
 assert.equal(data.alerts,1);assert.equal(data.late,1);
 assert.equal(data.daily_statuses.present,2);
 assert.equal(data.verified_source,'mariadb_committed_records');
 assert.equal(data.lab_partial_metrics,false);
 const history=await fetch(old+'dashboard?date=2026-11-03');
 assert.equal(history.status,200);
 assert.equal((await history.json()).day,'2026-11-03');
 assert.deepEqual(calls.map(x=>x.url),[
  base+'api/legacy-preview/history/dashboard?date=2026-11-04',
  base+'api/legacy-preview/history/dashboard?date=2026-11-03'
 ]);
});
test('preview login shim is opt-in, source file stays unchanged',()=>{
 const response=(name,auth,dailySave=false)=>{
  const d={};const res={writeHead(status,headers){d.status=status;d.headers=headers},end(bytes){d.bytes=bytes}};
  const cfg={mount:'/web/rd-connect-rebuild-lab',env:{RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:auth?'1':'0',RD_LEGACY_DAILY_WRITE_LAB:dailySave?'1':'0'}};
  preview({method:'GET'},res,{pathname:'/original-ui/'+name},cfg,()=>({'Content-Security-Policy':"default-src 'self'; img-src 'self' data:"}),()=>{throw Error('unexpected JSON response')});
  return d.bytes.toString('utf8');
 };
 const plain=response('index.html',false);
 assert.equal(plain.includes('compat-preview.js'),false);
 const html=response('index.html',true);
 assert.ok(html.includes('./compat-preview.js'));
 assert.ok(html.includes('LAB • UI ต้นฉบับ'));
 const writable=response('index.html',true,true);
 assert.ok(writable.includes('LAB • เช็กชื่อรายวันบันทึกลงฐานทดสอบได้'));
 const auth=response('auth-session.js',true);
 assert.ok(auth.includes("'rd_preview_'"));
 assert.equal(auth.includes('sessionStorage.getItem(name)'),false);
 assert.ok(response('pwa-role.js',true).includes('rd_preview_last_app_role'));
 assert.ok(response('pwa-updates.js',true).includes('Disable service-worker installation'));
 assert.ok(response('push-intro.js',true).includes('No push prompts in LAB preview'));
 const originalJs=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/app.js'),'utf8');
 const patched=response('app.js',true);
 assert.ok(patched.includes('LAB • รายคาบดูข้อมูลอย่างเดียว'));
 assert.equal(originalJs.includes('LAB • รายคาบดูข้อมูลอย่างเดียว'),false);
 assert.ok(patched.includes("else $('#saveAttendance')?.addEventListener('click',()=>safeRun(saveAttendance))"));

 assert.equal(fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/index.html'),'utf8').includes('compat-preview.js'),false);
});

test('LAB advisor rooms: query is read only, server still checks cookie and user scope',async()=>{
 const {fetch,calls}=setup();
 const r=await fetch(old+'dashboard/advisor-rooms?date=2026-11-04');
 assert.equal(r.status,200);
 const v=await r.json();
 assert.equal(v.items[0].checked,2);
 assert.equal(calls.length,1);
 assert.equal(calls[0].url,base+'api/legacy-preview/advisor-rooms?date=2026-11-04');
 assert.equal(calls[0].credentials,'same-origin');
});
test('classroom flags use authenticated assigned advisor list, not all teaching rooms',async()=>{
 const {fetch,calls}=setup('teacher');
 await fetch(old+'auth/me');
 const r=await fetch(old+'classrooms'),v=await r.json();
 assert.equal(r.status,200);
 assert.equal(v.items[0].advisor_user_id,3);
 assert.equal(v.items[0].advisor2_user_id,null);
 assert.deepEqual(calls.map(c=>c.url),[base+'api/me',base+'api/classrooms',base+'api/legacy-preview/advisor-rooms']);
});


test('race: rooms requested before /auth/me still return real adviser flags, not an unannotated catalog',async()=>{
 const {fetch,calls}=setup('teacher');
 const response=await fetch(old+'classrooms'); // cold page, no /auth/me beforehand
 assert.equal(response.status,200);
 const data=await response.json();
 assert.equal(data.items[0].advisor_user_id,3);
 assert.equal(data.items[0].advisor2_user_id,null);
 assert.deepEqual(calls.map(c=>c.url),[
  base+'api/me',base+'api/classrooms',base+'api/legacy-preview/advisor-rooms'
 ]);
 assert.ok(calls.every(x=>x.credentials==='same-origin'));
});
test('race: parallel staff session restoration and classrooms resolve to the assigned adviser',async()=>{
 const {fetch,calls}=setup('teacher');
 const [user,rooms]=await Promise.all([
  fetch(old+'auth/me').then(r=>r.json()),
  fetch(old+'classrooms').then(r=>r.json())
 ]);
 assert.equal(user.user.id,3);
 assert.equal(rooms.items[0].advisor_user_id,3);
 assert.equal(rooms.items[0].id,1);
 assert.ok(calls.some(c=>c.url===base+'api/legacy-preview/advisor-rooms'));
});
test('affairs adviser gets their own assigned-room flags, even on a cold page',async()=>{
 const {fetch}=setup('affairs');
 const r=await fetch(old+'classrooms');
 assert.equal(r.status,200);
 const d=await r.json();
 assert.equal(d.items[0].advisor_user_id,3);
});
test('restoring classrooms never trusts client-side token or forwards bearer headers',async()=>{
 const {fetch,calls}=setup('teacher');
 const r=await fetch(old+'classrooms',{headers:{Authorization:'Bearer old-unsafe-token'}});
 assert.equal(r.status,200);
 assert.ok(calls.every(c=>!c.headers.has('Authorization')));
});

test('daily attendance and roster are read-only, preserve only recorded statuses',async()=>{
 const {fetch,calls}=setup('teacher');
 const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const students=await fetch(old+'students?classroom_id=1&date='+date);
 assert.equal(students.status,200);
 assert.equal((await students.json()).items.length,2);
 const register=await fetch(old+'attendance?kind=daily&classroom_id=1&date='+date);
 assert.equal(register.status,200);
 assert.deepEqual(await register.json(),{items:[{student_id:11,status:'present'}]});
 assert.equal(calls.length,2);
 assert.equal(calls[0].url,base+'api/legacy-preview/history/roster?classroom_id=1&date='+date);
 assert.equal(calls[1].url,base+'api/legacy-preview/history/daily?classroom_id=1&date='+date);
 assert.ok(calls.every(c=>c.method==='GET'));
});
test('historical rosters are read-only and old-date writes remain denied',async()=>{
 const {fetch,calls}=setup('teacher');
 const oldRoster=await fetch(old+'students?classroom_id=1&date=2020-01-01');
 assert.equal(oldRoster.status,200);
 assert.equal((await oldRoster.json()).roster_info.source,'student_enrollments');
 const oldAttendance=await fetch(old+'attendance?kind=daily&classroom_id=1&date=2020-01-01');
 assert.equal(oldAttendance.status,200);
 const blocked=await fetch(old+'attendance',{method:'POST',body:'{}'});
 assert.equal(blocked.status,400);
 const msg=await blocked.json();
 assert.equal(msg.error_code,'invalid_lab_daily_attendance');
 const q=await fetch(old+'students?classroom_id=1%20OR%201%3D1');
 assert.equal(q.status,400);
 assert.equal(calls.length,2);
 assert.ok(calls.every(x=>x.method==='GET'));
});

test('opt-in daily save uses existing HttpOnly cookie, CSRF and precise LAB endpoint',async()=>{
 const {fetch,calls,csrf}=setup('teacher',{writeEnabled:true});
 const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 await fetch(old+'auth/me');
 const input={kind:'daily',date,classroom_id:1,timetable_id:null,entries:[
  {student_id:11,status:'present'},{student_id:12,status:'late'}]};
 const r=await fetch(old+'attendance',{method:'POST',headers:{Authorization:'Bearer should-not-cross'},body:JSON.stringify(input)});
 assert.equal(r.status,200);
 const body=await r.json();assert.equal(body.saved,2);
 assert.deepEqual(calls.map(c=>c.url),[base+'api/me',base+'api/legacy-preview/attendance/daily']);
 assert.equal(calls[1].method,'POST');
 assert.equal(calls[1].credentials,'same-origin');
 assert.equal(calls[1].headers.get('X-RD-CSRF'),csrf);
 assert.equal(calls[1].headers.has('authorization'),false);
 assert.deepEqual(JSON.parse(calls[1].body),input);
});
test('write remains off by default on server and returns Thai instruction to operator',async()=>{
 const {fetch,calls}=setup('teacher');
 const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const r=await fetch(old+'attendance',{method:'POST',body:JSON.stringify({
  kind:'daily',date,classroom_id:1,timetable_id:null,entries:[{student_id:11,status:'absent'}]})});
 assert.equal(r.status,403);
 const body=await r.json();
 assert.equal(body.error_code,'lab_daily_write_disabled');
 assert.match(body.error,/RD_LEGACY_DAILY_WRITE_LAB=1/);
 assert.equal(calls.length,2);
});
test('cancelling confirmation, wrong date or period save never reaches MariaDB write route',async()=>{
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const {fetch,calls}=setup('teacher',{writeEnabled:true,confirm:false});
 const basePayload={kind:'daily',date:today,classroom_id:1,timetable_id:null,
  entries:[{student_id:11,status:'present'}]};
 await fetch(old+'auth/me');
 const cancelled=await fetch(old+'attendance',{method:'POST',body:JSON.stringify(basePayload)});
 assert.equal(cancelled.status,409);
 const yesterday=await fetch(old+'attendance',{method:'POST',body:JSON.stringify({...basePayload,date:'2020-01-01'})});
 assert.equal(yesterday.status,400);
 const period=await fetch(old+'attendance',{method:'POST',body:JSON.stringify({...basePayload,kind:'period'})});
 assert.equal(period.status,400);
 assert.equal(calls.length,1,'No request to write endpoint after user declined or invalid input');
});

test('legacy period calendar uses only owned timetable and authenticated status API',async()=>{
 const {fetch,calls}=setup();
 const lessons=await fetch(old+'my-timetable'),x=(await lessons.json()).items[0];
 assert.equal(lessons.status,200);assert.equal(x.period,2);assert.equal(x.end_period,3);
 assert.equal(x.approval_status,'approved');assert.equal(x.active,1);
 const week=await fetch(old+'my-timetable/week-status?start=2026-11-02');
 assert.equal(week.status,200);
 const status=(await week.json()).items[0];
 assert.equal(status.timetable_id,55);assert.equal(status.recorded,2);assert.equal(status.absent,1);
 const clock=await fetch(old+'school/period-clock');
 assert.equal(clock.status,200);assert.equal((await clock.json()).period_duration_minutes,50);
 assert.deepEqual(calls.map(x=>x.url),[
  base+'api/timetable',base+'api/legacy-preview/period-week-status?start=2026-11-02',base+'api/legacy-preview/period-clock'
 ]);
 assert.ok(calls.every(x=>x.method==='GET'&&x.credentials==='same-origin'));
});
test('period register today reads recorded statuses; write is disabled by default at the server',async()=>{
 const {fetch,calls}=setup();
 const day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const timetable=await fetch(old+'timetable?date='+day+'&scope=mine');
 assert.equal(timetable.status,200);
 const a=await fetch(old+'attendance?kind=period&classroom_id=1&date='+day+'&timetable_id=55');
 assert.equal(a.status,200);
 const v=await a.json();
 assert.deepEqual(v.items,[{student_id:11,status:'present'},{student_id:12,status:'absent'}]);
 assert.deepEqual(v.daily_items,[{student_id:11,status:'late'},{student_id:12,status:'absent'}]);
 const saved=await fetch(old+'attendance',{method:'POST',body:JSON.stringify({
  kind:'period',date:day,classroom_id:1,timetable_id:55,
  entries:[{student_id:11,status:'truancy'}]})});
 assert.equal(saved.status,403);
 assert.equal((await saved.json()).error_code,'lab_period_write_disabled');
 assert.equal(calls.filter(x=>x.method==='POST').length,1);
 assert.equal(calls[1].url,base+'api/legacy-preview/history/period?classroom_id=1&date='+day+'&timetable_id=55');
 assert.equal(calls.at(-1).url,base+'api/legacy-preview/attendance/period');
});

test('LAB logout revokes server cookie without waiting for absent service worker',async()=>{
 const output={};const res={
  writeHead(status,headers){output.status=status;output.headers=headers},
  end(bytes){output.bytes=bytes}
 };
 preview({method:'GET'},res,{pathname:'/original-ui/app.js'},
  {mount:'/web/rd-connect-rebuild-lab',env:{RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1'}},
  ()=>({'Content-Security-Policy':"default-src 'self'; img-src 'self' data:"}),()=>{throw Error('unexpected response')});
 assert.equal(output.status,200);
 const app=output.bytes.toString('utf8');
 assert.equal(app.includes("try{await pwaTools.disable({silent:true})}catch{}"),false);
 const start=app.indexOf('async function logout(){');
 const end=app.indexOf('\nfunction roomOptions(',start);
 assert.ok(start>0&&end>start,'exact original logout function was patched for LAB');
 const fnText=app.slice(start,end);
 const calls=[],button={disabled:false,textContent:'ออกจากระบบ',isConnected:true};
 const state={token:'lab-marker',user:{id:7}};
 let login=0,cleared=0,canExit=true,networkFailure=null;
 const ctx={
  confirmAttendanceExit:()=>canExit,
  $:()=>button,
  api:async(path,opts)=>{calls.push({path,opts});if(networkFailure)throw networkFailure;return {ok:true}},
  unifiedImport:{clear(){}},advisorImporter:{clear(){}},referenceCache:{clear(){}},
  state,clearAuthSession:()=>{cleared++},renderLogin:()=>{login++},
  toast:(msg,bad)=>calls.push({toast:msg,bad}),
 };
 const logout=vm.runInNewContext('('+fnText+')',ctx,{filename:'lab-logout.js'});
 canExit=false;
 await logout();
 assert.equal(calls.length,0,'do not discard unsubmitted attendance without confirmation');
 canExit=true;networkFailure=Object.assign(new Error('Temporary network error'),{httpStatus:503});
 await logout();
 assert.equal(state.token,'lab-marker','failure must not claim server logout succeeded');
 assert.equal(login,0);
 assert.equal(cleared,0);
 assert.equal(button.disabled,false);
 assert.equal(calls.filter(c=>c.path==='/api/auth/logout').length,1);
 networkFailure=null;
 await logout();
 assert.equal(state.token,'');
 assert.equal(state.user,null);
 assert.equal(cleared,1);
 assert.equal(login,1);
 assert.equal(calls.filter(c=>c.path==='/api/auth/logout').length,2);
 assert.equal(button.disabled,false);
});
test('original UI logout is unchanged on disk and patched only for opt-in LAB',()=>{
 const original=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/app.js'),'utf8');
 assert.ok(original.includes("try{await pwaTools.disable({silent:true})}catch{}"));
 const read=enabled=>{
  const out={};
  preview({method:'GET'},{
   writeHead(code){out.code=code},end(bytes){out.js=String(bytes)}
  },{pathname:'/original-ui/app.js'},
  {mount:'/web/rd-connect-rebuild-lab',env:{RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:enabled?'1':'0'}},
  ()=>({'Content-Security-Policy':"default-src 'self'; img-src 'self' data:"}),()=>{throw Error('unexpected response')});
  return out.js;
 };
 assert.equal(read(false).includes("try{await pwaTools.disable({silent:true})}catch{}"),true);
 assert.equal(read(true).includes("try{await pwaTools.disable({silent:true})}catch{}"),false);
});

test('teacher timetable editor gets every LAB classroom, maps create, update and archive with authenticated CSRF',async()=>{
 const {fetch,calls,csrf}=setup('teacher',{timetableEnabled:true});
 const catalog=await fetch(old+'classrooms/catalog');
 assert.equal(catalog.status,200);
 assert.equal((await catalog.json()).items.length,2);
 const input={classroom_id:2,day_of_week:4,period:3,end_period:4,
  subject_code:'ว23181',subject:'วิทยาการคำนวณ'};
 const added=await fetch(old+'my-timetable',{method:'POST',headers:{Authorization:'Bearer old-token'},body:JSON.stringify(input)});
 assert.equal(added.status,200);assert.equal((await added.json()).id,76);
 const revised=await fetch(old+'my-timetable/76/update',{method:'POST',body:JSON.stringify({...input,subject:'วิทยาการคำนวณ 2'})});
 assert.equal(revised.status,200);
 const deleted=await fetch(old+'my-timetable/76/archive',{method:'POST',body:'{}'});
 assert.equal(deleted.status,200);
 assert.deepEqual(calls.map(c=>c.url),[
  base+'api/legacy-preview/classrooms/catalog',base+'api/me',
  base+'api/legacy-preview/my-timetable',
  base+'api/legacy-preview/my-timetable/76/update',
  base+'api/legacy-preview/my-timetable/76/archive'
 ]);
 const writes=calls.filter(c=>c.method==='POST');
 assert.equal(writes.length,3);
 for(const c of writes){
  assert.equal(c.credentials,'same-origin');
  assert.equal(c.headers.get('X-RD-CSRF'),csrf);
  assert.equal(c.headers.has('authorization'),false);
  assert.equal(JSON.parse(c.body).teacher_id,undefined,'owner must come from secure server session');
 }
 assert.deepEqual(JSON.parse(writes[0].body),{
  classroom_id:2,day_of_week:4,period_start:3,period_end:4,
  subject_code:'ว23181',subject:'วิทยาการคำนวณ'
 });
 assert.deepEqual(JSON.parse(writes[2].body),{});
});
test('timetable editor is OFF by default and reports a Thai enable instruction',async()=>{
 const {fetch,calls}=setup('teacher');
 const r=await fetch(old+'my-timetable',{method:'POST',body:JSON.stringify({
  classroom_id:1,day_of_week:2,period:1,end_period:2,subject_code:'V101',subject:'Computing'
 })});
 assert.equal(r.status,403);
 const e=await r.json();
 assert.equal(e.error_code,'lab_timetable_write_disabled');
 assert.match(e.error,/RD_LEGACY_TIMETABLE_WRITE_LAB=1/);
 assert.equal(calls[1].url,base+'api/legacy-preview/my-timetable');
});
test('admin cannot claim to be a timetable teacher through the old form',async()=>{
 const {fetch,calls}=setup('admin',{timetableEnabled:true});
 const r=await fetch(old+'my-timetable',{method:'POST',body:JSON.stringify({
  classroom_id:1,day_of_week:2,period:1,end_period:2,subject_code:'V101',subject:'Computing'
 })});
 assert.equal(r.status,403);
 assert.equal((await r.json()).error_code,'teacher_account_required');
 assert.deepEqual(calls.map(c=>c.url),[base+'api/me']);
});
test('timetable editor rejects malformed IDs and periods before any MariaDB write request',async()=>{
 const {fetch,calls}=setup('teacher',{timetableEnabled:true});
 await fetch(old+'auth/me');
 const bad=await fetch(old+'my-timetable',{method:'POST',body:JSON.stringify({
  classroom_id:1,day_of_week:2,period:1.2,end_period:2,subject_code:'V101',subject:'Computing'
 })});
 assert.equal(bad.status,400);
 const action=await fetch(old+'my-timetable/76%2F1/archive',{method:'POST',body:'{}'});
 assert.equal(action.status,501);
 assert.deepEqual(calls.map(c=>c.url),[base+'api/me']);
});

test('admin sees a clear Thai message instead of a misleading timetable catalog',async()=>{
 const {fetch,calls}=setup('admin',{timetableEnabled:true});
 const r=await fetch(old+'classrooms/catalog');
 assert.equal(r.status,403);
 const v=await r.json();
 assert.equal(v.error_code,'teacher_account_required');
 assert.match(v.error,/บัญชีครู/);
 assert.equal(calls.length,1);
 assert.equal(calls[0].url,base+'api/legacy-preview/classrooms/catalog');
});

test('opt-in period save forwards original 4-status full-room register and retains no-Push result',async()=>{
 const {fetch,calls,csrf}=setup('teacher',{periodWriteEnabled:true});
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const payload={kind:'period',date:today,classroom_id:1,timetable_id:55,teaching_note:'',
  entries:[{student_id:11,status:'truancy'},{student_id:12,status:'absent'}]};
 const r=await fetch(old+'attendance',{method:'POST',body:JSON.stringify(payload)});
 assert.equal(r.status,200);
 const result=await r.json();
 assert.equal(result.push.reason,'lab_push_disabled');
 assert.equal(result.saved,2);
 assert.deepEqual(calls.map(x=>x.url),[base+'api/me',base+'api/legacy-preview/attendance/period']);
 assert.equal(calls.at(-1).headers.get('X-RD-CSRF'),csrf);
 assert.equal(calls.at(-1).credentials,'same-origin');
 assert.deepEqual(JSON.parse(calls.at(-1).body),payload);
});
test('period save forwards a teaching note, but blocks invalid date and oversized content before network',async()=>{
 const {fetch,calls}=setup('teacher',{periodWriteEnabled:true});
 const day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const basePayload={kind:'period',date:day,classroom_id:1,timetable_id:55,
  entries:[{student_id:11,status:'present'}]};
 const note=await fetch(old+'attendance',{method:'POST',body:JSON.stringify({...basePayload,teaching_note:'เรื่อง การเขียนโปรแกรม'})});
 assert.equal(note.status,200);
 assert.equal(calls.at(-1).url,base+'api/legacy-preview/attendance/period');
 assert.equal(JSON.parse(calls.at(-1).body).teaching_note,'เรื่อง การเขียนโปรแกรม');
 const wrongDate=await fetch(old+'attendance',{method:'POST',body:JSON.stringify({...basePayload,date:'2020-01-01'})});
 assert.equal(wrongDate.status,400);
 const tooLong=await fetch(old+'attendance',{method:'POST',body:JSON.stringify({...basePayload,teaching_note:'x'.repeat(2001)})});
 assert.equal(tooLong.status,400);
 assert.equal((await tooLong.json()).error_code,'invalid_teaching_note');
 assert.equal(calls.filter(x=>x.method==='POST').length,1);
});

test('original period editor preloads its saved teaching note and timestamp from MariaDB',async()=>{
 const note='สอนเรื่องวิเคราะห์ข้อมูล';
 const {fetch,calls}=setup('teacher',{savedNote:note});
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const response=await fetch(old+'attendance?kind=period&classroom_id=1&date='+today+'&timetable_id=55');
 assert.equal(response.status,200);
 const d=await response.json();
 assert.equal(d.teaching_note,note);
 assert.ok(d.teaching_note_updated_at);
 assert.equal(d.teaching_note_available,true);
 assert.equal(calls.length,1);
 assert.equal(calls[0].method,'GET');
});
test('without additive MariaDB table, note save tells the teacher to install schema and does not claim success',async()=>{
 const {fetch,calls}=setup('teacher',{periodWriteEnabled:true,notesInstalled:false});
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const result=await fetch(old+'attendance',{method:'POST',body:JSON.stringify({
  kind:'period',date:today,classroom_id:1,timetable_id:55,
  teaching_note:'ทดสอบครั้งแรก',entries:[{student_id:11,status:'present'}]
 })});
 assert.equal(result.status,409);
 const d=await result.json();
 assert.equal(d.error_code,'teaching_note_schema_not_installed');
 assert.match(d.error,/002_period_teaching_notes_lab.sql/);
 assert.deepEqual(calls.map(x=>x.method),['GET','POST']);
});


test('student affairs reminder actions bridge through cookie session and CSRF, teachers cannot dispatch',async()=>{
 const {fetch,calls,csrf}=setup('affairs');
 const status=await fetch(old+'affairs/reminder-status');
 const closed=await fetch(old+'affairs/closed-days');
 assert.equal(status.status,200);
 assert.equal(closed.status,200);
 const reminder=await fetch(old+'affairs/remind',{method:'POST',
  headers:{Authorization:'Bearer legacy-token'},
  body:JSON.stringify({classroom_id:2})});
 assert.equal(reminder.status,200);
 assert.deepEqual(calls.map(c=>c.url),[
  base+'api/legacy-preview/affairs/reminder-status',
  base+'api/legacy-preview/affairs/closed-days',
  base+'api/me',
  base+'api/legacy-preview/affairs/remind'
 ]);
 assert.equal(calls[3].method,'POST');
 assert.equal(calls[3].credentials,'same-origin');
 assert.equal(calls[3].headers.get('X-RD-CSRF'),csrf);
 assert.equal(calls[3].headers.has('Authorization'),false);
 const s=await fetch(old+'affairs/settings',{method:'POST',body:JSON.stringify({
  auto_enabled:true,reminder_time:'08:30',weekdays:[1,2,3,4,5]})});
 assert.equal(s.status,200);
 assert.equal(calls.at(-1).url,base+'api/legacy-preview/affairs/settings');
 const t=setup('teacher');
 const denied=await t.fetch(old+'affairs/remind',{method:'POST',body:JSON.stringify({classroom_id:2})});
 assert.equal(denied.status,403);
 assert.deepEqual(t.calls.map(x=>x.url),[base+'api/me']);
 const pupil=setup('student');
 const deniedPortal=await pupil.fetch(old+'affairs/settings',{method:'POST',body:'{}'});
 assert.equal(deniedPortal.status,403);
 assert.deepEqual(pupil.calls.map(x=>x.url),[base+'api/me']);
});

test('original UI accepts historical daily and period writes within 14 days and refuses older dates before network',async()=>{
 const C=require('../src/core.cjs');
 const day=new Date(Date.parse(C.bkkNow().day+'T00:00:00Z')-86400000).toISOString().slice(0,10);
 const ancient=new Date(Date.parse(C.bkkNow().day+'T00:00:00Z')-15*86400000).toISOString().slice(0,10);
 const {fetch,calls}=setup('teacher',{writeEnabled:true,periodWriteEnabled:true});
 const daily={kind:'daily',date:day,classroom_id:1,timetable_id:null,
  entries:[{student_id:11,status:'present'},{student_id:12,status:'absent'}]};
 const d=await fetch(old+'attendance',{method:'POST',body:JSON.stringify(daily)});
 assert.equal(d.status,200);
 assert.ok(calls.some(x=>x.url===base+'api/legacy-preview/attendance/daily'));
 const p=await fetch(old+'attendance',{method:'POST',
  body:JSON.stringify({...daily,kind:'period',timetable_id:55,
   entries:[{student_id:11,status:'present'},{student_id:12,status:'truancy'}]})});
 assert.equal(p.status,200);
 assert.ok(calls.some(x=>x.url===base+'api/legacy-preview/attendance/period'));
 const dateRead=await fetch(old+'timetable?date='+day);
 assert.equal(dateRead.status,200);
 const before=calls.length;
 const denied=await fetch(old+'attendance',{method:'POST',body:JSON.stringify({...daily,date:ancient})});
 assert.equal(denied.status,400);
 assert.equal((await denied.json()).error_code,'date_out_of_write_window');
 assert.equal(calls.length,before);
});


test('READ-ONLY Admin readiness GET forwards through old API shim instead of returning 501',async()=>{
 const {fetch,calls}=setup('admin');
 const r=await fetch(old+'admin/rd-care/readiness',{headers:{Authorization:'Bearer legacy-ui-token'}});
 assert.equal(r.status,200);
 const data=await r.json();
 assert.equal(data.report,'RD_CARE_READ_ONLY_ADMIN_READINESS_V1');
 assert.equal(data.production_accepted,false);
 assert.equal(data.check_summary.WARN,1);
 assert.equal(calls.length,1);
 assert.equal(calls[0].url,base+'api/admin/rd-care/readiness');
 assert.equal(calls[0].method,'GET');
 assert.equal(calls[0].credentials,'same-origin');
 assert.equal(calls[0].headers.has('authorization'),false);
 assert.equal(calls[0].headers.has('x-rd-csrf'),false);
});
test('Admin readiness GET also works when compatibility shim is mounted at main application root',async()=>{
 const {fetch,calls}=setup('admin',{mainMount:true});
 const r=await fetch(base+'api/admin/rd-care/readiness');
 assert.equal(r.status,200,'the captured native fetch avoids recursive interception');
 assert.equal(calls.length,1);
 assert.equal(calls[0].url,base+'api/admin/rd-care/readiness');
});
test('compatibility bridge preserves backend 403 and denies writes or similarly named admin routes',async()=>{
 const user=setup('teacher');
 const result=await user.fetch(old+'admin/rd-care/readiness');
 assert.equal(result.status,403,'the server-side role decision is never replaced');
 assert.equal(user.calls.length,1);
 assert.equal(user.calls[0].url,base+'api/admin/rd-care/readiness');
 const admin=setup('admin');
 for(const [route,method] of [
  ['admin/rd-care/readiness','POST'],
  ['admin/rd-care/readiness/other','GET'],
  ['admin/rd-care/readiness?force=true','POST'],
  ['admin/rd-care/other','GET']
 ]){
  const r=await admin.fetch(old+route,{method});
  assert.equal(r.status,501,route+' '+method);
 }
 assert.equal(admin.calls.length,0,'unmapped admin operations must never reach DB');
});


test('Admin advisor-gaps GET reaches native API through both legacy and root shims',async()=>{
 for(const mainMount of [false,true]){
  const admin=setup('admin',{mainMount});
  const url=mainMount?base+'api/admin/rd-care/advisor-gaps':
   old+'admin/rd-care/advisor-gaps';
  const r=await admin.fetch(url);
  assert.equal(r.status,200);
  assert.deepEqual((await r.json()).items,[{id:'41',label:'ม.1/1',grade:1,room:1}]);
  assert.equal(admin.calls.length,1);
  assert.equal(admin.calls[0].url,base+'api/admin/rd-care/advisor-gaps');
  assert.equal(admin.calls[0].credentials,'same-origin');
  assert.equal(admin.calls[0].headers.has('authorization'),false);
 }
});
test('advisor gap list respects backend 403 and does not forward POST or near-match paths',async()=>{
 const teacher=setup('teacher');
 const denied=await teacher.fetch(old+'admin/rd-care/advisor-gaps');
 assert.equal(denied.status,403);
 assert.equal(teacher.calls.length,1);
 const admin=setup('admin');
 for(const [method,route] of [
  ['POST','admin/rd-care/advisor-gaps'],
  ['PUT','admin/rd-care/advisor-gaps'],
  ['GET','admin/rd-care/advisor-gaps/other'],
  ['GET','admin/rd-care/advisor-gap']
 ]){
  const r=await admin.fetch(old+route,{method});
  assert.equal(r.status,501);
 }
 assert.equal(admin.calls.length,0);
});


test('period attendance Report tab maps through native read-only period-report API, never 501',async()=>{
 for(const mainMount of [false,true]){
  const env=setup('teacher',{mainMount});
  const url=(mainMount?base+'api/':old)+'my-timetable/report?from=2026-11-01&to=2026-11-10';
  const response=await env.fetch(url);
  assert.equal(response.status,200);
  assert.equal(env.calls.length,1);
  assert.equal(env.calls[0].url,base+'api/legacy-preview/period-report?from=2026-11-01&to=2026-11-10');
  assert.equal(env.calls[0].method,'GET');
  assert.equal(env.calls[0].credentials,'same-origin');
  assert.equal(env.calls[0].headers.has('authorization'),false);
 }
});
test('period Report does not let shim forward writes or unrelated near-match report routes',async()=>{
 const env=setup('teacher');
 for(const [route,method] of [
  ['my-timetable/report','POST'],
  ['my-timetable/report/summary','GET'],
  ['my-timetable/reports','GET']
 ]){
  const response=await env.fetch(old+route,{method});
  assert.equal(response.status,501);
 }
 assert.equal(env.calls.length,0);
});


test('Admin menu contract audit GET works through root and original shim without writing',async()=>{
 for(const mainMount of [false,true]){
  const admin=setup('admin',{mainMount});
  const url=(mainMount?base+'api/':old)+'admin/rd-care/menu-api-audit';
  const result=await admin.fetch(url);
  assert.equal(result.status,200);
  assert.equal((await result.json()).report,'RD_CARE_MENU_API_STATIC_AUDIT_V1');
  assert.equal(admin.calls.length,1);
  assert.equal(admin.calls[0].url,base+'api/admin/rd-care/menu-api-audit');
  assert.equal(admin.calls[0].method,'GET');
  assert.equal(admin.calls[0].credentials,'same-origin');
  assert.equal(admin.calls[0].headers.has('authorization'),false);
 }
});
test('menu contract audit keeps server role enforcement, rejects POST and near-match URLs',async()=>{
 const teacher=setup('teacher');
 const denied=await teacher.fetch(old+'admin/rd-care/menu-api-audit');
 assert.equal(denied.status,403);
 const admin=setup('admin');
 for(const [method,route] of [
  ['POST','admin/rd-care/menu-api-audit'],
  ['PUT','admin/rd-care/menu-api-audit'],
  ['GET','admin/rd-care/menu-api-audit/extras']
 ]){
  const r=await admin.fetch(old+route,{method});
  assert.equal(r.status,501);
 }
 assert.equal(admin.calls.length,0);
});

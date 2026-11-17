'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const {preview}=require('../src/legacy-preview.cjs');
const Parallel=require('../src/rd-care-attendance-parallel.cjs');

function served(name,mode='live'){
 const response={status:0,body:'',headers:{}};
 const res={writeHead(status,headers){response.status=status;response.headers=headers},
  end(body){response.body=String(body||'')}};
 const cfg={mount:'/web/rd-care',env:{
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:mode}};
 const handled=preview({method:'GET'},res,{pathname:'/original-ui/'+name},cfg,
  ()=>({'Content-Security-Policy':"default-src 'self'; script-src 'self'"}),
  (_res,status,value)=>{response.status=status;response.body=JSON.stringify(value)});
 assert.equal(handled,true);
 assert.equal(response.status,200);
 return response.body;
}
function deferred(){
 let resolve,reject;
 const promise=new Promise((ok,bad)=>{resolve=ok;reject=bad});
 return {promise,resolve,reject};
}
function makeAttendanceFixture(){
 const js=served('app.js');
 const begin=js.indexOf('async function loadAttendance(){');
 const end=js.indexOf('\nfunction statusCounts(){',begin);
 assert.ok(begin>0&&end>begin,'locate served LIVE attendance loader');
 const part=js.slice(begin,end);
 const stats={calls:[],mounts:[],renders:0};
 const requests=[];
 const api=url=>{
  stats.calls.push(url);
  const d=deferred();
  requests.push({...d,url});
  return d.promise;
 };
 const state={
  user:{id:1,role:'admin'},roomId:10,kind:'daily',tab:'attendance',
  date:'2026-11-17',rooms:[{id:10,label:'ม.1/1'},{id:11,label:'ม.1/2'}],
  slots:[],students:[],statuses:{},dailyReferences:{},savedCount:0
 };
 const select=()=>({textContent:'',addEventListener(){}});
 const mount=html=>stats.mounts.push(html);
 const safeRun=()=>{};
 const baseline=st=>({students:st.students.map(x=>x.id),statuses:{...st.statuses}});
 const load=new Function('state','api','mount','$','renderAttendance',
  'takeAttendanceSnapshot','canTeach','safeRun','esc','toast','console','dateToday',
  'let attendanceRequestId=0;\n'+part+'\nreturn loadAttendance;')(
    state,api,mount,select,()=>stats.renders++,baseline,
    ()=>false,safeRun,x=>String(x),()=>{},console,()=>state.date);
 return {load,state,stats,requests};
}
test('LIVE staff attendance reads fresh roster and statuses concurrently after valid room selection',async()=>{
 const f=makeAttendanceFixture();
 const done=f.load();
 assert.equal(f.requests.length,2,'both independent GETs must start without serial waiting');
 assert.match(f.requests[0].url,/^\/api\/students\?classroom_id=10&date=2026-11-17$/);
 assert.match(f.requests[1].url,/^\/api\/attendance\?kind=daily&classroom_id=10&date=2026-11-17$/);
 f.requests[0].resolve({items:[{id:42,roll_no:3,full_name:'นักเรียนทดสอบ'}],
  roster_info:{source:'student_enrollments'}});
 await Promise.resolve();await Promise.resolve();
 assert.equal(f.stats.renders,0,'do not render incomplete register');
 assert.deepEqual(f.state.students,[],'do not partially mutate editable roster');
 f.requests[1].resolve({items:[{student_id:42,status:'late'}]});
 await done;
 assert.equal(f.stats.renders,1);
 assert.equal(f.state.savedCount,1);
 assert.equal(f.state.students[0].id,42);
 assert.equal(f.state.statuses[42],'late','saved status wins over default present');
 assert.equal(f.state.rosterInfo.source,'student_enrollments');
 assert.deepEqual(f.state.attendanceBaseline.statuses,{42:'late'});
});
test('stale responses from a prior room never overwrite a newer classroom register',async()=>{
 const f=makeAttendanceFixture();
 const first=f.load();
 assert.equal(f.requests.length,2);
 f.state.roomId=11;
 const second=f.load();
 assert.equal(f.requests.length,4);
 f.requests[0].resolve({items:[{id:42}],roster_info:{source:'current'}});
 f.requests[1].resolve({items:[{student_id:42,status:'absent'}]});
 await first;
 assert.deepEqual(f.state.students,[]);
 assert.equal(f.stats.renders,0);
 f.requests[2].resolve({items:[{id:88}],roster_info:{source:'current'}});
 f.requests[3].resolve({items:[{student_id:88,status:'leave'}]});
 await second;
 assert.deepEqual(f.state.students.map(x=>x.id),[88]);
 assert.equal(f.state.statuses[88],'leave');
 assert.equal(f.state.statuses[42],undefined);
 assert.equal(f.stats.renders,1);
});
test('GET errors show existing retry screen and never create false present statuses',async()=>{
 const f=makeAttendanceFixture();
 const done=f.load();
 assert.equal(f.requests.length,2);
 f.requests[0].resolve({items:[{id:42}]});
 f.requests[1].reject(Error('การเชื่อมต่อล่าช้า กรุณาลองใหม่'));
 await done;
 assert.equal(f.stats.renders,0);
 assert.deepEqual(f.state.students,[]);
 assert.deepEqual(f.state.statuses,{});
 assert.ok(f.stats.mounts.some(html=>html.includes('rdAttendanceRetry')),'retry stays available');
});
test('LIVE patch stays idempotent and isolated from LAB/portal routes and attendance writes',()=>{
 const js=served('app.js');
 assert.equal(js.split(Parallel.MARKER).length-1,1);
 assert.equal(Parallel.patch('app.js',js),js);
 const lab=served('app.js','lab');
 assert.doesNotMatch(lab,/RD_CARE_ATTENDANCE_PARALLEL_READ_V1/);
 const portal=served('portal-ui.js');
 assert.doesNotMatch(portal,/RD_CARE_ATTENDANCE_PARALLEL_READ_V1/);
 const original=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/app.js'),'utf8');
 assert.doesNotMatch(original,/RD_CARE_ATTENDANCE_PARALLEL_READ_V1/);
 assert.match(js,/api\('\/api\/attendance',\{method:'POST',body\}\)/);
 assert.match(js,/takeAttendanceSnapshot\(state\)/);
 assert.match(js,/RD_CARE_ATTENDANCE_STAGED_V1/);
 assert.match(js,/RD_CARE_STAFF_NAV_SCROLL_TOP_V1/);
 const check=cp.spawnSync(process.execPath,['--input-type=module','--check'],
  {input:js,encoding:'utf8'});
 assert.equal(check.status,0,check.stderr||'served app module must parse');
});

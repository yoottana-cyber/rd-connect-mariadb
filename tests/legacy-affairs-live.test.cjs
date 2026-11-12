'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),
 path=require('node:path'),vm=require('node:vm');
const A=require('../src/legacy-affairs-live.cjs'),{preview}=require('../src/legacy-preview.cjs'),
 {config}=require('../src/server.cjs');
const admin={id:1,role:'admin'},affairs={id:8,role:'affairs'},teacher={id:7,role:'teacher'};
function rig({previous=[{teacher_id:7}],teacherFound=true}={}){
 const calls=[];
 const db={
  async beginTransaction(){calls.push('BEGIN')},
  async commit(){calls.push('COMMIT')},
  async rollback(){calls.push('ROLLBACK')},
  release(){calls.push('RELEASE')},
  async execute(sql,args=[]){
   calls.push({sql,args});
   if(sql.includes('COUNT(s.id) AS total')||sql.includes('COUNT(e.student_id) AS total'))
    return [[{id:1,grade:3,room:8,label:'ม.3/8',total:30,checked:28,
     present:27,absent:1,leave_count:0,late:0}]];
   if(sql.startsWith('SELECT id,grade FROM classrooms'))
    return [[{id:1,grade:3}]];
   if(sql.includes('SELECT ca.classroom_id,ca.teacher_id,a.display_name'))
    return [[{classroom_id:1,teacher_id:7,display_name:'ครู ก'},
      {classroom_id:1,teacher_id:8,display_name:'ครู ข'}]];
   if(sql.includes('FROM accounts WHERE role IN'))
    return [[{id:7,username:'teacher7',display_name:'ครู ก',role:'teacher',active:1},
      {id:8,username:'affairs8',display_name:'ครู ข',role:'affairs',active:1}]];
   if(sql.startsWith('SELECT id,grade,room,label FROM classrooms'))
    return [[{id:1,grade:3,room:8,label:'ม.3/8'}]];
   if(sql.includes('setting_key IN'))return [[{setting_key:'school_grade_head_3',setting_value:'8'}]];
   if(sql.startsWith('SELECT id FROM classrooms WHERE id='))
    return [[{id:1}]];
   if(sql.startsWith('SELECT id FROM accounts'))return [teacherFound?[{id:Number(args[0])}]:[]];
   if(sql.startsWith('SELECT teacher_id FROM classroom_advisors'))return [previous];
   return [{affectedRows:1}];
  }
 };
 return {calls,p:{async getConnection(){return db}},db};
}
test('affairs and admin see real daily check counts and assigned teachers, others forbidden',async()=>{
 const d=rig();
 const result=await A.attendance(d.db,affairs,'2026-11-04');
 assert.equal(result.items.length,1);
 assert.deepEqual(result.items[0],{
  id:1,label:'ม.3/8',grade:3,students:30,checked:28,
  present:27,absent:1,leave:0,late:0,
  advisor_user_id:7,advisor2_user_id:8,advisor_name:'ครู ก',advisor2_name:'ครู ข'});
 assert.deepEqual(result.reminders,[]);
 assert.match(d.calls[0].sql,/LEFT JOIN student_enrollments e/);
 assert.match(d.calls[0].sql,/e.id=\(\s*SELECT x.id FROM student_enrollments x/);
 assert.match(d.calls[0].sql,/ORDER BY x.start_date DESC,x.id DESC LIMIT 1/);
 assert.match(d.calls[0].sql,/LEFT JOIN daily_attendance/);
 for(const u of [teacher,{id:3,role:'student'},{id:4,role:'guardian'}])
  await assert.rejects(()=>A.attendance(d.db,u,'2026-11-04'),{code:'forbidden'});
 await assert.rejects(()=>A.attendance(d.db,affairs,'2026-13-04'),{code:'invalid_date'});
});
test('staffing view shows both teacher and affairs accounts, all rooms and grade heads',async()=>{
 const d=rig();
 const result=await A.people(d.db,admin);
 assert.equal(result.teachers[1].role,'staff');
 assert.equal(result.rooms[0].advisor_user_id,7);
 assert.equal(result.rooms[0].advisor2_user_id,8);
 assert.equal(result.heads.find(x=>x.grade===3).teacher_user_id,8);
 assert.equal(result.heads.length,6);
 await assert.rejects(()=>A.people(d.db,teacher),{code:'forbidden'});
});
test('affairs can assign a grade head, preserving teacher role and audits',async()=>{
 const d=rig();
 const result=await A.setHead(d.p,affairs,{grade:3,teacher_user_id:7});
 assert.equal(result.teacher_user_id,'7');
 assert.ok(d.calls.some(x=>x.sql?.includes('INSERT INTO app_settings(setting_key,setting_value)')));
 assert.ok(d.calls.some(x=>x.sql?.includes('INSERT INTO audit_logs')));
 assert.ok(d.calls.includes('COMMIT'));
 assert.equal(d.calls.some(x=>x.sql?.includes('UPDATE accounts SET role')),false);
 const clear=rig();await A.setHead(clear.p,admin,{grade:3,teacher_user_id:null});
 assert.ok(clear.calls.some(x=>x.sql?.startsWith('DELETE FROM app_settings WHERE setting_key=')));
 await assert.rejects(()=>A.setHead(null,teacher,{grade:3,teacher_user_id:7}),{code:'forbidden'});
 await assert.rejects(()=>A.setHead(null,admin,{grade:7,teacher_user_id:7}),{code:'invalid_grade'});
});
test('affairs sets two advisors transactionally, rejects duplicates, missing role and 3+ existing',async()=>{
 const d=rig();
 const res=await A.setAdvisor(d.p,affairs,{classroom_id:1,teacher_user_id:7,teacher2_user_id:8});
 assert.deepEqual(res.advisors,['7','8']);
 assert.equal(d.calls.filter(x=>x.sql?.includes('INSERT INTO classroom_advisors(')).length,2);
 assert.ok(d.calls.some(x=>x.sql?.startsWith('DELETE FROM classroom_advisors')));
 assert.ok(d.calls.some(x=>x.sql?.includes('INSERT INTO audit_logs')));
 assert.ok(d.calls.includes('COMMIT'));
 const invalid=rig();
 await assert.rejects(()=>A.setAdvisor(invalid.p,affairs,{classroom_id:1,teacher_user_id:7,teacher2_user_id:7}),{code:'duplicate_advisor'});
 assert.equal(invalid.calls.length,0);
 const three=rig({previous:[{teacher_id:7},{teacher_id:8},{teacher_id:9}]});
 await assert.rejects(()=>A.setAdvisor(three.p,admin,{classroom_id:1,teacher_user_id:7}),{code:'advisor_count_requires_review'});
 assert.ok(three.calls.includes('ROLLBACK'));
 assert.ok(!three.calls.some(x=>x.sql?.startsWith('DELETE FROM classroom_advisors')));
 const missing=rig({teacherFound:false});
 await assert.rejects(()=>A.setAdvisor(missing.p,affairs,{classroom_id:1,teacher_user_id:99}),{code:'teacher_not_found'});
 assert.ok(missing.calls.includes('ROLLBACK'));
 await assert.rejects(()=>A.setAdvisor(null,teacher,{classroom_id:1,teacher_user_id:7}),{code:'forbidden'});
});

test('bulk assignment compare-and-swap rejects stale adviser rosters without overwriting',async()=>{
 const old={expected_teacher_user_id:7,expected_teacher2_user_id:null};
 const good=rig({previous:[{teacher_id:7}]});
 const result=await A.setAdvisor(good.p,affairs,{
  classroom_id:1,teacher_user_id:7,teacher2_user_id:8,...old
 });
 assert.deepEqual(result.advisors,['7','8']);
 assert.ok(good.calls.includes('COMMIT'));
 const stale=rig({previous:[{teacher_id:8}]});
 await assert.rejects(()=>A.setAdvisor(stale.p,affairs,{
  classroom_id:1,teacher_user_id:7,teacher2_user_id:8,...old
 }),{code:'advisor_assignment_changed'});
 assert.ok(stale.calls.includes('ROLLBACK'));
 assert.equal(stale.calls.filter(x=>x.sql?.startsWith('DELETE FROM classroom_advisors')).length,0);
 const empty=rig({previous:[]});
 const newly=await A.setAdvisor(empty.p,affairs,{
  classroom_id:1,teacher_user_id:7,teacher2_user_id:null,
  expected_teacher_user_id:null,expected_teacher2_user_id:null
 });
 assert.deepEqual(newly.advisors,['7']);
 const populated=rig({previous:[{teacher_id:7}]});
 await assert.rejects(()=>A.setAdvisor(populated.p,affairs,{
  classroom_id:1,teacher_user_id:8,teacher2_user_id:null,
  expected_teacher_user_id:null,expected_teacher2_user_id:null
 }),{code:'advisor_assignment_changed'});
 assert.ok(!populated.calls.some(x=>x.sql?.startsWith('DELETE FROM classroom_advisors')));
 await assert.rejects(()=>A.setAdvisor(null,affairs,{
  classroom_id:1,teacher_user_id:7,expected_teacher_user_id:7
 }),{code:'invalid_expected_advisors'});
});

function served(name){
 const output={};
 preview({method:'GET'},{writeHead(status){output.status=status},end(bytes){output.js=String(bytes)}},
  {pathname:'/original-ui/'+name},
  config({RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',RD_DB_NAME:'ratsadaa_rebuild_lab',
   RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',RD_APP_SECRET:'x'.repeat(64),
   RD_OPERATION_MODE:'live',RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1'}),
  ()=>({'Content-Security-Policy':"script-src 'self'"}),()=>{throw Error('static only')});
 assert.equal(output.status,200);
 return output.js;
}
test('LIVE Student Affairs exposes functional adviser reminders with actual backend routes',()=>{
 const affairsJs=served('student-affairs.js');
 const roomsJs=served('affairs-attendance-table.js');
 assert.match(affairsJs,/api\('\/api\/affairs\/attendance/);
 assert.match(affairsJs,/async function people\(/);
 assert.match(affairsJs,/<h3>ตั้งค่าเตือนอัตโนมัติ<\/h3>/);
 assert.match(affairsJs,/id="affairsReminderSettings"/);
 assert.match(affairsJs,/api\('\/api\/affairs\/reminder-status'/);
 assert.match(affairsJs,/api\('\/api\/affairs\/remind'/);
 assert.match(affairsJs,/api\('\/api\/affairs\/closed-days'/);
 assert.match(affairsJs,/name="reminder_time"/);
 assert.match(affairsJs,/data-affairs-remind/);
 assert.match(roomsJs,/data-affairs-remind="/);
 assert.match(roomsJs,/<th scope="col">การแจ้งเตือน<\/th>/);
 assert.match(roomsJs,/<td class="rd-att-action-cell">/);
 assert.match(roomsJs,/colspan="9" class="rd-att-empty"/);
 assert.match(roomsJs,/สถานะรายวัน/);
 assert.match(roomsJs,/safeCount\(row.absent\)/);
 assert.match(roomsJs,/function attendanceRoomTable/);
 assert.doesNotThrow(()=>new Function(affairsJs.replace(/^import .*;$/gm,'').replace(/^export /gm,'')));
 assert.doesNotThrow(()=>new Function(roomsJs.replace(/^import .*;$/gm,'').replace(/^export /gm,'')));
 assert.match(fs.readFileSync(path.join(__dirname,'../legacy-original-web/student-affairs.js'),'utf8'),
  /<h3>ตั้งค่าเตือนอัตโนมัติ/,'original source reference remains immutable');
});
test('cookie/CSRF bridge maps affairs routes and stops ordinary teacher writes',async()=>{
 const source=fs.readFileSync(path.join(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 const base='/web/rd-connect-rebuild-lab/',calls=[];
 const native=async(url,options={})=>{
  calls.push({url,options});
  if(url===base+'api/me')
   return new Response(JSON.stringify({account:{id:8,role:'affairs',display_name:'งานกิจการ'},csrf:'c'.repeat(64)}));
  return new Response(JSON.stringify({ok:true,items:[]}));
 };
 const window={fetch:native};
 vm.runInNewContext(source,{window,document:{currentScript:{src:'https://ratsada.ac.th'+base+'compat-preview.js'}},
  location:{href:'https://ratsada.ac.th'+base,origin:'https://ratsada.ac.th'},
  URL,Headers,Response,console});
 const response=await window.fetch(base+'api/affairs/attendance?date=2026-11-04');
 assert.equal(response.status,200);
 assert.equal(calls[0].url,base+'api/legacy-preview/affairs/attendance?date=2026-11-04');
 await window.fetch(base+'api/affairs/heads',{method:'POST',body:JSON.stringify({grade:3,teacher_user_id:7})});
 const call=calls.at(-1);
 assert.equal(call.url,base+'api/legacy-preview/affairs/heads');
 assert.equal(call.options.headers.get('X-RD-CSRF'),'c'.repeat(64));
 assert.equal(call.options.credentials,'same-origin');
 assert.equal(call.options.headers.has('authorization'),false);
});
test('all affairs writes use existing authenticated server gate, no new SQL migration',()=>{
 const server=fs.readFileSync(path.join(__dirname,'../src/server.cjs'),'utf8');
 assert.match(server,/LegacyAffairs\.attendance\(db,u/);
 assert.match(server,/LegacyAffairs\.setAdvisor\(p,u,b\)/);
 assert.match(server,/!writeEnabled\(cfg,'admin'\)/);
 const schema=fs.readFileSync(path.join(__dirname,'../db/001_schema.sql'),'utf8');
 assert.match(schema,/CREATE TABLE app_settings/);
});

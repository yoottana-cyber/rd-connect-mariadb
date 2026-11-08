'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),
 fs=require('node:fs'),path=require('node:path');
const R=require('../src/legacy-student-management.cjs');
const D=require('../src/database.cjs'),S=require('../src/service.cjs');
const {preview}=require('../src/legacy-preview.cjs'),{config}=require('../src/server.cjs');
const admin={id:1,role:'admin'},teacher={id:2,role:'teacher'};
const details={classroom_id:27,student_no:'19460',full_name:'ตัวอย่าง ก',roll_no:1,active:1};
function pool(student=null){
 const calls=[];
 const db={
  async beginTransaction(){calls.push(['BEGIN'])},
  async commit(){calls.push(['COMMIT'])},
  async rollback(){calls.push(['ROLLBACK'])},
  release(){calls.push(['RELEASE'])},
  async execute(sql,args=[]){
   calls.push([sql,args]);
   if(sql.includes('FROM classrooms WHERE id='))return [[{id:27}]];
   if(sql.includes('FROM students WHERE student_no='))return [student?[{id:student.id}]:[]];
   if(sql.includes('FROM students WHERE id='))return [student?[student]:[]];
   if(sql.includes('FROM student_enrollments WHERE student_id='))
    return [student?[{id:44,classroom_id:student.classroom_id,roll_no:student.roll_no,start_date:'2026-01-01'}]:[]];
   if(sql.startsWith('INSERT INTO students('))return [{insertId:99}];
   return [{affectedRows:1}];
  }
 };
 return {calls,getConnection:async()=>db};
}
test('administrator creates a student using unique student number, not unique roll number',async()=>{
 const p=pool();
 const result=await R.create(p,admin,details);
 assert.equal(result.id,99);
 assert.ok(p.calls.some(x=>String(x[0]).includes('INSERT INTO students(')));
 assert.ok(p.calls.some(x=>String(x[0]).includes('student_enrollments(')));
 assert.ok(p.calls.some(x=>String(x[0]).includes('audit_logs')));
 assert.ok(p.calls.some(x=>x[0]==='COMMIT'));
 assert.equal(p.calls.filter(x=>/roll_no.*FOR UPDATE/.test(x[0])).length,0);
 const existing=pool({id:5});
 await assert.rejects(()=>R.create(existing,admin,details),{code:'student_number_exists'});
 assert.ok(existing.calls.some(x=>x[0]==='ROLLBACK'));
 assert.ok(!existing.calls.some(x=>String(x[0]).includes('INSERT INTO students(')));
 await assert.rejects(()=>R.create(null,teacher,details),{code:'forbidden'});
});
test('edit preserves identity and room, updates roll number and active status together',async()=>{
 const current={id:17,student_no:'19460',classroom_id:27,roll_no:1,active:1};
 const p=pool(current);
 const result=await R.update(p,admin,17,{...details,id:17,roll_no:2,active:0});
 assert.equal(result.active,0);
 assert.ok(p.calls.some(x=>String(x[0]).startsWith('UPDATE students SET full_name=')));
 assert.ok(p.calls.some(x=>String(x[0]).startsWith('UPDATE student_enrollments SET end_date=')));
 assert.ok(p.calls.some(x=>String(x[0]).startsWith('INSERT INTO student_enrollments(')));
 assert.equal(p.calls.some(x=>String(x[0]).startsWith('UPDATE student_enrollments SET roll_no=')),false);
 assert.ok(p.calls.some(x=>String(x[0]).startsWith('DELETE FROM sessions WHERE account_id IN')));
 assert.ok(!p.calls.some(x=>/DELETE FROM students|DELETE FROM (daily_attendance|score_entries)/.test(x[0])));
 assert.ok(p.calls.some(x=>x[0]==='COMMIT'));
 await assert.rejects(()=>R.update(pool(current),admin,17,{...details,student_no:'19461'}),{code:'student_number_immutable'});
 await assert.rejects(()=>R.update(pool(current),admin,17,{...details,classroom_id:28}),{code:'use_student_transfer'});
 await assert.rejects(()=>R.update(null,teacher,17,details),{code:'forbidden'});
});
test('archive checks exact student number, preserves score and attendance, no deletion',async()=>{
 const current={id:17,student_no:'19460',active:1},p=pool(current);
 await assert.rejects(()=>R.archive(p,admin,17,{confirm:'19461'}),{code:'student_confirmation_mismatch'});
 const a=await R.archive(p,admin,17,{confirm:'19460'});
 assert.equal(a.archived,true);assert.equal(a.history_retained,true);
 assert.ok(p.calls.some(x=>String(x[0]).startsWith('UPDATE students SET active=0')));
 assert.ok(p.calls.some(x=>String(x[0]).startsWith('DELETE FROM sessions WHERE account_id IN')));
 assert.ok(!p.calls.some(x=>/^DELETE FROM (students|score_entries|daily_attendance|guardian_student_links)/.test(x[0])));
 await assert.rejects(()=>R.archive(null,teacher,17,{confirm:'19460'}),{code:'forbidden'});
});
test('portal student and guardian lookups exclude inactive children',async()=>{
 const calls=[];const db={async execute(sql,args){calls.push([sql,args]);return [[{student_id:42}]]}};
 const children=await S.visibleStudents(db,{id:5,role:'guardian'});
 assert.deepEqual(children,['42']);
 assert.match(calls[0][0],/JOIN students s ON s.id=gl.student_id AND s.active=1/);
 await S.visibleStudents(db,{id:3,role:'student'});
 assert.match(calls[1][0],/JOIN students s ON s.id=sl.student_id AND s.active=1/);
});
test('global admin search includes suspended students while non-admin is forbidden',async()=>{
 const F=require('../src/legacy-read-features.cjs'),prior=D.rows;
 let query='',args;
 D.rows=async(_db,sql,v)=>{query=sql;args=v;return [{id:17,active:0,student_no:'19460'}]};
 try{
  const result=await F.adminStudentSearch({},admin,'19460');
  assert.equal(result.items[0].active,0);
  assert.doesNotMatch(query,/s.active=1/);
  assert.match(query,/LIMIT 20/);
  assert.deepEqual(args,['%19460%','%19460%','19460']);
  await assert.rejects(()=>F.adminStudentSearch({},teacher,'19460'),{code:'forbidden'});
 }finally{D.rows=prior}
});
test('original live UI has an immutable student number, no old UI changes, and working action bridge',()=>{
 const out={};
 preview({method:'GET'},{writeHead(status){out.status=status},end(buf){out.body=String(buf)}},
  {pathname:'/original-ui/app.js'},config({
   RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',
   RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',RD_DB_NAME:'ratsadaa_rebuild_lab',
   RD_APP_SECRET:'x'.repeat(64),RD_OPERATION_MODE:'live',
   RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1'}),
  ()=>({'Content-Security-Policy':"script-src 'self'"}),()=>{throw Error('no API')});
 assert.equal(out.status,200);
 assert.match(out.body,/name="student_no" readonly required/);
 assert.match(out.body,/นักเรียนจะถูกนำออกจากทะเบียนที่ใช้งาน/);
 assert.match(out.body,/พบ \$\{response.items.length\} รายการ/);
 assert.match(fs.readFileSync(path.join(__dirname,'../legacy-original-web/app.js'),'utf8'),/name="student_no" required maxlength="40" value=/);
 const compat=fs.readFileSync(path.join(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 assert.match(compat,/oldAdminStudent/);
 assert.match(compat,/legacy-preview\/admin\/student-search/);
});

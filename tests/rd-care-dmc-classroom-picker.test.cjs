'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const source=fs.readFileSync(path.join(root,'src/rd-care-dmc-history.cjs'),'utf8');
const teacher={role:'teacher',id:991},admin={role:'admin',id:1};
const fixture=()=>{
 const calls=[];
 const err=(status,code)=>Object.assign(new Error(code),{status,code});
 const C={err,id:x=>{const n=Number(x);if(!Number.isSafeInteger(n)||n<1)throw err(400,'invalid_id');return n}};
 const D={
  rows:async(_db,sql,args=[])=>{
   calls.push({sql,args});
   if(sql.includes('FROM classrooms WHERE active=1'))return [
    {id:71,grade:1,room:1,label:'ม.1/1'},
    {id:92,grade:3,room:2,label:'ม.3/2'}
   ];
   if(sql.includes('WHERE classroom_id=? AND active=1'))return [
    {student_no:'SAMPLE0009',full_name:'นักเรียน ตัวอย่าง',roll_no:9}
   ];
   if(sql.includes('FROM students s LEFT JOIN classrooms c')&&sql.includes('LIKE ?'))
    return [{student_no:'SAMPLE0009',full_name:'นักเรียน ตัวอย่าง',classroom_label:'ม.3/2'}];
   if(sql.includes('information_schema.columns'))return [
    'id','student_id','academic_year','semester','profile_json','national_id_enc','created_by','updated_by','updated_at'
   ].map(column_name=>({column_name}));
   if(sql.includes('FROM student_dmc_history WHERE student_id=?'))return [{
    academic_year:2569,semester:2,profile_json:JSON.stringify({
     grade:'ม.3',given_name:'นักเรียน',surname:'ตัวอย่าง'
    }),national_id_enc:null,updated_at:'2026-11-15 12:00'
   }];
   throw Error('unexpected rows query: '+sql);
  },
  one:async(_db,sql,args=[])=>{
   calls.push({sql,args});
   if(sql.includes('FROM classrooms WHERE id=?'))return Number(args[0])===92?{id:92}:null;
   if(sql.includes('FROM students s LEFT JOIN classrooms c')&&sql.includes('WHERE s.student_no=?'))
    return {id:9009,student_no:'SAMPLE0009',full_name:'นักเรียน ตัวอย่าง',roll_no:9,classroom_label:'ม.3/2',active:1};
   throw Error('unexpected one query: '+sql);
  }
 };
 const S={
  deny:(roles,u)=>{if(!roles.includes(u?.role))throw err(403,'forbidden')},
  admin:u=>{if(u?.role!=='admin')throw err(403,'forbidden')}
 };
 const m={exports:{}};
 new Function('require','module','exports',source)(
  name=>({'./core.cjs':C,'./database.cjs':D,'./service.cjs':S,'node:crypto':crypto})[name]||
  (()=>{throw Error('unexpected dependency: '+name)})(),m,m.exports);
 return {api:m.exports,calls,db:{}};
};
test('teacher can browse grade, classroom and student across all school rooms (read-only)',async()=>{
 const h=fixture();
 const rooms=await h.api.classrooms(h.db,teacher);
 assert.deepEqual(rooms.items.map(x=>x.label),['ม.1/1','ม.3/2']);
 const roster=await h.api.roster(h.db,teacher,92);
 assert.equal(roster.items.length,1);
 assert.equal(roster.items[0].student_no,'SAMPLE0009');
 assert.equal(roster.items[0].roll_no,9);
 const searched=await h.api.search(h.db,teacher,'ตัวอย่าง');
 assert.equal(searched.items[0].classroom_label,'ม.3/2');
 const history=await h.api.lookup(h.db,teacher,'SAMPLE0009',{});
 assert.equal(history.student.classroom_label,'ม.3/2');
 assert.equal(history.history[0].academic_year,2569);
 assert.equal(Object.hasOwn(history.history[0],'national_id'),false);
 assert.ok(h.calls.every(x=>!x.sql.includes('classroom_advisors')));
 assert.ok(h.calls.every(x=>!x.sql.includes('UPDATE ')&&!x.sql.includes('INSERT ')));
});
test('student/guardian remain denied; invalid or inactive classroom cannot enumerate roster',async()=>{
 const h=fixture();
 for(const role of ['student','guardian']){
  const u={role,id:1};
  await assert.rejects(()=>h.api.classrooms(h.db,u),/forbidden/);
  await assert.rejects(()=>h.api.roster(h.db,u,92),/forbidden/);
  await assert.rejects(()=>h.api.search(h.db,u,'ตัวอย่าง'),/forbidden/);
  await assert.rejects(()=>h.api.lookup(h.db,u,'SAMPLE0009',{}),/forbidden/);
 }
 await assert.rejects(()=>h.api.roster(h.db,teacher,300),/dmc_classroom_not_found/);
 await assert.rejects(()=>h.api.roster(h.db,teacher,'0'),/invalid_id/);
 assert.equal((await h.api.classrooms(h.db,admin)).items.length,2);
});
test('school-wide picker retains original staff CSRF, privacy and separate advisor photo edits',()=>{
 const server=fs.readFileSync(path.join(root,'src/server.cjs'),'utf8');
 const shim=fs.readFileSync(path.join(root,'src/legacy-compat-preview.js'),'utf8');
 const ui=fs.readFileSync(path.join(root,'src/rd-care-dmc-history-addon.js'),'utf8');
 const photos=fs.readFileSync(path.join(root,'src/rd-care-student-photos.cjs'),'utf8');
 assert.match(server,/student-history\/classrooms/);
 assert.match(server,/student-history\/roster/);
 assert.match(shim,/student-history\/classrooms/);
 assert.match(shim,/student-history\/roster/);
 assert.match(ui,/rd-dmc-grade-pick/);
 assert.match(ui,/rd-dmc-room-pick/);
 assert.match(ui,/rd-dmc-student-pick/);
 assert.match(ui,/roster\?classroom_id=/);
 assert.match(ui,/view\(studentPick\.value\)/);
 assert.match(photos,/staff\(u\);const id=C\.id\(studentId\)/);
 assert.match(photos,/await advisorRoom\(db,u,row\.classroom_id\)/);
 assert.match(photos,/Teacher photo READ is school-wide/);
 assert.match(server,/if\(req\.method==='POST'\)csrf\(req,u\)/);
});

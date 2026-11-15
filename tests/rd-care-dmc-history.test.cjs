'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const backend=fs.readFileSync(path.join(root,'src/rd-care-dmc-history.cjs'),'utf8');
const env={RD_APP_SECRET:'safe-test-secret-'.repeat(6)};
function setup(){
 const events=[];let national_id_enc=null;let profile_json=null,installed=true;
 const err=(status,code)=>Object.assign(new Error(code),{status,code});
 const C={err,id:x=>{const n=Number(x);if(!Number.isSafeInteger(n)||n<1)throw err(400,'bad_id');return n}};
 const D={
  rows:async (_db,sql,args=[])=>{
   events.push({type:'read',sql,args});
   if(sql.includes('information_schema.columns'))return (installed?[
    'id','student_id','academic_year','semester','profile_json','national_id_enc','created_by','updated_by','updated_at'
   ]:[]).map(column_name=>({column_name}));
   if(sql.includes('FROM students WHERE active=1 AND student_no IN'))return [{student_no:'STU00077',full_name:'เด็กชาย ตัวอย่าง ทดสอบ'}];
   if(sql.includes('FROM student_dmc_history WHERE student_id=?'))
    return [{academic_year:2569,semester:2,profile_json,national_id_enc,updated_at:'2026-11-15 09:00'}];
   return [];
  },
  one:async(_db,sql,args=[])=>{
   events.push({type:'one',sql,args});
   if(sql.includes('FROM students WHERE student_no=? AND active=1 FOR UPDATE'))
    return args[0]==='STU00077'?{id:42}:null;
   if(sql.includes('FROM student_dmc_history WHERE student_id=? AND academic_year=?'))return null;
   if(sql.includes('FROM students s LEFT JOIN classrooms c')&&sql.includes('WHERE s.student_no=?'))
    return {id:42,student_no:'STU00077',full_name:'เด็กชาย ตัวอย่าง ทดสอบ',roll_no:8,classroom_label:'ม.1/1',active:1};
   if(sql.includes('FROM students s JOIN classroom_advisors'))
    return args[0]===77?{id:42}:null;
   return null;
  },
  tx:async(_pool,fn)=>fn(db),
  log:async(_db,actor,action)=>{events.push({type:'audit',actor,action})}
 };
 const S={deny:(roles,u)=>{if(!roles.includes(u.role))throw err(403,'forbidden')},
  admin:u=>{if(u.role!=='admin')throw err(403,'forbidden')}};
 const db={execute:async(sql,args)=>{
  events.push({type:'write',sql,args});
  if(sql.includes('INSERT INTO student_dmc_history')){profile_json=args[3];national_id_enc=args[4]}
  return [{affectedRows:1,insertId:1}];
 }};
 const m={exports:{}};
 new Function('require','module','exports',backend)(
  name=>name==='node:crypto'?crypto:name==='./core.cjs'?C:name==='./database.cjs'?D:name==='./service.cjs'?S:
   (()=>{throw Error('unknown require '+name)})(),m,m.exports);
 return {api:m.exports,db,events,setInstalled:x=>installed=x,getCipher:()=>national_id_enc};
}
const example={student_no:'STU00077',national_id:'9999999999999',
 profile:{school_code:'92022012',school_name:'รัษฎา',grade:'ม.1',room:'1',
  prefix:'เด็กชาย',given_name:'ตัวอย่าง',surname:'ทดสอบ'}};
test('national IDs are 13 digits, encrypted at rest and authenticated',()=>{
 const h=setup();
 assert.equal(h.api.nationalId(example.national_id),example.national_id);
 for(const bad of ['123','123456789012x',1234567890123])assert.throws(()=>h.api.nationalId(bad));
 const encrypted=h.api.encryptNationalId(example.national_id,env);
 assert.match(encrypted,/^v1:/);
 assert.ok(!encrypted.includes(example.national_id));
 assert.equal(h.api.decryptNationalId(encrypted,env),example.national_id);
 assert.throws(()=>h.api.decryptNationalId(encrypted,{RD_APP_SECRET:'another-secret-'.repeat(6)}));
});
test('DMC upload preserves school student_no and never writes to students',async()=>{
 const h=setup();
 const result=await h.api.write(h.db,{role:'admin',id:1},
  {academic_year:2569,semester:2,rows:[example]},env);
 assert.deepEqual([result.inserted,result.updated,result.missing],[1,0,[]]);
 assert.ok(h.getCipher().startsWith('v1:'));
 assert.ok(!h.getCipher().includes(example.national_id));
 assert.equal(h.events.filter(e=>e.type==='write'&&e.sql.includes('INSERT INTO student_dmc_history')).length,1);
 assert.equal(h.events.filter(e=>e.type==='write'&&/(INSERT INTO students|UPDATE students)/.test(e.sql)).length,0);
 await assert.rejects(()=>h.api.write(h.db,{role:'teacher',id:77},
  {academic_year:2569,semester:2,rows:[example]},env),/forbidden/);
 await assert.rejects(()=>h.api.write(h.db,{role:'admin',id:1},
  {academic_year:2569,semester:2,rows:[example,example]},env),/dmc_duplicate_student_no/);
 const admin=await h.api.lookup(h.db,{role:'admin',id:1},'STU00077',env);
 assert.equal(admin.history[0].national_id,example.national_id);
 assert.equal(admin.student.id,42);
 assert.equal(admin.student.roll_no,8);
 assert.equal(admin.student.student_no,'STU00077');
 const advisor=await h.api.lookup(h.db,{role:'teacher',id:77},'STU00077',env);
 assert.equal(Object.hasOwn(advisor.history[0],'national_id'),false);
 const anotherTeacher=await h.api.lookup(h.db,{role:'teacher',id:99},'STU00077',env);
 assert.equal(anotherTeacher.student.student_no,'STU00077');
 assert.equal(Object.hasOwn(anotherTeacher.history[0],'national_id'),false);
 await assert.rejects(()=>h.api.lookup(h.db,{role:'guardian',id:99},'STU00077',env),/forbidden/);
});
test('national ID is not a matching key, searchable field or part of profile JSON',async()=>{
 const h=setup();
 assert.throws(()=>h.api.profile({...example.profile,national_id:example.national_id}),/dmc_invalid_profile/);
 const out=await h.api.preview(h.db,{role:'admin',id:1},{student_nos:['STU00077','STU00078']});
 assert.deepEqual(out.matched,['STU00077']);assert.deepEqual(out.missing,['STU00078']);
 assert.equal(h.events.some(e=>e.args?.includes(example.national_id)),false);
 const input=fs.readFileSync(path.join(root,'src/rd-care-dmc-history-addon.js'),'utf8');
 const parser=fs.readFileSync(path.join(root,'src/rd-care-dmc-xlsx-reader.js'),'utf8');
 const preview=fs.readFileSync(path.join(root,'src/legacy-preview.cjs'),'utf8');
 const server=fs.readFileSync(path.join(root,'src/server.cjs'),'utf8');
 assert.match(input,/String\(row\[2\]/);
 assert.match(input,/String\(row\[5\]/);
 assert.match(input,/national_id:nid,profile/);
 assert.match(input,/api\/student-history/);
 assert.match(parser,/index>=39/);
 assert.match(preview,/dmc-history-addon\.js\?rd_dmc=20261115_search_v8/);
 const styles=fs.readFileSync(path.join(root,'src/rd-care-dmc-history.css'),'utf8');
 assert.match(styles,/\.rd-sidebar \.rd-sidebar-nav \.rd-dmc-nav/);
 assert.match(styles,/color:#f1fff9/);
 assert.match(input,/rd-sidebar-link rd-dmc-nav/);
 assert.match(input,/rd-photo-shared-dmc/);
 assert.match(input,/profile\.replaceChildren\(\)/);
 assert.match(input,/const requestSeq=\+\+seq; \+\+viewSeq;/);
 assert.match(input,/showCareOverview/);
 assert.match(input,/overview\?student_no=/);
 assert.match(styles,/rd-dmc-care-metrics/);
 assert.match(input,/dataset\.rdPhotoId/);
 assert.doesNotMatch(input,/api\/student-photos\/.*\/image/);
 assert.match(styles,/\.rd-dmc-student-header/);
 assert.match(input,/compare','POST'/);
 assert.match(input,/apply','POST'/);
 assert.match(input,/restore','POST'/);
 assert.match(server,/dmc_use_verified_import/);
 assert.match(server,/Dmc\.lookup\(db,u,uri\.searchParams\.get\('student_no'\),cfg\.env\)/);
 assert.doesNotMatch(h.api.CREATE_TABLE,/national_id\s+VARCHAR/);
 assert.match(h.api.CREATE_TABLE,/national_id_enc VARCHAR\(255\)/);
});

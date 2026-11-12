'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),
 Import=require('../src/legacy-unified-import-live.cjs'),
 Admin=require('../src/admin.cjs'),
 {preview}=require('../src/legacy-preview.cjs'),
 {config}=require('../src/server.cjs');
const admin={id:1,role:'admin'},teacher={id:3,role:'teacher'};
const row=(id=19460)=>({classroom:'ม.3/8',roll_no:1,student_no:String(id),
 full_name:'นักเรียนทดสอบ 1',username:'test19460',password:'abcdefgh',source_row:12});
function db(exists=[]){
 const calls=[];return {calls,async execute(sql,params=[]){
  calls.push({sql,params});
  if(sql.startsWith('SELECT student_no FROM students WHERE student_no IN'))
   return [exists.map(student_no=>({student_no}))];
  throw Error('unexpected SQL '+sql);
 }};
}
test('all-room Excel conversion maps classroom grade/room and credentials to MariaDB schema',()=>{
 const value=Import.convert(row(),'with_accounts');
 assert.equal(value.grade,3);assert.equal(value.room,8);assert.equal(value.roll_no,1);
 assert.equal(value.student_no,'19460');assert.equal(value.student_username,'test19460');
 assert.equal(value.student_password,'abcdefgh');
 const roster=Import.convert({...row(),password:'abcd'},'roster_only');
 assert.ok(!Object.hasOwn(roster,'student_password'));
 assert.ok(!Object.hasOwn(roster,'student_username'));
 assert.throws(()=>Import.convert({...row(),classroom:'ม.6/9'},'roster_only'),/invalid_classroom/);
 assert.throws(()=>Import.convert({...row(),password:'abcd'},'with_accounts'),/password_minimum_8/);
});
test('admin batch preview queries existing IDs without returning passwords',async()=>{
 const d=db(['19460']);
 const res=await Import.preview(d,admin,{account_mode:'with_accounts',students:[
  row(),{...row(19461),username:'test19461',source_row:13}
 ]});
 assert.deepEqual(res.items.map(x=>x.status),['update','ready']);
 assert.equal(res.items[0].source_row,12);
 assert.equal(d.calls.length,1);
 assert.deepEqual(d.calls[0].params,['19460','19461']);
 assert.ok(!JSON.stringify(res).includes('abcdefgh'));
 await assert.rejects(()=>Import.preview(d,teacher,{account_mode:'roster_only',students:[row()]}),{code:'forbidden'});
});
test('preview marks every duplicate student-number row as an error before attempting to import',async()=>{
 const d=db(['19462']);
 const same={...row(),source_row:17,roll_no:2,full_name:'คนละชื่อ'};
 const distinct={...row(19462),source_row:18,roll_no:3};
 const result=await Import.preview(d,admin,{
  account_mode:'roster_only',students:[row(),same,distinct]
 });
 assert.deepEqual(result.items.map(x=>x.status),['error','error','update']);
 assert.deepEqual(result.items.map(x=>x.source_row),[12,17,18]);
 assert.ok(result.items.slice(0,2).every(x=>/เลขประจำตัวนักเรียนซ้ำ/.test(x.message)));
 assert.equal(d.calls.length,1);
 assert.deepEqual(d.calls[0].params,['19462'],
  'only unique numbers may be queried for ready/update hints');
 assert.ok(!JSON.stringify(result).includes('คนละชื่อ'));
});
test('preview with only duplicated numbers returns row errors without touching MariaDB',async()=>{
 const d=db();
 const result=await Import.preview(d,admin,{
  account_mode:'roster_only',students:[row(),{...row(),source_row:13}]
 });
 assert.deepEqual(result.items.map(x=>x.status),['error','error']);
 assert.equal(d.calls.length,0);
});
test('commits at most 20 students per transaction, maps per-row outcomes, no credentials in replies',async()=>{
 const prior=Admin.unifiedImport;let captured;
 Admin.unifiedImport=async(p,u,data)=>{captured={p,u,data};
  return {ok:true,count:data.items.length,entries:data.items.map((x,i)=>({
   id:200+i,source_row:x.source_row,created:i===0,updated:i!==0
  }))};
 };
 try{
  const p={},res=await Import.commit(p,admin,{account_mode:'with_accounts',
   students:[row(),{...row(19461),username:'test19461',source_row:13}]});
  assert.equal(res.count,2);
  assert.deepEqual(res.items.map(x=>x.status),['imported','updated']);
  assert.equal(captured.data.update,true);
  assert.equal(captured.data.items[0].student_password,'abcdefgh');
  assert.ok(!JSON.stringify(res).includes('abcdefgh'));
  await assert.rejects(()=>Import.commit(p,admin,{account_mode:'roster_only',
   students:Array.from({length:21},(_,i)=>row(20000+i))}),{code:'invalid_import_batch'});
 }finally{Admin.unifiedImport=prior}
});
test('duplicate classroom/roll key affects only the conflicting roster row',async()=>{
 const prev=Admin.unifiedImport,attempts=[];
 Admin.unifiedImport=async(_p,_u,opts)=>{
  attempts.push(opts.items.map(x=>x.student_no));
  if(opts.items.some(x=>x.student_no==='19461')){
   const e=new Error('key conflict');e.code='ER_DUP_ENTRY';throw e;
  }
  return {ok:true,count:opts.items.length,entries:opts.items.map(x=>({
   source_row:x.source_row,updated:true,created:false
  }))};
 };
 const connection={async execute(sql,args){
  assert.match(sql,/JOIN classrooms/);
  assert.deepEqual(args,[3,8,2,'19461']);
  return [[{id:99}]];
 },release(){}};
 const pool={async getConnection(){return connection}};
 try{
  const first=row(),second={...row(19461),source_row:13,roll_no:2};
  const result=await Import.commit(pool,admin,{account_mode:'roster_only',students:[first,second]});
  assert.equal(result.ok,true);
  assert.equal(result.count,1);
  assert.deepEqual(result.items.map(x=>x.status),['updated','error']);
  assert.match(result.items[1].message,/เลขที่นี้มีนักเรียนรายอื่น/);
  assert.deepEqual(attempts,[['19460','19461'],['19460'],['19461']]);
  assert.ok(!JSON.stringify(result).includes('abcdefgh'));
  const single=await Import.commit(pool,admin,{account_mode:'roster_only',students:[second]});
  assert.equal(single.count,0);
  assert.equal(single.items[0].status,'error');
 }finally{Admin.unifiedImport=prev}
});
test('one transferred student with same-day attendance does not block classmates in the same import file',async()=>{
 const prev=Admin.unifiedImport,attempts=[];
 Admin.unifiedImport=async(_p,_u,opts)=>{
  attempts.push(opts.items.map(x=>x.student_no));
  if(opts.items.some(x=>x.student_no==='19461'))
   throw Object.assign(new Error('transfer blocked'),{code:'import_transfer_attendance_today',status:409});
  return {count:opts.items.length,entries:opts.items.map(x=>({source_row:x.source_row,created:false}))};
 };
 try{
  const first=row(),second={...row(19461),source_row:13,roll_no:2};
  const out=await Import.commit({},admin,{account_mode:'roster_only',students:[first,second]});
  assert.equal(out.count,1);
  assert.deepEqual(out.items.map(x=>x.status),['updated','error']);
  assert.match(out.items[1].message,/วันนี้มีการเช็กชื่อ/);
  assert.deepEqual(attempts,[['19460','19461'],['19460'],['19461']]);
  assert.ok(!JSON.stringify(out).includes('abcdefgh'));
 }finally{Admin.unifiedImport=prev}
});
test('broken enrollment history is reported per row rather than mistaken for a duplicate roll number',async()=>{
 const prev=Admin.unifiedImport;
 Admin.unifiedImport=async()=>{throw Object.assign(new Error('history mismatch'),{status:409,code:'import_enrollment_inconsistent'})};
 try{
  const result=await Import.commit({},admin,{account_mode:'roster_only',students:[row()]});
  assert.equal(result.count,0);
  assert.equal(result.items[0].status,'error');
  assert.match(result.items[0].message,/ประวัติการสังกัดห้อง/);
 }finally{Admin.unifiedImport=prev}
});
test('unrelated 409 is not masked as a duplicate slot',async()=>{
 const prev=Admin.unifiedImport;
 Admin.unifiedImport=async()=>{throw Object.assign(new Error('conflict'),{
  code:'student_link_conflict',status:409
 })};
 try{
  await assert.rejects(()=>Import.commit({},admin,{
   account_mode:'roster_only',students:[row()]
  }),{code:'student_link_conflict'});
 }finally{Admin.unifiedImport=prev}
});
test('original XLSX/CSV UI serves efficient 200-preview / 20-commit under live mode, without modifying source',()=>{
 const output={};
 preview({method:'GET'},{
  writeHead(status,headers){output.status=status;output.headers=headers},
  end(bytes){output.text=String(bytes)}
 },{pathname:'/original-ui/unified-import.js'},config({
  RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',RD_APP_SECRET:'x'.repeat(64),
  RD_DB_NAME:'ratsadaa_rebuild_lab',RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',
  RD_OPERATION_MODE:'live',RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1'
 }),()=>({'Content-Security-Policy':"script-src 'self'"}),()=>{throw Error('not found')});
 assert.equal(output.status,200);
 assert.match(output.text,/ROSTER_PREVIEW_CHUNK=200/);
 assert.match(output.text,/ROSTER_COMMIT_CHUNK=20/);
 assert.match(output.text,/values\.password\.length<8\|\|values\.password\.length>128/);
 assert.match(output.text,/Password ต้องยาว 8–128 ตัว/);
 assert.doesNotMatch(output.text,/Password ต้องยาว 4–128 ตัว/);
 assert.match(output.text,/values\.student_no\.length>32/);
 assert.doesNotMatch(output.text,/values\.student_no\.length>40/);
 assert.match(output.text,/ตรวจสอบการเชื่อมต่อ MariaDB/);
 assert.doesNotMatch(output.text,/Worker Free/);
});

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
  row(),{...row(19461),source_row:13}
 ]});
 assert.deepEqual(res.items.map(x=>x.status),['update','ready']);
 assert.equal(res.items[0].source_row,12);
 assert.equal(d.calls.length,1);
 assert.deepEqual(d.calls[0].params,['19460','19461']);
 assert.ok(!JSON.stringify(res).includes('abcdefgh'));
 await assert.rejects(()=>Import.preview(d,teacher,{account_mode:'roster_only',students:[row()]}),{code:'forbidden'});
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
   students:[row(),{...row(19461),source_row:13}]});
  assert.equal(res.count,2);
  assert.deepEqual(res.items.map(x=>x.status),['imported','updated']);
  assert.equal(captured.data.update,true);
  assert.equal(captured.data.items[0].student_password,'abcdefgh');
  assert.ok(!JSON.stringify(res).includes('abcdefgh'));
  await assert.rejects(()=>Import.commit(p,admin,{account_mode:'roster_only',
   students:Array.from({length:21},(_,i)=>row(20000+i))}),{code:'invalid_import_batch'});
 }finally{Admin.unifiedImport=prior}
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
 assert.match(output.text,/ตรวจสอบการเชื่อมต่อ MariaDB/);
 assert.doesNotMatch(output.text,/Worker Free/);
});

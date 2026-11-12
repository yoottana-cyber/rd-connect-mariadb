'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Import=require('../src/legacy-unified-import-live.cjs');
const Admin=require('../src/admin.cjs');
const admin={id:1,role:'admin'};
const row=(n,roll,username)=>({
 classroom:'ม.3/8',roll_no:roll,student_no:String(n),
 full_name:'นักเรียน ทดสอบ '+n,username,password:'password123',source_row:roll
});
test('duplicate student numbers in one commit are rejected before any database call',async()=>{
 const old=Admin.unifiedImport;let calls=0;
 Admin.unifiedImport=async()=>{calls++;throw Error('must not write')};
 try{
  await assert.rejects(
   ()=>Import.commit({},admin,{account_mode:'roster_only',
    students:[row(19460,1,'a19460'),row(19460,2,'a19460')]}),
   {status:409,code:'duplicate_import_student_no'});
  assert.equal(calls,0);
 }finally{Admin.unifiedImport=old}
});
test('duplicate usernames for different student IDs are rejected before any DB call',async()=>{
 const old=Admin.unifiedImport;let calls=0;
 Admin.unifiedImport=async()=>{calls++;throw Error('must not write')};
 try{
  await assert.rejects(
   ()=>Import.commit({},admin,{account_mode:'with_accounts',
    students:[row(19460,1,'same-user'),row(19461,2,'same-user')]}),
   {status:409,code:'duplicate_import_username'});
  assert.equal(calls,0);
 }finally{Admin.unifiedImport=old}
});
test('same student may legitimately be imported again in a separate commit request',async()=>{
 const old=Admin.unifiedImport;let calls=0;
 Admin.unifiedImport=async(_p,_u,input)=>{
  calls++;
  return {count:input.items.length,entries:input.items.map(x=>({
   source_row:x.source_row,created:false
  }))};
 };
 try{
  const input={account_mode:'with_accounts',students:[row(19460,1,'a19460')]};
  const first=await Import.commit({},admin,input);
  const second=await Import.commit({},admin,input);
  assert.equal(first.items[0].status,'updated');
  assert.equal(second.items[0].status,'updated');
  assert.equal(calls,2);
 }finally{Admin.unifiedImport=old}
});

test('Preview shows duplicate username errors on both rows before any data writes',async()=>{
 const queries=[];
 const db={execute:async(sql)=>{queries.push(sql);throw Error('SQL should not run for duplicate preview items')}};
 const data={account_mode:'with_accounts',students:[
  row(19460,1,'same-username'),row(19461,2,'same-username')]};
 const result=await Import.preview(db,admin,data);
 assert.deepEqual(result.items.map(x=>x.status),['error','error']);
 assert.ok(result.items.every(x=>/Username ซ้ำ/.test(x.message)));
 assert.equal(queries.length,0);
});
test('Preview treats case-only student ID differences as same pupil',async()=>{
 const db={execute:async()=>{throw Error('SQL should not run for duplicate preview items')}};
 const result=await Import.preview(db,admin,{account_mode:'roster_only',students:[
  {...row(19460,1,''),student_no:'AbC19460'},
  {...row(19461,2,''),student_no:'abc19460'}]});
 assert.deepEqual(result.items.map(x=>x.status),['error','error']);
 assert.ok(result.items.every(x=>/เลขประจำตัวนักเรียนซ้ำ/.test(x.message)));
});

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

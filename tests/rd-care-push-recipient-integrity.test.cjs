'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Service=require('../src/service.cjs');
const Delivery=require('../src/legacy-push-delivery-live.cjs');

test('student/guardian Push recipient query excludes inactive or incorrectly typed linked accounts',async()=>{
 const calls=[];
 const db={async execute(sql,args=[]){
  calls.push({sql,args});
  if(sql.startsWith('SELECT sl.account_id AS id FROM student_account_links')){
   assert.match(sql,/a\.active=1 AND a\.role='student'/);
   assert.match(sql,/a\.active=1 AND a\.role='guardian'/);
   assert.match(sql,/UNION SELECT gl.guardian_id AS id/);
   assert.deepEqual(args,['17','17']);
   return [[{id:8},{id:9}]];
  }
  if(sql.startsWith('INSERT INTO notification_outbox(')){
   assert.match(sql,/school_push_/);
   return [{affectedRows:1}];
  }
  throw Error('unexpected SQL '+sql);
 }};
 await Service.notifyStudent(db,17,'truancy','หนีเรียน','แจ้งเหตุจากโรงเรียน');
 const sends=calls.filter(x=>x.sql.startsWith('INSERT INTO notification_outbox'));
 assert.equal(sends.length,2);
 assert.deepEqual(sends.map(x=>x.args[0]),[8,9]);
 assert.ok(sends.every(x=>x.args[1]==='truancy'));
 assert.ok(sends.every(x=>x.args[5]==='school_push_truancy'));
});
test('unrecognized role or missing account in dispatch prevents any provider call',async()=>{
 const calls=[],job={id:17,recipient_id:22,event_key:'truancy',recipient_role:null};
 const previous=require('../src/legacy-notification-policy-live.cjs').isEnabled;
 // A role-less job must be rejected before consulting school policy or devices.
 const db={async execute(sql,args){calls.push({sql,args});return [{affectedRows:1}]}};
 try{
  const result=await Delivery.processJob(db,job,async()=>{throw Error('must never send')});
  assert.equal(result.reason,'recipient_role_unverified');
  assert.equal(result.skipped,true);
  assert.equal(calls.some(x=>x.sql.startsWith("UPDATE notification_outbox SET state='failed'")),true);
 }finally{void previous}
});

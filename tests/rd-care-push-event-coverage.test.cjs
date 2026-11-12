'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const S=require('../src/service.cjs');

test('advisor Push uses distinct ACTIVE staff accounts rather than dangling adviser IDs',async()=>{
 for(const room of [null,45]){
  const calls=[],db={async execute(sql,args=[]){
   calls.push({sql,args});
   if(sql.startsWith('SELECT DISTINCT a.teacher_id FROM classroom_advisors'))
    return [[{teacher_id:7},{teacher_id:8}]];
   if(sql.startsWith('INSERT INTO notification_outbox('))
    return [{affectedRows:1}];
   throw Error('unexpected query: '+sql);
  }};
  await S.notifyAdvisors(db,17,'truancy','แจ้งหนีเรียนรายคาบ','ตรวจสอบรายการ',room);
  const lookup=calls.find(x=>x.sql.startsWith('SELECT DISTINCT a.teacher_id FROM classroom_advisors'));
  assert.ok(lookup);
  assert.match(lookup.sql,/JOIN accounts t ON t\.id=a\.teacher_id AND t\.active=1/);
  assert.match(lookup.sql,/t\.role IN \('admin','teacher','affairs'\)/);
  assert.match(lookup.sql,/SELECT DISTINCT a\.teacher_id/);
  assert.equal(String(lookup.args[0]),String(room??17));
  const queued=calls.filter(x=>x.sql.startsWith('INSERT INTO notification_outbox('));
  assert.equal(queued.length,2);
  assert.deepEqual(queued.map(x=>x.args[0]),[7,8]);
  assert.ok(queued.every(x=>x.args[1]==='truancy'&&x.args[5]==='school_push_truancy'));
  assert.ok(queued.every(x=>x.args[4]==='/'));
 }
});
test('late QR queues advisers with same active-role-safe lookup, and has a duplicate guard',()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../src/service.cjs'),'utf8');
 const beginning=source.indexOf('async function lateSelf(');
 const end=source.indexOf('async function lateQueue(',beginning);
 assert.ok(beginning>0&&end>beginning);
 const late=source.slice(beginning,end);
 assert.match(late,/SELECT id,state FROM late_records WHERE student_id=\? AND school_date=\? FOR UPDATE/);
 assert.match(late,/if\(existing\)\{/);
 assert.match(late,/existing\.state==='approved'/);
 assert.match(late,/throw C\.err\(409,'late_already_recorded'\)/);
 assert.match(late,/notifyStudent\(db,sid,'late'/);
 assert.match(late,/notifyAdvisors\(db,sid,'late'/);
 assert.doesNotMatch(late,/for\(const a of advisors\)await insertOutbox/);
});
test('existing score, period and daily event producers remain conditional on real mutations',()=>{
 const code=fs.readFileSync(path.resolve(__dirname,'../src/service.cjs'),'utf8');
 assert.match(code,/await notifyStudent\(db,sid,points>0\?'score':'behavior',points>0\?/);
 assert.match(code,/await notifyAdvisors\(db,sid,points>0\?'score':'behavior',points>0\?/);
 assert.match(code,/await notifyStudent\(db,sid,'score','แจ้งคะแนน'/);
 assert.match(code,/if\(priorDaily\?\.status!==e\.status\)/);
 assert.match(code,/if\(freshOrRestored&&!opts\.suppressNotifications\)/);
 assert.match(code,/if\(!shouldTruant&&prior&&!prior\.is_void\)/);
 assert.match(code,/await notifyStudent\(db,sid,'truancy','แก้ไขรายการหนีเรียน'/);
});
test('approved conduct bulk generates scoped notifications; unrelated adjustment stays notification-free',()=>{
 const score=fs.readFileSync(path.resolve(__dirname,'../src/legacy-score-bulk.cjs'),'utf8');
 const adjust=fs.readFileSync(path.resolve(__dirname,'../src/legacy-adjustment-lab.cjs'),'utf8');
 const server=fs.readFileSync(path.resolve(__dirname,'../src/server.cjs'),'utf8');
 assert.match(score,/S.notifyStudent\(db,sid,points>0\?'score':'behavior'/);
 assert.match(score,/S.notifyAdvisors\(db,sid,points>0\?'score':'behavior'/);
 assert.match(score,/delivery_not_confirmed/);
 assert.match(score,/SELECT payload_sha256,result_json FROM score_bulk_requests/);
 assert.match(adjust,/lab_push_disabled/);
 assert.doesNotMatch(adjust,/notifyStudent\(|INSERT INTO notification_outbox/);
 assert.match(adjust,/SELECT payload_sha256,result_json FROM score_bulk_requests/);
 assert.match(server,/!writeEnabled\(cfg,'score'\)/);
 assert.match(server,/!writeEnabled\(cfg,'adjust'\)/);
});

'use strict';
const t=require('node:test'),assert=require('node:assert/strict'),Module=require('node:module');
const old=Module._load;Module._load=function(r,p,m){if(r==='mysql2/promise')return {createPool(){throw Error('offline')}};return old.apply(this,arguments)};
const M=require('../src/attendance-monitor.cjs');Module._load=old;
const admin={id:1,role:'admin'},teacher={id:2,role:'teacher',affairs_duty:false};
const fake=handler=>{const queries=[];return {queries,async execute(sql,args=[]){queries.push({sql,args});return [await handler(sql,args)]}}};
const pool=handler=>{const events=[];const db={async beginTransaction(){events.push('begin')},async commit(){events.push('commit')},async rollback(){events.push('rollback')},release(){events.push('release')},async execute(sql,args=[]){events.push({sql,args});return [await handler(sql,args)]}};return {events,async getConnection(){return db}}};
t('teacher and guardian cannot administer attendance reminders',async()=>{
 const db=fake(()=>{throw Error('unexpected query')});
 for(const user of [teacher,{id:3,role:'guardian'},{id:4,role:'student'}]){
  await assert.rejects(()=>M.roomSummary(db,user,{date:'2026-11-03'}),/affairs_required/);
  await assert.rejects(()=>M.dayoffs(db,user),/affairs_required/);
 }
 assert.equal(db.queries.length,0);
});
t('temporary teacher affairs assignment permits oversight',()=>assert.doesNotThrow(()=>M.guard({...teacher,affairs_duty:true})));
t('schedule must use valid 24-hour time and non-empty weekday set',()=>{
 assert.equal(M.timeValue('08:30'),'08:30');assert.throws(()=>M.timeValue('24:00'));assert.throws(()=>M.timeValue('8:30'));
 assert.deepEqual(M.weekdays([5,2,1]),[1,2,5]);assert.throws(()=>M.weekdays([]));assert.throws(()=>M.weekdays([1,1]));assert.throws(()=>M.weekdays([0,7]));
});
t('default schedule is disabled Monday-Friday 08:30',()=>{
 assert.deepEqual(M.settingsParse([]),{enabled:false,time:'08:30',weekdays:[1,2,3,4,5]});
 assert.deepEqual(M.settingsParse([{setting_key:'school_reminder_enabled',setting_value:'1'}]),{enabled:true,time:'08:30',weekdays:[1,2,3,4,5]});
});
t('invalid scheduling input is rejected before database writes',async()=>{
 const p=pool(()=>{throw Error('unexpected query')});
 for(const config of [{enabled:'1',time:'08:30',weekdays:[1,2]},{enabled:true,time:'08:99',weekdays:[1,2]},{enabled:true,time:'08:30',weekdays:[1,1]}])await assert.rejects(()=>M.putSettings(p,admin,config));
 assert.equal(p.events.length,0);
});
t('queue rejects improper reminder kind and untrusted room identifiers without a query',async()=>{
 const p=pool(()=>{throw Error('unexpected query')});
 await assert.rejects(()=>M.queueRoom(p,{roomId:'1;DROP TABLE students',day:'2026-11-03',kind:'manual'}),/invalid_id/);
 await assert.rejects(()=>M.queueRoom(p,{roomId:1,day:'2026-11-03',kind:'other'}),/invalid_reminder_kind/);
 assert.equal(p.events.length,0);
});
t('queue is idempotent if already sent, no new notification',async()=>{
 const p=pool(sql=>sql.includes('FROM classrooms')?[{id:1,label:'ม.1/1'}]:sql.includes('school_non_attendance_days')?[]:sql.includes('attendance_reminder_runs')?[{id:1}]:[]);
 const result=await M.queueRoom(p,{actorId:1,roomId:1,day:'2026-11-03',kind:'manual'});
 assert.equal(result.reason,'already_sent');assert.equal(p.events.some(x=>x.sql?.includes('INSERT INTO notification_outbox')),false);
 assert.ok(p.events.includes('commit'));
});
t('queue skips a holiday, empty room, and completed check-in',async()=>{
 for(const mode of ['holiday','empty','complete']){
  const p=pool(sql=>sql.includes('FROM classrooms')?[{id:1,label:'ม.1/1'}]:sql.includes('school_non_attendance_days')?(mode==='holiday'?[{school_date:'2026-11-03'}]:[]):sql.includes('FROM attendance_reminder_runs')?[]:sql.includes('COUNT(s.id)')?[{total:mode==='empty'?0:20,checked:mode==='complete'?20:0}]:[]);
  const r=await M.queueRoom(p,{actorId:1,roomId:1,day:'2026-11-03',kind:'manual'});
  assert.equal(r.queued,0);assert.equal(p.events.some(x=>x.sql?.includes('INSERT INTO notification_outbox')),false);
 }
});
t('queue uses generic classroom message, one per advisor, not PII',async()=>{
 let insertId=10;const p=pool(sql=>sql.includes('FROM classrooms')?[{id:1,label:'ม.1/1'}]:sql.includes('school_non_attendance_days')?[]:sql.includes('FROM attendance_reminder_runs')?[]:sql.includes('COUNT(s.id)')?[{total:25,checked:13}]:sql.includes('FROM classroom_advisors')?[{teacher_id:2},{teacher_id:3}]:sql.startsWith('INSERT INTO attendance_reminder_runs')?{insertId:++insertId}:[]);
 const r=await M.queueRoom(p,{actorId:1,roomId:1,day:'2026-11-03',kind:'manual'});
 assert.equal(r.queued,2);assert.ok(p.events.includes('commit'));
 const out=p.events.filter(x=>x.sql?.includes('INSERT INTO notification_outbox'));assert.equal(out.length,2);
 assert.deepEqual(out.map(x=>x.args[0]),[2,3]);
 assert.ok(out.every(x=>x.args[1].includes('ม.1/1')&&!x.args[1].includes('นักเรียนตัวอย่าง')));
});
t('auto cron cannot enqueue when disabled or before scheduled time',async()=>{
 const p=fake(sql=>sql.includes('app_settings')?[]:[]);
 assert.equal((await M.automaticRun(p,{day:'2026-11-03',mins:600})).status,'disabled_or_non_school_weekday');
 const p2=fake(sql=>sql.includes('app_settings')?[{setting_key:'school_reminder_enabled',setting_value:'1'},{setting_key:'school_reminder_time',setting_value:'08:30'}]:[]);
 assert.equal((await M.automaticRun(p2,{day:'2026-11-03',mins:400})).status,'before_schedule');
});
t('wrong calendar date forbidden for manual reminder',async()=>{
 const p=pool(()=>{throw Error('unexpected query')});
 await assert.rejects(()=>M.manualReminder(p,admin,{classroom_id:1,date:'2000-01-01'}),/current_day_only/);
 assert.equal(p.events.length,0);
});

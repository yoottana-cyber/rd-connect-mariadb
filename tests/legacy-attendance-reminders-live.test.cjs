'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../src/core.cjs'),D=require('../src/database.cjs');
const R=require('../src/legacy-attendance-reminders.cjs');
const O=require('../src/operations.cjs'),Policy=require('../src/legacy-notification-policy-live.cjs');
const Push=require('../src/legacy-push-delivery-live.cjs');
const teacher={id:8,role:'teacher'},affairs={id:9,role:'affairs'},admin={id:1,role:'admin'};
function rig(){
 const calls=[],markers=new Map(),settings=new Map();
 let subscriptions=[{id:11},{id:12}],students=33,checked=18,id=100,commits=0,rollbacks=0,jobState='queued';
 const old={one:D.one,rows:D.rows,log:D.log,policy:Policy.isEnabled,overview:O.attendanceOverview};
 let policy=true;
 const fakeDb={
  beginTransaction:async()=>{calls.push('BEGIN')},
  commit:async()=>{calls.push('COMMIT');commits++},
  rollback:async()=>{calls.push('ROLLBACK');rollbacks++},
  release:()=>{calls.push('RELEASE')},
  async execute(sql,args=[]){
   calls.push({sql,args});
   if(sql.startsWith('INSERT IGNORE INTO app_settings')){
    if(markers.has(args[0]))return [{affectedRows:0}];
    markers.set(args[0],args[1]);return [{affectedRows:1}];
   }
   if(sql.startsWith('UPDATE app_settings SET setting_value=')){
    markers.set(args[1],args[0]);return [{affectedRows:1}];
   }
   if(sql.startsWith('INSERT INTO notification_outbox'))return [{insertId:++id}];
   if(sql.startsWith('INSERT INTO app_settings')){settings.set(args[0],args[1]);return [{affectedRows:1}]}
   if(sql.startsWith('DELETE FROM app_settings')){settings.delete(args[0]);return [{affectedRows:1}]}
   throw Error('Unexpected execute '+sql);
  }
 };
 const pool={getConnection:async()=>fakeDb};
 D.one=async(db,sql,args=[])=>{
  calls.push({one:sql,args});
  if(sql.startsWith('SELECT id FROM classrooms'))return {id:Number(args[0])};
  if(sql.startsWith('SELECT c.id,c.label'))return {id:Number(args[1]),label:'ม.1/2',students,checked};
  if(sql.startsWith('SELECT setting_value FROM app_settings'))
   return settings.has(args[0])?{setting_value:settings.get(args[0])}:null;
  throw Error('Unexpected one '+sql);
 };
 D.rows=async(db,sql,args=[])=>{
  calls.push({rows:sql,args});
  if(sql.includes('SELECT DISTINCT a.id FROM classroom_advisors'))return subscriptions;
  if(sql.includes('setting_key IN (?,?,?)'))
   return [...settings].filter(([k])=>R.KEYS.includes(k)).map(([setting_key,setting_value])=>({setting_key,setting_value}));
  if(sql.includes('FROM app_settings WHERE setting_key LIKE ?')){
   const key=args[0];
   if(key.startsWith('school_attrem_%_'))return [...markers].map(([setting_key,setting_value])=>({setting_key,setting_value}));
   return [...settings].filter(([k])=>k.startsWith('school_attrem_day_')).map(([setting_key,setting_value])=>({setting_key,setting_value}));
  }
  if(sql.includes('FROM notification_outbox WHERE id IN'))
   return [...markers.values()].flatMap(v=>String(v).split(',').filter(x=>/^\d+$/.test(x)).map(x=>({id:Number(x),state:jobState})));
  if(sql.includes('COUNT(ps.id) AS devices'))return subscriptions.map(x=>({classroom_id:2,account_id:x.id,devices:1}));
  throw Error('Unexpected rows '+sql);
 };
 D.log=async(db,actor,action,type,entity)=>calls.push({log:action,actor,type,entity});
 Policy.isEnabled=async()=>policy;
 O.attendanceOverview=async()=>({items:[{id:2,label:'ม.1/2',total:students,checked,
  present:checked,late:0,absent:0,leave:0}]});
 return {pool,calls,settings,markers,get stats(){return {commits,rollbacks}},
  setRoom(count,done){students=count;checked=done},
  setSubscription(rows){subscriptions=rows},
  setPolicy(v){policy=v},
  setJobState(v){jobState=v},
  restore(){
   D.one=old.one;D.rows=old.rows;D.log=old.log;
   Policy.isEnabled=old.policy;O.attendanceOverview=old.overview;
  }};
}
test('school policy includes staff attendance reminder without revealing student details to Push provider',()=>{
 assert.ok(Policy.EVENTS.some(e=>e.key==='attendance_reminder'));
 assert.ok(Push.ALLOWED.includes('attendance_reminder'));
 const payload=Push.payloadFor({recipient_role:'teacher',event_key:'attendance_reminder'});
 assert.equal(JSON.parse(payload).event_key,'attendance_reminder');
 assert.doesNotMatch(payload,/ม\.1\/2|student_id|full_name|school_date/);
});
test('student affairs and grade heads can also be advisers without account role change',()=>{
 const original=require('node:fs').readFileSync(require('node:path').resolve(__dirname,'../src/legacy-affairs-live.cjs'),'utf8');
 assert.match(original,/role IN \('teacher','affairs'\)/);
 assert.match(original,/function setHead/);
 assert.match(original,/function setAdvisor/);
});
test('manual reminder queues one outbox per consenting adviser, and a second click never duplicates',async()=>{
 const x=rig();
 try{
  const first=await R.manual(x.pool,affairs,{classroom_id:2});
  assert.equal(first.state,'queued');
  assert.equal(first.queued,2);
  assert.equal(first.advisors,2);
  assert.equal(x.calls.filter(c=>c.sql?.startsWith('INSERT INTO notification_outbox')).length,2);
  assert.equal(x.stats.commits,1);
  const second=await R.manual(x.pool,affairs,{classroom_id:2});
  assert.equal(second.state,'already_queued');
  assert.equal(x.calls.filter(c=>c.sql?.startsWith('INSERT INTO notification_outbox')).length,2);
  const markerKeys=[...x.markers.keys()];
  assert.equal(markerKeys.length,1);
  assert.match(markerKeys[0],/^school_attrem_m_\d{8}_2$/);
  const saved=await R.decorate({},affairs,{date:R.today(),items:[],reminders:[]});
  assert.equal(saved.reminders.length,1);
  assert.equal(saved.reminders[0].kind,'manual');
  assert.equal(saved.reminders[0].state,'queued');
  assert.equal(saved.setting.auto_enabled,false);
 }finally{x.restore()}
});
test('no reminder if room checked completely, holiday, no enrolled Push or school policy disabled',async()=>{
 const x=rig();
 try{
  x.setRoom(25,25);
  const complete=await R.manual(x.pool,admin,{classroom_id:2});
  assert.equal(complete.state,'not_needed');
  x.setRoom(25,20);
  x.settings.set('school_attrem_day_'+R.today(),'กิจกรรมของโรงเรียน');
  assert.equal((await R.manual(x.pool,admin,{classroom_id:2})).reason,'holiday');
  x.settings.delete('school_attrem_day_'+R.today());
  x.setSubscription([]);
  assert.equal((await R.manual(x.pool,admin,{classroom_id:2})).state,'no_subscription');
  x.setSubscription([{id:11}]);
  x.setPolicy(false);
  assert.equal((await R.manual(x.pool,admin,{classroom_id:2})).reason,'category_disabled');
  assert.equal(x.markers.size,0);
  assert.equal(x.calls.filter(c=>c.sql?.startsWith('INSERT INTO notification_outbox')).length,0);
 }finally{x.restore()}
});
test('auto scheduler remains opt-in, Bangkok weekday/time aware, live DB scoped and deduplicated',async()=>{
 const x=rig(),live={RD_OPERATION_MODE:'live',RD_DB_NAME:'ratsadaa_rebuild_lab'};
 // CI can run before the morning reminder threshold in Bangkok.
 const realClock=C.bkkNow,stableDay=realClock().day;
 C.bkkNow=()=>({...realClock(),day:stableDay,mins:12*60});
 try{
  assert.equal((await R.auto(x.pool,{...live,RD_OPERATION_MODE:'lab'})).skipped,true);
  assert.equal((await R.auto(x.pool,live)).skipped,true,'default must not send');
  const weekday=C.weekday(R.today());
  x.settings.set('school_attrem_enabled','1');
  x.settings.set('school_attrem_time','06:00');
  x.settings.set('school_attrem_weekdays',String(weekday));
  const first=await R.auto(x.pool,live);
  assert.equal(first.skipped,false);
  assert.equal(first.queued,2);
  assert.equal((await R.auto(x.pool,live)).queued,0);
  assert.equal([...x.markers.keys()].length,1);
  assert.match([...x.markers.keys()][0],/^school_attrem_a_\d{8}_2$/);
 }finally{x.restore();C.bkkNow=realClock}
});
test('staff and portal users cannot change reminder settings, holidays or send manually',async()=>{
 for(const u of [teacher,{id:4,role:'student'},{id:5,role:'guardian'}]){
  await assert.rejects(()=>R.manual(null,u,{classroom_id:2}),{code:'forbidden'});
  await assert.rejects(()=>R.saveSettings(null,u,{auto_enabled:true,reminder_time:'08:30',weekdays:[1,2,3,4,5]}),{code:'forbidden'});
  await assert.rejects(()=>R.saveDay(null,u,{date:R.today(),label:'Holiday'}),{code:'forbidden'});
 }
 assert.throws(()=>R.validateSettings({auto_enabled:true,reminder_time:'08:15',weekdays:[]}));
 assert.throws(()=>R.validateSettings({auto_enabled:true,reminder_time:'22:15',weekdays:[1]}));
 assert.throws(()=>R.validateSettings({auto_enabled:true,reminder_time:'08:30',weekdays:[1,1]}));
 const ok=R.validateSettings({auto_enabled:true,reminder_time:'08:30',weekdays:[5,1,2]});
 assert.equal(ok.weekdays,'1,2,5');
});
test('manual room/date marker uniqueness does not depend on process memory or Push recipient IDs',()=>{
 const k=R.marker('manual',R.today(),2);
 const auto=R.marker('auto',R.today(),2);
 assert.notEqual(k,auto);
 assert.equal(k,R.marker('manual',R.today(),'2'));
 assert.ok(k.length<=80);
});


test('reminder status counts rooms with and without subscribed advisers',async()=>{
 const x=rig();
 try{
  let report=await R.status({},affairs,{});
  assert.equal(report.incomplete_rooms,1);
  assert.equal(report.pending_rooms,1);
  assert.equal(report.opted_in_advisors,2);
  assert.equal(report.no_subscription_rooms,0);
  x.setSubscription([]);
  report=await R.status({},affairs,{});
  assert.equal(report.opted_in_advisors,0);
  assert.equal(report.no_subscription_rooms,1);
 }finally{x.restore()}
});
test('auto status uses provider-accepted outbox evidence instead of claiming delivery prematurely',async()=>{
 const x=rig(),live={RD_OPERATION_MODE:'live',RD_DB_NAME:'ratsadaa_rebuild_lab'};
 // CI can run before the morning reminder threshold in Bangkok.
 const realClock=C.bkkNow,stableDay=realClock().day;
 C.bkkNow=()=>({...realClock(),day:stableDay,mins:12*60});
 try{
  x.settings.set('school_attrem_enabled','1');
  x.settings.set('school_attrem_time','06:00');
  x.settings.set('school_attrem_weekdays',String(C.weekday(R.today())));
  assert.equal((await R.auto(x.pool,live)).queued,2);
  let report=await R.status({},affairs,live);
  assert.equal(report.attempted_rooms,1);
  assert.equal(report.delivered_rooms,0,'queued does not equal provider acceptance');
  x.setJobState('sent');
  report=await R.status({},affairs,live);
  assert.equal(report.delivered_rooms,1,'at least one adviser provider request accepted');
  assert.equal(report.failed_rooms,0);
  x.setJobState('failed');
  report=await R.status({},affairs,live);
  assert.equal(report.delivered_rooms,0);
  assert.equal(report.failed_rooms,1);
 }finally{x.restore();C.bkkNow=realClock}
});

test('worker shows a generic school reminder title with no student details',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const source=fs.readFileSync(path.resolve(__dirname,'../public/sw.js'),'utf8');
 assert.match(source,/attendance_reminder:'เตือนครูที่ปรึกษาเช็คชื่อรายวัน'/);
 assert.match(source,/const safe=data\?\.kind==='school_notice'/);
 assert.match(source,/'มีข้อมูลใหม่ในระบบการดูแลช่วยเหลือนักเรียน กรุณาเข้าสู่ระบบเพื่อตรวจสอบ'/);
 assert.doesNotMatch(source,/String\(data\.body/);
});

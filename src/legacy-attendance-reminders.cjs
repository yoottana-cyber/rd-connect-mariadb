'use strict';
// Adviser attendance nudges via the EXISTING MariaDB Push outbox.
// No password, student name or attendance details enter the Push payload.
// One automatic and one manual attempt at most per active room per Bangkok day.
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
const O=require('./operations.cjs'),Policy=require('./legacy-notification-policy-live.cjs');
const EVENT='attendance_reminder';
const KEYS=['school_attrem_enabled','school_attrem_time','school_attrem_weekdays'];
const DAY_PREFIX='school_attrem_day_';
const defaults=Object.freeze({auto_enabled:false,reminder_time:'08:15',weekdays:'1,2,3,4,5'});
function assertAffairs(u){S.deny(['admin','affairs'],u)}
function today(){return C.bkkNow().day}
function clock(){
 const min=C.bkkNow().mins;
 return String(Math.floor(min/60)).padStart(2,'0')+':'+String(min%60).padStart(2,'0');
}
function dateKey(v){return DAY_PREFIX+C.ymd(v)}
function marker(kind,date,room){
 return 'school_attrem_'+(kind==='auto'?'a':'m')+'_'+date.replace(/-/g,'')+'_'+C.id(room);
}
async function readSettings(db){
 const rows=await D.rows(db,'SELECT setting_key,setting_value FROM app_settings WHERE setting_key IN (?,?,?)',KEYS);
 const map=new Map(rows.map(x=>[x.setting_key,String(x.setting_value)]));
 const time=map.get(KEYS[1])||defaults.reminder_time;
 const days=map.get(KEYS[2])||defaults.weekdays;
 return {auto_enabled:map.get(KEYS[0])==='1',reminder_time:/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)?time:defaults.reminder_time,
  weekdays:/^[1-7](,[1-7]){0,6}$/.test(days)?days:defaults.weekdays};
}
function validateSettings(body){
 if(!body||Array.isArray(body)||typeof body!=='object'||
   Object.keys(body).sort().join(',')!=='auto_enabled,reminder_time,weekdays'||
   typeof body.auto_enabled!=='boolean'||
   typeof body.reminder_time!=='string'||
   !/^(?:0[6-9]|1[0-8]):[0-5]\d$/.test(body.reminder_time)||
   !Array.isArray(body.weekdays)||body.weekdays.length<1||body.weekdays.length>7)
  throw C.err(400,'invalid_attendance_reminder_settings');
 const days=[...new Set(body.weekdays.map(Number))].sort((a,b)=>a-b);
 if(days.length!==body.weekdays.length||days.some(x=>!Number.isInteger(x)||x<1||x>7))
  throw C.err(400,'invalid_reminder_weekdays');
 return {auto_enabled:body.auto_enabled,reminder_time:body.reminder_time,weekdays:days.join(',')};
}
async function saveSettings(pool,u,body){
 assertAffairs(u);
 const cfg=validateSettings(body);
 return D.tx(pool,async db=>{
  for(const [key,value] of [[KEYS[0],cfg.auto_enabled?'1':'0'],
   [KEYS[1],cfg.reminder_time],[KEYS[2],cfg.weekdays]]){
   await db.execute('INSERT INTO app_settings(setting_key,setting_value) VALUES(?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)',[key,value]);
  }
  await D.log(db,u.id,'attendance_reminder_settings','app_settings',KEYS[0]);
  return {ok:true,setting:cfg};
 });
}
async function closedDays(db,u){
 assertAffairs(u);
 const records=await D.rows(db,'SELECT setting_key,setting_value FROM app_settings WHERE setting_key LIKE ? ORDER BY setting_key',
  [DAY_PREFIX+'%']);
 return {items:records.filter(x=>/^\d{4}-\d{2}-\d{2}$/.test(x.setting_key.slice(DAY_PREFIX.length)))
  .map(x=>({school_date:x.setting_key.slice(DAY_PREFIX.length),label:x.setting_value}))};
}
function validateDay(body,remove=false){
 if(!body||typeof body!=='object'||Array.isArray(body)||
  Object.keys(body).some(k=>!['date',...(remove?[]:['label'])].includes(k)))
  throw C.err(400,'invalid_non_school_day');
 const date=C.ymd(body.date);
 if(remove)return {date};
 const label=C.saneString(body.label,100);
 return {date,label};
}
async function saveDay(pool,u,body,remove=false){
 assertAffairs(u);
 const item=validateDay(body,remove),key=dateKey(item.date);
 return D.tx(pool,async db=>{
  if(remove)await db.execute('DELETE FROM app_settings WHERE setting_key=?',[key]);
  else await db.execute('INSERT INTO app_settings(setting_key,setting_value) VALUES(?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)',[key,item.label]);
  await D.log(db,u.id,remove?'non_school_day_removed':'non_school_day_set','app_settings',key);
  return {ok:true,date:item.date};
 });
}
async function isClosed(db,date){
 return !!await D.one(db,'SELECT setting_value FROM app_settings WHERE setting_key=?',[dateKey(date)]);
}
async function roomState(db,roomId,date){
 return D.one(db,[
  'SELECT c.id,c.label,COUNT(s.id) AS students,COUNT(d.id) AS checked',
  'FROM classrooms c LEFT JOIN students s ON s.classroom_id=c.id AND s.active=1',
  'LEFT JOIN daily_attendance d ON d.student_id=s.id AND d.school_date=?',
  'WHERE c.id=? AND c.active=1',
  'GROUP BY c.id,c.label'
 ].join(' '),[date,C.id(roomId)]);
}
async function eligibleRecipients(db,roomId){
 const rows=await D.rows(db,[
  'SELECT DISTINCT a.id FROM classroom_advisors ca',
  'JOIN accounts a ON a.id=ca.teacher_id AND a.active=1',
  "AND a.role IN ('teacher','affairs')",
  'JOIN push_subscriptions ps ON ps.account_id=a.id AND ps.active=1',
  'WHERE ca.classroom_id=? ORDER BY a.id'
 ].join(' '),[C.id(roomId)]);
 return rows.map(r=>C.id(r.id));
}
async function enqueue(pool,u,roomId,kind='manual',date=today()){
 if(kind!=='auto'&&kind!=='manual')throw C.err(400,'invalid_reminder_kind');
 if(kind==='manual')assertAffairs(u);
 const room=C.id(roomId),day=C.ymd(date);
 if(day!==today())throw C.err(400,'reminders_today_only');
 return D.tx(pool,async db=>{
  // Consistent with dailyWrite: serialize against a classroom check-in commit.
  const lock=await D.one(db,'SELECT id FROM classrooms WHERE id=? AND active=1 FOR UPDATE',[room]);
  if(!lock)throw C.err(404,'room_not_found');
  if(await isClosed(db,day))return {ok:true,state:'not_needed',reason:'holiday'};
  const state=await roomState(db,room,day);
  if(!state||Number(state.students)<1||
     Number(state.checked)>=Number(state.students))
   return {ok:true,state:'not_needed'};
  if(!await Policy.isEnabled(db,EVENT))
   return {ok:true,state:'failed',reason:'category_disabled'};
  const recipients=await eligibleRecipients(db,room);
  if(!recipients.length)return {ok:true,state:'no_subscription'};
  const key=marker(kind,day,room);
  const [insert]=await db.execute(
   'INSERT IGNORE INTO app_settings(setting_key,setting_value) VALUES(?,?)',
   [key,'queued']);
  if(Number(insert.affectedRows)!==1)
   return {ok:true,state:'already_queued',classroom_id:Number(room)};
  const ids=[];
  for(const recipient of recipients){
   const [result]=await db.execute(
    "INSERT INTO notification_outbox(recipient_id,event_key,title,body,url,state) VALUES(?,?,?,?,?,'queued')",
    [recipient,EVENT,'แจ้งเตือนครูที่ปรึกษา',
     'ห้อง '+String(state.label)+' ยังเช็คชื่อประจำวันที่ '+day+' ไม่ครบ',
     '/']);
   ids.push(Number(result.insertId));
  }
  // Marker and all adviser outbox jobs commit atomically. IDs identify the
  // queue rows for truthful provider status; they never contain personal data.
  await db.execute('UPDATE app_settings SET setting_value=? WHERE setting_key=?',[ids.join(','),key]);
  await D.log(db,kind==='manual'?u.id:null,'attendance_reminder_'+kind,'classrooms',room);
  return {ok:true,state:'queued',classroom_id:Number(room),
   advisors:recipients.length,queued:ids.length};
 });
}
async function manual(pool,u,body){
 assertAffairs(u);
 if(!body||Array.isArray(body)||typeof body!=='object'||
  Object.keys(body).length!==1||!Object.hasOwn(body,'classroom_id'))
  throw C.err(400,'invalid_reminder_request');
 return enqueue(pool,u,body.classroom_id,'manual');
}
async function markers(db,day){
 const pattern='school_attrem_%_'+day.replace(/-/g,'')+'_%';
 const all=await D.rows(db,'SELECT setting_key,setting_value FROM app_settings WHERE setting_key LIKE ?',[pattern]);
 const list=[];
 for(const row of all){
  const match=String(row.setting_key).match(/^school_attrem_([am])_(\d{8})_(\d+)$/);
  if(!match||match[2]!==day.replace(/-/g,''))continue;
  const ids=String(row.setting_value).split(',').map(Number)
   .filter(id=>Number.isSafeInteger(id)&&id>0);
  list.push({kind:match[1]==='m'?'manual':'auto',
   classroom_id:Number(match[3]),ids});
 }
 return list;
}
async function statuses(db,items){
 const ids=[...new Set(items.flatMap(x=>x.ids))];
 if(!ids.length)return new Map();
 const rows=await D.rows(db,
  'SELECT id,state FROM notification_outbox WHERE id IN ('+ids.map(()=>'?').join(',')+')',ids);
 return new Map(rows.map(x=>[Number(x.id),String(x.state)]));
}
async function decorate(db,u,result){
 assertAffairs(u);
 const day=String(result.date);
 const [setting,history]=await Promise.all([readSettings(db),markers(db,day)]);
 const jobs=await statuses(db,history),byRoom=new Map();
 for(const item of history){
  const states=item.ids.map(id=>jobs.get(id)).filter(Boolean);
  // Existing legacy UI uses a conservative queued state. A provider 'sent'
  // state is not proof that the phone displayed a notification.
  const state=states.length&&states.every(x=>x==='sent')?'queued':
   states.some(x=>x==='failed')?'failed':'queued';
  const prior=byRoom.get(item.classroom_id);
  if(!prior||item.kind==='manual')
   byRoom.set(item.classroom_id,{classroom_id:item.classroom_id,
    kind:item.kind,state,delivered:0});
 }
 return {...result,setting,reminders:[...byRoom.values()]};
}
async function status(db,u,env={}){
 assertAffairs(u);
 const day=today(),mins=C.bkkNow().mins;
 const [cfg,off,policy,overview,history]=await Promise.all([
  readSettings(db),isClosed(db,day),Policy.isEnabled(db,EVENT),
  O.attendanceOverview(db,u,day),markers(db,day)
 ]);
 const pending=overview.items.filter(x=>Number(x.total)>0&&Number(x.checked)<Number(x.total));
 const attempted=new Set(history.filter(x=>x.kind==='auto').map(x=>x.classroom_id));
 const eligible=pending.filter(x=>!attempted.has(Number(x.id)));
 const advisors=eligible.length?await D.rows(db,[
  'SELECT ca.classroom_id,a.id AS account_id,COUNT(ps.id) AS devices',
  'FROM classroom_advisors ca',
  "JOIN accounts a ON a.id=ca.teacher_id AND a.active=1 AND a.role IN ('teacher','affairs')",
  'LEFT JOIN push_subscriptions ps ON ps.account_id=a.id AND ps.active=1',
  'WHERE ca.classroom_id IN ('+eligible.map(()=>'?').join(',')+')',
  'GROUP BY ca.classroom_id,a.id'
 ].join(' '),eligible.map(x=>C.id(x.id))):[];
 const assignedRooms=new Set(advisors.map(x=>String(x.classroom_id)));
 const subscribedRooms=new Set(advisors.filter(x=>Number(x.devices)>0).map(x=>String(x.classroom_id)));
 const opted=new Set(advisors.filter(x=>Number(x.devices)>0).map(x=>String(x.account_id))).size;
 const attempts=history.filter(x=>x.kind==='auto');
 const states=await statuses(db,attempts);
 const deliveredRooms=attempts.filter(x=>x.ids.some(id=>states.get(id)==='sent')).length;
 const failedRooms=attempts.filter(x=>x.ids.length>0&&
  x.ids.every(id=>states.get(id)==='failed')).length;
 const dayAllowed=cfg.weekdays.split(',').map(Number).includes(C.weekday(day));
 let reason=!cfg.auto_enabled?'switch_off':!dayAllowed?'weekday_excluded':
  off?'holiday':!policy?'category_disabled':
  mins<Number(cfg.reminder_time.slice(0,2))*60+Number(cfg.reminder_time.slice(3))?'before_time':
  !pending.length?'no_incomplete_rooms':
  !eligible.length?'already_attempted':!assignedRooms.size?'no_assigned_advisors':!opted?'no_subscriptions':'ready';
 return {today:day,clock:clock(),reason,incomplete_rooms:pending.length,
  pending_rooms:eligible.length,attempted_rooms:attempted.size,
  delivered_rooms:deliveredRooms,failed_rooms:failedRooms,
  no_subscription_rooms:eligible.filter(x=>!subscribedRooms.has(String(x.id))).length,
  opted_in_advisors:opted,auto_enabled:cfg.auto_enabled,
  // Queueing != provider acceptance. Detailed provider receipts belong in
  // the existing Push diagnostics rather than a fabricated tally.
  delivery_confirmed:false};
}
async function auto(pool,env=process.env){
 if(env.RD_OPERATION_MODE!=='live'||env.RD_DB_NAME!=='ratsadaa_rebuild_lab')
  return {skipped:true,reason:'live_push_not_confirmed'};
 const db=await pool.getConnection();
 let setting,off,policy;
 const day=today();
 try{[setting,off,policy]=await Promise.all([
  readSettings(db),isClosed(db,day),Policy.isEnabled(db,EVENT)
 ])}finally{db.release()}
 const threshold=Number(setting.reminder_time.slice(0,2))*60+Number(setting.reminder_time.slice(3));
 if(!setting.auto_enabled||off||!policy||
  !setting.weekdays.split(',').map(Number).includes(C.weekday(day))||
  C.bkkNow().mins<threshold)
  return {skipped:true,reason:'schedule_or_policy'};
 const connection=await pool.getConnection();
 let rooms;
 try{
  const result=await O.attendanceOverview(connection,{role:'admin'},day);
  rooms=result.items.filter(x=>Number(x.total)>0&&Number(x.checked)<Number(x.total))
   .slice(0,100).map(x=>x.id);
 }finally{connection.release()}
 let queued=0;
 for(const room of rooms){
  const result=await enqueue(pool,{role:'admin'},room,'auto',day);
  if(result.state==='queued')queued+=result.queued;
 }
 return {skipped:false,checked_rooms:rooms.length,queued};
}
module.exports={EVENT,KEYS,defaults,today,clock,marker,readSettings,validateSettings,
 saveSettings,closedDays,saveDay,isClosed,roomState,eligibleRecipients,enqueue,manual,
 markers,statuses,decorate,status,auto};

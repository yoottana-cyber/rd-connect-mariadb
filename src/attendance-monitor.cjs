'use strict';
// Room-level monitoring, idempotent reminder outbox, explicit admin-owned schedule.
const C=require('./core.cjs'),D=require('./database.cjs');
const R=require('./staff-duties.cjs');
const {one,rows,tx,log}=D;
const DAYOFF_TABLE='school_non_attendance_days';
const guard=u=>{if(!R.isAffairs(u))throw C.err(403,'affairs_required')};
function timeValue(value){if(typeof value!=='string'||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value))throw C.err(400,'invalid_time');return value}
function weekdays(values){if(!Array.isArray(values)||values.length>7||values.length<1||values.some(x=>!Number.isInteger(x)||x<1||x>7)||new Set(values).size!==values.length)throw C.err(400,'invalid_weekdays');return [...values].sort((a,b)=>a-b)}
function settingsParse(record){const map=Object.fromEntries(record.map(x=>[x.setting_key,String(x.setting_value)]));let days=[1,2,3,4,5];try{if(map.school_reminder_weekdays)days=weekdays(JSON.parse(map.school_reminder_weekdays))}catch{throw C.err(500,'invalid_saved_weekdays')}
 return {enabled:map.school_reminder_enabled==='1',time:timeValue(map.school_reminder_time||'08:30'),weekdays:days}}
async function settings(db,u){guard(u);return getSettings(db)}
async function getSettings(db){const rec=await rows(db,"SELECT setting_key,setting_value FROM app_settings WHERE setting_key IN ('school_reminder_enabled','school_reminder_time','school_reminder_weekdays')");return settingsParse(rec)}
async function putSettings(p,u,data){guard(u);if(typeof data?.enabled!=='boolean')throw C.err(400,'invalid_enabled');const time=timeValue(data.time),days=weekdays(data.weekdays);
 return tx(p,async db=>{for(const [key,val] of Object.entries({school_reminder_enabled:data.enabled?'1':'0',school_reminder_time:time,school_reminder_weekdays:JSON.stringify(days)}))await db.execute('INSERT INTO app_settings(setting_key,setting_value) VALUES(?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)',[key,val]);await log(db,u.id,'reminder_settings_saved','app_settings',0);return {ok:true}})}
async function dayoffs(db,u){guard(u);return {items:await rows(db,`SELECT DATE_FORMAT(school_date,'%Y-%m-%d') AS school_date,reason FROM ${DAYOFF_TABLE} WHERE school_date BETWEEN DATE_SUB(CURDATE(),INTERVAL 90 DAY) AND DATE_ADD(CURDATE(),INTERVAL 540 DAY) ORDER BY school_date`)}}
async function setDayoff(p,u,data){guard(u);const day=C.ymd(data?.date);if(typeof data?.remove!=='boolean')throw C.err(400,'invalid_operation');if(!data.remove)C.saneString(data.reason,180);
 return tx(p,async db=>{if(data.remove)await db.execute(`DELETE FROM ${DAYOFF_TABLE} WHERE school_date=?`,[day]);else await db.execute(`INSERT INTO ${DAYOFF_TABLE}(school_date,reason,created_by) VALUES(?,?,?) ON DUPLICATE KEY UPDATE reason=VALUES(reason),created_by=VALUES(created_by)`,[day,data.reason.trim(),u.id]);await log(db,u.id,data.remove?'school_dayoff_removed':'school_dayoff_added','school_non_attendance_days',day);return {ok:true}})}
async function roomSummary(db,u,query={}){guard(u);const day=C.ymd(query.date||C.bkkNow().day);const rooms=await rows(db,`SELECT c.id,c.grade,c.room,c.label,COUNT(s.id) AS total,COUNT(d.id) AS checked,
 (SELECT COUNT(*) FROM classroom_advisors ca JOIN accounts a ON a.id=ca.teacher_id AND a.active=1 WHERE ca.classroom_id=c.id) AS advisors,
 (SELECT COUNT(*) FROM attendance_reminder_runs m WHERE m.classroom_id=c.id AND m.school_date=? AND m.reminder_kind='manual') AS manual_sent,
 (SELECT COUNT(*) FROM attendance_reminder_runs m WHERE m.classroom_id=c.id AND m.school_date=? AND m.reminder_kind='automatic') AS auto_sent
 FROM classrooms c LEFT JOIN students s ON s.classroom_id=c.id AND s.active=1
 LEFT JOIN daily_attendance d ON d.student_id=s.id AND d.school_date=?
 WHERE c.active=1 GROUP BY c.id,c.grade,c.room,c.label ORDER BY c.grade,c.room`,[day,day,day]);
 return {day,items:rooms.map(x=>({id:x.id,label:x.label,grade:x.grade,total:Number(x.total),checked:Number(x.checked),pending:Math.max(0,Number(x.total)-Number(x.checked)),advisors:Number(x.advisors),manual_sent:Boolean(Number(x.manual_sent)),auto_sent:Boolean(Number(x.auto_sent))}))};
}
// Locking the parent classroom row serializes concurrent manual/auto requests per room.
// Reminder payload intentionally contains NO student name, score, or identifier.
async function queueRoom(pool,{actorId=null,roomId,day,kind}){
 const id=C.id(roomId),date=C.ymd(day);
 if(!['manual','automatic'].includes(kind))throw C.err(400,'invalid_reminder_kind');
 return tx(pool,async db=>{
  const room=await one(db,'SELECT id,label FROM classrooms WHERE id=? AND active=1 FOR UPDATE',[id]);if(!room)throw C.err(404,'room_not_found');
  const holiday=await one(db,`SELECT school_date FROM ${DAYOFF_TABLE} WHERE school_date=?`,[date]);
  if(holiday)return {ok:true,queued:0,reason:'non_attendance_day'};
  const existing=await one(db,'SELECT id FROM attendance_reminder_runs WHERE classroom_id=? AND school_date=? AND reminder_kind=?',[id,date,kind]);
  if(existing)return {ok:true,queued:0,reason:'already_sent'};
  const attendance=await one(db,`SELECT COUNT(s.id) AS total,COUNT(d.id) AS checked FROM students s LEFT JOIN daily_attendance d ON d.student_id=s.id AND d.school_date=? WHERE s.classroom_id=? AND s.active=1`,[date,id]);
  if(!Number(attendance?.total)||Number(attendance.checked)>=Number(attendance.total))return {ok:true,queued:0,reason:'no_pending_students'};
  const people=await rows(db,"SELECT DISTINCT ca.teacher_id FROM classroom_advisors ca JOIN accounts a ON a.id=ca.teacher_id AND a.active=1 WHERE ca.classroom_id=?",[id]);
  if(!people.length)return {ok:true,queued:0,reason:'no_active_advisors'};
  const [result]=await db.execute('INSERT INTO attendance_reminder_runs(classroom_id,school_date,reminder_kind,triggered_by,recipient_count) VALUES(?,?,?,?,?)',[id,date,kind,actorId,people.length]);
  for(const item of people)await db.execute("INSERT INTO notification_outbox(recipient_id,event_key,title,body,url) VALUES(?,'attendance_reminder','ตรวจสอบการเช็คชื่อรายวัน',?,'/')",[item.teacher_id,`กรุณาตรวจสอบการเช็คชื่อห้อง ${room.label} วันที่ ${date}`]);
  await log(db,actorId,'daily_attendance_reminder_queued','attendance_reminder_runs',result.insertId);
  return {ok:true,queued:people.length,reason:'queued'};
 });
}
async function manualReminder(pool,u,data){guard(u);const date=C.ymd(data?.date);
 if(date!==C.bkkNow().day)throw C.err(400,'current_day_only');
 return queueRoom(pool,{actorId:u.id,roomId:data.classroom_id,day:date,kind:'manual'})}
const weekday=day=>{const n=new Date(day+'T00:00:00.000Z').getUTCDay();return n===0?7:n};
async function automaticRun(p,now=C.bkkNow()){
 const s=await getSettings(p);if(!s.enabled||!s.weekdays.includes(weekday(now.day)))return {status:'disabled_or_non_school_weekday',processed:0};
 const start=Number(s.time.slice(0,2))*60+Number(s.time.slice(3));if(now.mins<start)return {status:'before_schedule',processed:0};
 const dayOff=await one(p,`SELECT school_date FROM ${DAYOFF_TABLE} WHERE school_date=?`,[now.day]);if(dayOff)return {status:'school_holiday',processed:0};
 // 8 per invocation. Cron may run every 5 min; unique key avoids a second queue per room/day.
 const report=await roomSummary(p,{id:0,role:'admin'},{date:now.day});let checked=0,queued=0;
 for(const room of report.items.filter(x=>x.pending>0&&x.advisors>0&&!x.auto_sent).slice(0,8)){
  const outcome=await queueRoom(p,{roomId:room.id,day:now.day,kind:'automatic'});checked++;
  queued+=outcome.queued;
 }
 return {status:'completed',rooms_checked:checked,queued,production:'NO_GO'};
}
module.exports={guard,timeValue,weekdays,settingsParse,settings,getSettings,putSettings,dayoffs,setDayoff,roomSummary,queueRoom,manualReminder,automaticRun,weekday};

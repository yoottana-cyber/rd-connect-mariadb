'use strict';
// LAB-only, read-only period schedule adapter. No mutation or push dispatch.
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
async function weekStatus(db,u,start){
 S.staff(u);
 const monday=C.ymd(start);
 if(C.weekday(monday)!==1)throw C.err(400,'invalid_week_start');
 const items=await D.rows(db,`SELECT p.timetable_id,p.school_date,
  COUNT(*) AS recorded,COALESCE(SUM(p.status='absent'),0) AS absent
  FROM period_attendance p JOIN timetables t ON t.id=p.timetable_id AND t.active=1
  WHERE t.teacher_id=? AND p.school_date>=? AND p.school_date<DATE_ADD(?,INTERVAL 7 DAY)
  GROUP BY p.timetable_id,p.school_date ORDER BY p.school_date,p.timetable_id`,
 [u.id,monday,monday]);
 return {items:items.map(x=>({timetable_id:Number(x.timetable_id),school_date:x.school_date instanceof Date?x.school_date.toISOString().slice(0,10):String(x.school_date).slice(0,10),
   recorded:Number(x.recorded),absent:Number(x.absent)}))};
}
async function clock(db,u){
 S.staff(u);
 const settingNames=['school_first_period_start_time','school_period_duration_minutes',
  'school_lunch_after_period','school_lunch_break_minutes','school_between_period_break_minutes'];
 const rows=await D.rows(db,`SELECT setting_key,setting_value FROM app_settings WHERE setting_key IN (?,?,?,?,?)`,settingNames);
 const values=Object.fromEntries(rows.map(x=>[x.setting_key,x.setting_value]));
 const time=/^([01]\d|2[0-3]):[0-5]\d$/.test(values.school_first_period_start_time||'')?
  values.school_first_period_start_time:'08:30';
 const duration=Number(values.school_period_duration_minutes);
 const number=(key,min,max,fallback)=>{const n=Number(values[key]);return values[key]!==undefined&&Number.isSafeInteger(n)&&n>=min&&n<=max?n:fallback};
 const after=number('school_lunch_after_period',0,9,0);
 const lunch=after?number('school_lunch_break_minutes',15,180,45):0;
 const between=number('school_between_period_break_minutes',0,30,0);
 return {first_period_start_time:time,period_duration_minutes:[40,45,50].includes(duration)?duration:50,
  lunch_after_period:after,lunch_break_minutes:lunch,between_period_break_minutes:between,
  lab_clock_defaults_used:settingNames.some(x=>values[x]===undefined)};
}
module.exports={weekStatus,clock};

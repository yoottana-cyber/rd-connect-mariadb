'use strict';
// Read-only weekly timetable summary for the original RD CONNECT calendar grid.
// Derived from the same currently-authorized timetable and period attendance.
// No migrations, no writes, no push notifications.
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
function monday(input){
 const day=C.ymd(input);
 const date=new Date(day+'T00:00:00Z');
 if(Number.isNaN(date.getTime()))throw C.err(400,'invalid_week');
 date.setUTCDate(date.getUTCDate()-((date.getUTCDay()+6)%7));
 return date.toISOString().slice(0,10);
}
function sunday(start){
 const date=new Date(start+'T00:00:00Z');
 date.setUTCDate(date.getUTCDate()+6);
 return date.toISOString().slice(0,10);
}
async function summary(db,u,input){
 const start=monday(input),end=sunday(start);
 const timetables=await S.timetableList(db,u);
 // Exact authorization comes from timetableList; no arbitrary timetable-id query.
 if(!timetables.length)return {start,end,items:[],total_lessons:0,scope:'authorized_timetables'};
 const ids=timetables.map(x=>x.id);
 if(ids.length>2500)throw C.err(409,'too_many_timetable_rows');
 const list=await D.rows(db,\`SELECT timetable_id,school_date,COUNT(*) AS recorded,
 COALESCE(SUM(status='present'),0) AS present,
 COALESCE(SUM(status='absent'),0) AS absent,
 COALESCE(SUM(status='leave'),0) AS absence_leave
 FROM period_attendance
 WHERE timetable_id IN (\${ids.map(()=>'?').join(',')}) AND school_date BETWEEN ? AND ?
 GROUP BY timetable_id,school_date\`,[...ids,start,end]);
 return {start,end,items:list.map(x=>({
  timetable_id:x.timetable_id,school_date:String(x.school_date).slice(0,10),
  recorded:Number(x.recorded),present:Number(x.present),absent:Number(x.absent),
  leave:Number(x.absence_leave)
 })),total_lessons:ids.length,scope:'authorized_timetables'};
}
module.exports={monday,sunday,summary};

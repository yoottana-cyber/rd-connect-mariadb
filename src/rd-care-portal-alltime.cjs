'use strict';
// School-wide lifetime metrics are computed only for the authenticated student.
// History endpoints retain their 90-day bounded detail window.
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
async function overview(db,u,studentId){
 S.deny(['student','guardian'],u);
 const sid=C.id(studentId);
 if(!await S.studentAllowed(db,u,sid))throw C.err(403,'student_link_required');
 const [dailyRows,periodRows,incidentRows]=await Promise.all([
  D.rows(db,'SELECT status,COUNT(*) AS total FROM daily_attendance WHERE student_id=? GROUP BY status',[sid]),
  D.rows(db,'SELECT COUNT(*) AS total FROM period_attendance WHERE student_id=?',[sid]),
  D.rows(db,"SELECT COUNT(*) AS total,"+
   "SUM(CASE WHEN source='truancy' THEN 1 ELSE 0 END) AS truancy,"+
   "SUM(CASE WHEN points_applied=0 THEN 1 ELSE 0 END) AS warnings "+
   "FROM behavior_incidents WHERE student_id=? AND is_void=0",[sid])
 ]);
 const daily={present:0,late:0,leave:0,absent:0,total:0};
 for(const row of dailyRows){
  const count=Math.max(0,Number(row.total)||0);
  daily.total+=count;
  if(Object.hasOwn(daily,row.status)&&row.status!=='total')daily[row.status]+=count;
 }
 const i=incidentRows[0]||{},p=periodRows[0]||{};
 const num=value=>Math.max(0,Number(value)||0);
 return {daily,period_records:num(p.total),
  incidents:{total:num(i.total),truancy:num(i.truancy),warnings:num(i.warnings)},
  scope:'all_recorded_dates',read_only:true};
}
module.exports={overview};

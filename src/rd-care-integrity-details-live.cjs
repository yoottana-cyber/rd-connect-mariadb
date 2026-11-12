'use strict';
// RD Care / Admin-only bounded, read-only integrity drilldown.
// Deliberately omit names, student numbers, free-text reasons and credentials.
const D=require('./database.cjs'),S=require('./service.cjs'),C=require('./core.cjs');
const MAX_ITEMS=50;
const DEFINITIONS=Object.freeze({
 truancy:{
  label:'หนีเรียนกับเช็กชื่อไม่สอดคล้อง',
  sql:[
   'SELECT b.id AS record_id,b.school_date,',
   "COALESCE(ct.label,cs.label) AS classroom_label,",
   "CASE WHEN p.student_id IS NULL THEN 'period_missing'",
   "WHEN p.status<>'absent' THEN 'period_status_mismatch'",
   "WHEN d.status='absent' THEN 'daily_absent_conflict'",
   "ELSE 'unknown_conflict' END AS issue",
   'FROM behavior_incidents b',
   'LEFT JOIN period_attendance p ON p.student_id=b.student_id',
   'AND p.timetable_id=b.timetable_id AND p.school_date=b.school_date',
   'LEFT JOIN daily_attendance d ON d.student_id=b.student_id AND d.school_date=b.school_date',
   'LEFT JOIN timetables t ON t.id=b.timetable_id',
   'LEFT JOIN classrooms ct ON ct.id=t.classroom_id',
   'LEFT JOIN students s ON s.id=b.student_id',
   'LEFT JOIN classrooms cs ON cs.id=s.classroom_id',
   "WHERE b.source='truancy' AND b.is_void=0",
   "AND (p.student_id IS NULL OR p.status<>'absent' OR d.status='absent')",
   'ORDER BY b.school_date DESC,b.id DESC LIMIT 51'
  ].join(' ')
 },
 ledger_orphans:{
  label:'รายการหักคะแนนที่ไม่มีเหตุการณ์ที่ถูกต้อง',
  sql:[
   'SELECT e.id AS record_id,COALESCE(b.school_date,DATE(e.created_at)) AS school_date,',
   'c.label AS classroom_label,',
   "CASE WHEN e.incident_id IS NULL THEN 'incident_missing'",
   "WHEN b.id IS NULL THEN 'incident_missing'",
   "WHEN b.is_void<>0 THEN 'incident_void'",
   "WHEN b.student_id<>e.student_id THEN 'student_mismatch'",
   "ELSE 'unknown_conflict' END AS issue",
   'FROM score_entries e',
   'LEFT JOIN behavior_incidents b ON b.id=e.incident_id',
   'LEFT JOIN students s ON s.id=e.student_id',
   'LEFT JOIN classrooms c ON c.id=s.classroom_id',
   "WHERE e.is_void=0 AND e.score_type='conduct'",
   'AND (e.incident_id IS NULL OR b.id IS NULL OR b.is_void<>0 OR b.student_id<>e.student_id)',
   'ORDER BY e.id DESC LIMIT 51'
  ].join(' ')
 },
 ledger_mismatch:{
  label:'เหตุการณ์กับคะแนนหักไม่ตรงกัน',
  sql:[
   'SELECT z.id AS record_id,z.school_date,c.label AS classroom_label,',
   "'incident_score_mismatch' AS issue",
   'FROM (SELECT b.id,b.student_id,b.school_date FROM behavior_incidents b',
   'LEFT JOIN score_entries e ON e.incident_id=b.id AND e.is_void=0',
   'WHERE b.is_void=0',
   'GROUP BY b.id,b.student_id,b.school_date,b.points_applied',
   "HAVING COALESCE(SUM(CASE WHEN e.score_type='conduct' THEN e.points ELSE 0 END),0)<>b.points_applied",
   "OR COALESCE(SUM(CASE WHEN e.score_type<>'conduct' THEN 1 ELSE 0 END),0)>0",
   ') z LEFT JOIN students s ON s.id=z.student_id',
   'LEFT JOIN classrooms c ON c.id=s.classroom_id',
   'ORDER BY z.school_date DESC,z.id DESC LIMIT 51'
  ].join(' ')
 },
 late:{
  label:'QR มาสายกับเช็กชื่อรายวันไม่ตรงกัน',
  sql:[
   "SELECT l.id AS record_id,l.school_date,c.label AS classroom_label,",
   "CASE WHEN d.id IS NULL THEN 'daily_missing'",
   "ELSE 'daily_not_late' END AS issue",
   'FROM late_records l',
   'LEFT JOIN daily_attendance d ON d.student_id=l.student_id AND d.school_date=l.school_date',
   'LEFT JOIN students s ON s.id=l.student_id',
   'LEFT JOIN classrooms c ON c.id=s.classroom_id',
   "WHERE l.state='approved' AND (d.id IS NULL OR d.status<>'late')",
   'ORDER BY l.school_date DESC,l.id DESC LIMIT 51'
  ].join(' ')
 },
 adjustment:{
  label:'ยอดปรับพฤติกรรมเกินคะแนนความผิด',
  sql:[
   "SELECT z.student_id AS record_id,NULL AS school_date,c.label AS classroom_label,",
   "'adjustment_exceeds_conduct' AS issue",
   'FROM (SELECT student_id FROM score_entries',
   "WHERE is_void=0 AND score_type IN ('conduct','adjustment')",
   'GROUP BY student_id',
   "HAVING SUM(CASE WHEN score_type='adjustment' THEN points ELSE 0 END)>",
   "SUM(CASE WHEN score_type='conduct' THEN points ELSE 0 END)) z",
   'LEFT JOIN students s ON s.id=z.student_id',
   'LEFT JOIN classrooms c ON c.id=s.classroom_id',
   'ORDER BY z.student_id ASC LIMIT 51'
  ].join(' ')
 }
});
function toDate(input){
 if(input==null)return null;
 const value=input instanceof Date?input.toISOString().slice(0,10):String(input).slice(0,10);
 return /^\d{4}-\d{2}-\d{2}$/.test(value)?value:null;
}
async function details(db,user,kind){
 S.admin(user); // verify before any SQL; no permission fallback
 if(typeof kind!=='string'||!Object.hasOwn(DEFINITIONS,kind))
  throw C.err(400,'invalid_integrity_kind');
 const definition=DEFINITIONS[kind];
 const rows=await D.rows(db,definition.sql);
 if(!Array.isArray(rows))throw C.err(503,'integrity_details_unavailable');
 const more=rows.length>MAX_ITEMS;
 const items=rows.slice(0,MAX_ITEMS).map(r=>{
  const id=String(r.record_id??'');
  if(!/^\d{1,20}$/.test(id)||!Number.isSafeInteger(Number(id))||Number(id)<1)
   throw C.err(503,'integrity_details_unavailable');
  return {
   reference_id:id,
   date:toDate(r.school_date),
   classroom:String(r.classroom_label||'ไม่ระบุห้อง').slice(0,80),
   issue:String(r.issue||'unknown_conflict').slice(0,50)
  };
 });
 return {ok:true,report:'RD_CARE_INTEGRITY_DETAILS_READ_ONLY_V1',
  read_only:true,scope:'admin_only',kind,title:definition.label,
  limit:MAX_ITEMS,more,items,
  note:'รหัสอ้างอิงเป็น ID ภายในระบบ ห้องเรียนจากข้อมูลปัจจุบันบางกรณี ไม่ใช่ข้อสรุปการแก้ไขหรือหลักฐานการส่ง Push'};
}
module.exports={details,DEFINITIONS,MAX_ITEMS,toDate};

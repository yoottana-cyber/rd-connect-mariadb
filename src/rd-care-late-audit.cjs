'use strict';
// Read-only, role-scoped correction trail from the existing audit_logs table.
// Uses the persistent QR row and student/date identity so cancelled marks
// remain visible even after the daily attendance row is removed.
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
const Stats=require('./rd-care-late-statistics.cjs');
const LIMIT=50;
const reasons={
 school_review:'ฝ่ายกิจการตรวจสอบ',
 wrong_scan:'สแกนผิดรายการ',
 incorrect_status:'บันทึกสถานะผิดพลาด',
 wrong_entry:'ครูบันทึกผิดรายการ'
};
const status={present:'มา',absent:'ขาด',leave:'ลา',late:'สาย',unmarked:'ยังไม่เช็กชื่อ'};
function readAction(v){
 const action=String(v||'');
 let m=action.match(/^late_qr_time_(\d{4})_to_(\d{4})_(school_review|incorrect_time)$/);
 if(m){
  const hhmm=x=>x.slice(0,2)+':'+x.slice(2);
  return {kind:'แก้เวลามาสาย',before:hhmm(m[1]),after:hhmm(m[2]),
   reason:m[3]==='incorrect_time'?'บันทึกเวลาผิด':reasons.school_review};
 }
 m=action.match(/^late_qr_corrected_(present|absent|leave)_(wrong_scan|incorrect_status|school_review)$/);
 if(m)return {kind:'แก้สถานะ QR',before:status.late,after:status[m[1]],reason:reasons[m[2]]};
 m=action.match(/^late_qr_cancelled_(admin|affairs)(?:_(wrong_scan|incorrect_status|school_review))?$/);
 if(m)return {kind:'ยกเลิก QR',before:status.late,after:status.unmarked,
  reason:m[2]?reasons[m[2]]:'ไม่ระบุ (ข้อมูลเดิม)'};
 m=action.match(/^manual_late_correct_(wrong_entry|incorrect_status|school_review)_to_(present|absent|leave)$/);
 if(m)return {kind:'แก้ไขรายการครู',before:status.late,after:status[m[2]],reason:reasons[m[1]]};
 m=action.match(/^manual_late_cancel_(wrong_entry|incorrect_status|school_review)$/);
 if(m)return {kind:'ยกเลิกรายการครู',before:status.late,after:status.unmarked,reason:reasons[m[1]]};
 if(action==='manual_late_corrected')return {
  kind:'แก้ไขรายการครู',before:status.late,after:'ไม่ระบุ (ข้อมูลเดิม)',reason:'ไม่ระบุ (ข้อมูลเดิม)'};
 if(action==='manual_late_unmarked')return {
  kind:'ยกเลิกรายการครู',before:status.late,after:status.unmarked,reason:'ไม่ระบุ (ข้อมูลเดิม)'};
 return null;
}
function auditSQL(filters){
 const like=filters.search?'%'+filters.search+'%':null;
 const qr=`SELECT al.id,al.action,al.entity_type,al.entity_id,
 DATE_FORMAT(al.created_at,'%Y-%m-%d %H:%i:%s') AS changed_at,
 COALESCE(a.display_name,'บัญชีที่ไม่ใช้งานแล้ว') AS actor,
 s.student_no,s.full_name,l.student_id,
 DATE_FORMAT(l.school_date,'%Y-%m-%d') AS school_date,
 COALESCE(c.label,'ไม่พบห้องเรียน') AS classroom_label
 FROM audit_logs al
 JOIN late_records l ON al.entity_type='late_records' AND al.entity_id=CAST(l.id AS CHAR)
 JOIN students s ON s.id=l.student_id
 LEFT JOIN student_enrollments e ON e.student_id=l.student_id
  AND e.start_date<=l.school_date AND (e.end_date IS NULL OR e.end_date>l.school_date)
 LEFT JOIN classrooms c ON c.id=e.classroom_id
 LEFT JOIN accounts a ON a.id=al.actor_id
 WHERE al.action LIKE 'late_qr_%' AND l.school_date BETWEEN ? AND ?`;
 const manual=`SELECT al.id,al.action,al.entity_type,al.entity_id,
 DATE_FORMAT(al.created_at,'%Y-%m-%d %H:%i:%s') AS changed_at,
 COALESCE(a.display_name,'บัญชีที่ไม่ใช้งานแล้ว') AS actor,
 s.student_no,s.full_name,s.id AS student_id,
 RIGHT(al.entity_id,10) AS school_date,
 COALESCE(c.label,'ไม่พบห้องเรียน') AS classroom_label
 FROM audit_logs al
 JOIN students s ON s.id=CAST(SUBSTRING_INDEX(al.entity_id,'_',1) AS UNSIGNED)
 LEFT JOIN student_enrollments e ON e.student_id=s.id
  AND e.start_date<=STR_TO_DATE(RIGHT(al.entity_id,10),'%Y-%m-%d')
  AND (e.end_date IS NULL OR e.end_date>STR_TO_DATE(RIGHT(al.entity_id,10),'%Y-%m-%d'))
 LEFT JOIN classrooms c ON c.id=e.classroom_id
 LEFT JOIN accounts a ON a.id=al.actor_id
 WHERE al.entity_type='student_late_day' AND al.action LIKE 'manual_late_%'
 AND RIGHT(al.entity_id,10) BETWEEN ? AND ?`;
 let room='',search='';
 const bind=[];
 if(filters.classroom_id){room=' AND e.classroom_id=?';bind.push(filters.classroom_id)}
 if(like){search=' AND (s.student_no LIKE ? OR s.full_name LIKE ?)';bind.push(like,like)}
 const args=[filters.from,filters.to,...bind,filters.from,filters.to,...bind];
 const sql='SELECT * FROM ('+qr+room+search+' UNION ALL '+manual+room+search+
  ') AS history ORDER BY changed_at DESC,id DESC LIMIT ? OFFSET ?';
 return {sql,args:[...args,LIMIT+1,filters.offset]};
}
async function history(db,u,query={}){
 S.deny(['admin','affairs'],u);
 if(!query||typeof query!=='object'||Array.isArray(query))
  throw C.err(400,'invalid_late_statistics_query');
 const f=await Stats.selection(db,query,C.bkkNow().day);
 const {sql,args}=auditSQL(f);
 const records=await D.rows(db,sql,args);
 const items=records.slice(0,LIMIT).flatMap(row=>{
  const action=readAction(row.action);
  if(!action)return [];
  return [{id:Number(row.id),student_id:String(row.student_id),
   student_no:String(row.student_no||''),full_name:String(row.full_name||''),
   school_date:String(row.school_date),classroom_label:String(row.classroom_label||''),
   actor:String(row.actor),changed_at:String(row.changed_at),
   source:row.entity_type==='late_records'?'qr':'manual',...action}];
 });
 return {ok:true,from:f.from,to:f.to,term:f.term,offset:f.offset,
  items,has_more:records.length>LIMIT,limit:LIMIT};
}
module.exports={history,auditSQL,readAction,LIMIT};

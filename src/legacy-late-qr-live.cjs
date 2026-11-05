'use strict';
// Enable the existing printed "gate" QR to work with the school MariaDB,
// without inventing request history or resetting daily attendance.
const C=require('./core.cjs'),D=require('./database.cjs'),
 S=require('./service.cjs'),QR=require('qrcode');
async function print(u,cfg,db){
 S.staff(u);
 const cutoff=db?await require('./legacy-school-settings-live.cjs').lateCutoff(db):'08:00';
 const url=cfg.publicUrl+'/?late_qr=gate';
 const svg=await QR.toString(url,{type:'svg',errorCorrectionLevel:'M',margin:3,width:400});
 return {url,svg,cutoff_time:cutoff,permanent:true};
}
async function queue(db,u,schoolDate){
 S.staff(u);
 const date=C.ymd(schoolDate||C.bkkNow().day);
 const isSchoolwide=u.role==='admin'||u.role==='affairs';
 const entries=await D.rows(db,`SELECT l.id AS auto_id,l.student_id,
  s.student_no,s.full_name,s.roll_no,c.label AS classroom_label,l.school_date,
  DATE_FORMAT(DATE_ADD(l.arrived_at,INTERVAL 7 HOUR),'%H:%i') AS arrived_at,
  l.state
  FROM late_records l
  JOIN students s ON s.id=l.student_id
  JOIN classrooms c ON c.id=s.classroom_id
  WHERE l.school_date=? AND l.state='approved'
    AND (?=1 OR EXISTS (SELECT 1 FROM classroom_advisors ca
      WHERE ca.classroom_id=s.classroom_id AND ca.teacher_id=?))
  ORDER BY l.arrived_at DESC,l.id DESC LIMIT 2001`,[date,isSchoolwide?1:0,u.id]);
 if(entries.length>2000)throw C.err(413,'late_queue_too_large');
 return {date,items:entries.map(row=>({
  id:Number(row.auto_id),auto_id:Number(row.auto_id),
  student_id:String(row.student_id),student_no:String(row.student_no),
  full_name:String(row.full_name),roll_no:Number(row.roll_no),
  classroom_label:String(row.classroom_label),school_date:date,
  arrived_at:String(row.arrived_at),state:'verified',
  // Older interface offers destructive delete; this schema has no
  // saved "previous daily status", so do not offer unsafe restoration.
  can_delete:false,can_delete_rejected:false
 }))};
}
async function submit(pool,readConnection,u,body){
 S.deny(['student'],u);
 if(!body||typeof body!=='object'||Array.isArray(body)||body.token!=='gate')
  throw C.err(400,'invalid_late_qr');
 if(body.reason!==undefined&&(typeof body.reason!=='string'||body.reason.trim()))
  throw C.err(409,'late_reason_not_persisted');
 const result=await S.lateSelf(pool,u);
 const latest=await D.one(readConnection,`SELECT
  DATE_FORMAT(DATE_ADD(l.arrived_at,INTERVAL 7 HOUR),'%H:%i') AS arrived_at
  FROM late_records l JOIN student_account_links a ON a.student_id=l.student_id
  WHERE a.account_id=? AND l.school_date=? AND l.state='approved'
  ORDER BY l.id DESC LIMIT 1`,[u.id,result.school_date]);
 return {ok:true,state:'verified',date:result.school_date,arrivedAt:
  latest?.arrived_at||null};
}
module.exports={print,queue,submit};

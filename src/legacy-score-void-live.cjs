'use strict';
// Cancel an incorrect manual score without deleting a score, warning or audit row.
// Both the score writer and this action lock the student's row first.
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
// Use D methods so tests can mock the existing transaction and query helpers.
function staff(user){S.staff(user)}
function isOwner(user,actor){return user.role==='admin'||String(actor)===String(user.id)}
async function cancel(pool,user,entryId,body){
 staff(user);
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==0)
  throw C.err(400,'invalid_score_cancel_request');
 const id=C.id(entryId);
 return D.tx(pool,async db=>{
  const prior=await D.one(db,'SELECT student_id FROM score_entries WHERE id=?',[id]);
  if(!prior)throw C.err(404,'score_record_not_found');
  const sid=C.id(prior.student_id);
  const student=await D.one(db,'SELECT id FROM students WHERE id=? AND active=1 FOR UPDATE',[sid]);
  if(!student)throw C.err(404,'score_record_not_found');
  const entry=await D.one(db,
   'SELECT id,student_id,actor_id,score_type,points,incident_id,is_void FROM score_entries WHERE id=? AND student_id=? FOR UPDATE',
   [id,sid]);
  if(!entry||Number(entry.is_void)!==0)throw C.err(404,'score_record_not_found');
  if(!isOwner(user,entry.actor_id))throw C.err(403,'score_cancel_not_owner');
  let linked=null,linkedPoints=0;
  // Invalid or partially imported ledger rows must never be silently voided.
  const scorePoints=Number(entry.points);
  if(!['conduct','adjustment','merit'].includes(entry.score_type)||
     !Number.isSafeInteger(scorePoints)||scorePoints<=0||
     (entry.score_type==='conduct'&&entry.incident_id==null)||
     (entry.score_type!=='conduct'&&entry.incident_id!=null))
   throw C.err(409,'score_incident_state_changed');
  if(entry.incident_id!=null){
   linked=await D.one(db,
    'SELECT id,student_id,recorded_by,source,points_applied,is_void FROM behavior_incidents WHERE id=? AND student_id=? FOR UPDATE',
    [C.id(entry.incident_id),sid]);
   if(!linked||Number(linked.is_void)!==0)throw C.err(409,'score_incident_state_changed');
   // A truancy deduction is a consequence of a period attendance record;
   // it can only be reversed through the separate attendance correction.
   if(linked.source!=='manual')throw C.err(403,'system_score_cannot_cancel');
   if(!isOwner(user,linked.recorded_by))throw C.err(403,'score_cancel_not_owner');
   const siblings=await D.rows(db,
    'SELECT id,score_type,points FROM score_entries WHERE incident_id=? AND is_void=0 FOR UPDATE',
    [C.id(linked.id)]);
   if(!siblings.some(x=>String(x.id)===String(id))||siblings.some(x=>
      x.score_type!=='conduct'||!Number.isSafeInteger(Number(x.points))||Number(x.points)<=0))
    throw C.err(409,'score_incident_state_changed');
   linkedPoints=siblings.reduce((n,x)=>n+Number(x.points),0);
   // A manual incident and its active deductions are one accounting event.
   // Reject missing, extra or corrupted ledger rows, as voidIncident() does.
   if(!Number.isSafeInteger(linkedPoints)||!Number.isSafeInteger(Number(linked.points_applied))||
      linkedPoints!==Number(linked.points_applied))
    throw C.err(409,'score_incident_state_changed');
  }
  if(entry.score_type==='conduct'){
   const sums=await D.rows(db,
    "SELECT score_type,COALESCE(SUM(points),0) AS points FROM score_entries WHERE student_id=? AND is_void=0 AND score_type IN ('conduct','adjustment') GROUP BY score_type",
    [sid]);
   const balance=Object.fromEntries(sums.map(x=>[x.score_type,Number(x.points)]));
   if(!Number.isSafeInteger(balance.conduct??0)||!Number.isSafeInteger(balance.adjustment??0)||
      (balance.conduct??0)<0||(balance.adjustment??0)<0||
      (balance.conduct||0)-linkedPoints<(balance.adjustment||0))
    throw C.err(409,'cancel_adjustment_first');
  }
  if(linked){
   await db.execute('UPDATE score_entries SET is_void=1 WHERE incident_id=? AND is_void=0',[C.id(linked.id)]);
   await db.execute('UPDATE behavior_incidents SET is_void=1 WHERE id=? AND is_void=0',[C.id(linked.id)]);
   await D.log(db,user.id,'manual_incident_cancelled','behavior_incidents',linked.id);
  }else{
   await db.execute('UPDATE score_entries SET is_void=1 WHERE id=? AND is_void=0',[id]);
  }
  await D.log(db,user.id,'score_record_cancelled','score_entries',id);
  // An authorized cancellation changes the family's visible score history.
  // Replayed/voided records are refused above, preventing duplicate notices.
  // Keep this inside the same transaction as the soft-void and audit.
  // A cancelled deduction must use the same "score" preference as the
  // original deduction, not the unrelated warning-only "behavior" switch.
  await S.notifyStudent(db,sid,'score','แก้ไขประวัติคะแนน',
   'โรงเรียนยกเลิกรายการคะแนนที่เคยบันทึก กรุณาตรวจสอบประวัติล่าสุด');
  if(entry.score_type==='conduct')
   await S.notifyAdvisors(db,sid,'score','แก้ไขรายการหักคะแนนนักเรียนในความดูแล',
    'โรงเรียนยกเลิกรายการหักคะแนนพฤติกรรมของนักเรียนในความดูแล กรุณาตรวจสอบประวัติล่าสุด');
  return {ok:true,id:Number(id),state:'cancelled'};
 });
}
module.exports={isOwner,cancel};

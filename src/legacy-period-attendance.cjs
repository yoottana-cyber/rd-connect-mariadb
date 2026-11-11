'use strict';
// Safe, opt-in legacy period register bridge; no direct production Push dispatch.
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs'),Notes=require('./period-teaching-notes.cjs');
const STATUS=new Set(['present','absent','leave','truancy']);
async function read(db,u,timetableId,schoolDate){
 if(!['teacher','affairs'].includes(u?.role))throw C.err(403,'teacher_account_required');
 const tid=C.id(timetableId),date=C.ymd(schoolDate);
 const students=await S.periodRead(db,u,tid,date);
 const incidents=await D.rows(db,"SELECT student_id FROM behavior_incidents WHERE timetable_id=? AND school_date=? AND source='truancy' AND is_void=0",[tid,date]);
 const marked=new Set(incidents.map(x=>String(x.student_id)));
 const note=await Notes.read(db,tid,date);
 return {items:students.map(x=>({
  ...x,status:x.status==='absent'&&marked.has(String(x.student_id))?'truancy':x.status
 })),...note,lab_only:true,read_only:true};
}
async function write(pool,u,body,{livePush=false,allowHistorical=false}={}){
 if(!['teacher','affairs'].includes(u?.role))throw C.err(403,'teacher_account_required');
 if(!body||body.kind!=='period'||(!allowHistorical&&body.date!==C.bkkNow().day))
  throw C.err(400,'invalid_lab_period_attendance');
 if(allowHistorical)S.dateWindow(body.date); // Future and >14-day changes are blocked.
 if(Object.keys(body).some(key=>!['kind','date','classroom_id','timetable_id','entries','teaching_note'].includes(key)))
  throw C.err(400,'invalid_lab_period_attendance');
 const tid=C.id(body.timetable_id),room=C.id(body.classroom_id);
 if(Object.hasOwn(body,'teaching_note'))Notes.validate(body.teaching_note);
 if(!Array.isArray(body.entries)||body.entries.length<1||body.entries.length>120)
  throw C.err(400,'invalid_lab_period_attendance');
 const seen=new Set();
 const entries=body.entries.map(x=>{
  if(!x||typeof x!=='object'||Object.keys(x).some(k=>!['student_id','status','expected_status'].includes(k))||
     !STATUS.has(x.status))throw C.err(400,'invalid_lab_period_status');
  const sid=C.id(x.student_id);
  if(seen.has(sid))throw C.err(409,'stale_lab_period_roster');
  seen.add(sid);return {student_id:sid,status:x.status,...(Object.hasOwn(x,'expected_status')?{expected_status:x.expected_status}:{})};
 });
 const saved=await S.periodWrite(pool,u,{timetable_id:tid,school_date:body.date,entries},{
  legacySplit:true,requireCompleteRoster:true,requiredRoomId:room,suppressNotifications:!livePush,
  ...(Object.hasOwn(body,'teaching_note')?{teachingNote:body.teaching_note}:{})
 });
 return {ok:true,saved:saved.count,lab_only:!livePush&&!allowHistorical,
  // A committed outbox event is NOT proof of provider acceptance or phone display.
  push:{ready:false,reason:livePush?'queued_for_dispatch':(allowHistorical?'push_not_ready':'lab_push_disabled'),
   events:livePush?saved.truancyNew:0},
  truancy_new:saved.truancyNew||0,truancy_reversed:saved.truancyReversed||0,
  teaching_note_saved:saved.teachingNoteSaved===true};
}
module.exports={read,write};

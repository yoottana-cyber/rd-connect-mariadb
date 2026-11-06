'use strict';
// Optional additive LAB module. All accesses use bound parameters.
const C=require('./core.cjs'),D=require('./database.cjs');
const TABLE='period_teaching_notes';
function validate(content){
 if(typeof content!=='string'||content.length>2000||content.includes('\0'))throw C.err(400,'invalid_teaching_note');
 return content;
}
async function installed(db){
 const x=await D.one(db,'SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND ENGINE=?',[TABLE,'InnoDB']);
 return Boolean(x);
}
async function read(db,timetableId,schoolDate){
 const id=C.id(timetableId),date=C.ymd(schoolDate);
 if(!await installed(db))return {teaching_note:'',teaching_note_updated_at:null,teaching_note_available:false};
 const x=await D.one(db,'SELECT note_text,updated_at FROM period_teaching_notes WHERE timetable_id=? AND school_date=?',[id,date]);
 return {teaching_note:x?.note_text||'',teaching_note_updated_at:x?.updated_at||null,teaching_note_available:true};
}
async function write(db,actorId,timetableId,schoolDate,text){
 const content=validate(text),id=C.id(timetableId),date=C.ymd(schoolDate),actor=C.id(actorId);
 if(!await installed(db)){
  if(content.trim())throw C.err(409,'teaching_note_schema_not_installed');
  return {saved:false,installed:false};
 }
 const prior=await D.one(db,'SELECT note_text FROM period_teaching_notes WHERE timetable_id=? AND school_date=? FOR UPDATE',[id,date]);
 if(prior&&prior.note_text===content)return {saved:false,installed:true};
 // A blank field in a newly created lesson does not create an empty row.
 if(!prior&&!content.trim())return {saved:false,installed:true};
 await db.execute('INSERT INTO period_teaching_notes(timetable_id,school_date,note_text,updated_by) VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE note_text=VALUES(note_text),updated_by=VALUES(updated_by),updated_at=CURRENT_TIMESTAMP',[id,date,content,actor]);
 await D.log(db,actor,'period_teaching_note_saved','period_teaching_notes',id+':'+date);
 return {saved:true,installed:true};
}
module.exports={TABLE,validate,installed,read,write};

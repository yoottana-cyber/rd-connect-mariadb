'use strict';
// LAB-only exact-UI bulk conduct and merit adapter.
// The browser sends one stable UUID per logical submission. The MariaDB unique
// request row is locked in the SAME transaction as every score/incident write.
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
const reqFormat=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function staff(u){S.staff(u);return u}
function noteReason(value){
 if(value==null||value==='')return '';
 if(typeof value!=='string'||value.length>255||/[<>\x00-\x1f]/.test(value))
  throw C.err(400,'invalid_score_reason');
 return value.trim();
}
function idRule(raw){
 const value=Number(raw);
 if(!Number.isSafeInteger(value)||value===0||Math.abs(value)>1000000000)
  throw C.err(400,'invalid_score_rule');
 return {id:C.id(Math.abs(value)),type:value<0?'merit':'conduct'};
}
async function extensionReady(db){
 const items=await D.rows(db,"SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('merit_rules','score_bulk_requests','merit_awards') AND ENGINE='InnoDB'");
 const names=new Set(items.map(x=>x.TABLE_NAME));
 return names.has('merit_rules')&&names.has('score_bulk_requests')&&names.has('merit_awards');
}
async function rules(db,u){
 staff(u);
 const conduct=await D.rows(db,"SELECT id,code,title,category,points,warnings_free FROM conduct_rules WHERE active=1 ORDER BY category,id");
 let merit=[];
 const enabled=await extensionReady(db);
 if(enabled)merit=await D.rows(db,"SELECT id,code,title,points FROM merit_rules WHERE active=1 ORDER BY id");
 return {items:[
  ...conduct.map(x=>({...x,name:x.title,active:1,automatic:0,points:-Number(x.points),
   warnings_free:Number(x.warnings_free)})),
  ...merit.map(x=>({...x,id:-Number(x.id),name:x.title,category:'good',active:1,automatic:0,
   points:Number(x.points),warnings_free:0}))
 ],merit_rules_available:enabled};
}
async function createMeritRule(pool,u,input){
 S.deny(['admin','affairs'],u);
 const code=C.saneString(input?.code,40),title=C.saneString(input?.title,180);
 const points=Number(input?.points);
 if(!Number.isSafeInteger(points)||points<1||points>100000)
  throw C.err(400,'invalid_merit_points');
 return D.tx(pool,async db=>{
  if(!await extensionReady(db))throw C.err(409,'score_schema_not_installed');
  const [result]=await db.execute(
   'INSERT INTO merit_rules(code,title,points) VALUES(?,?,?)',[code,title,points]);
  await D.log(db,u.id,'lab_merit_rule_created','merit_rules',result.insertId);
  return {ok:true,id:-Number(result.insertId)};
 });
}
function validate(input){
 if(!input||typeof input!=='object'||Array.isArray(input)||
   Object.keys(input).some(key=>!['student_ids','rule_id','reason','school_date','request_id'].includes(key)))
  throw C.err(400,'invalid_score_bulk');
 const ids=input.student_ids;
 if(!Array.isArray(ids)||ids.length<1||ids.length>200)
  throw C.err(400,'invalid_score_bulk_students');
 const studentIds=ids.map(x=>C.id(x)).sort((a,b)=>BigInt(a)<BigInt(b)?-1:BigInt(a)>BigInt(b)?1:0);
 if(new Set(studentIds).size!==studentIds.length)throw C.err(409,'duplicate_score_student');
 if(typeof input.request_id!=='string'||!reqFormat.test(input.request_id))
  throw C.err(400,'invalid_score_request_id');
 const date=S.dateWindow(input.school_date),rule=idRule(input.rule_id),reason=noteReason(input.reason);
 return {studentIds,date,rule,reason,requestId:input.request_id.toLowerCase()};
}
async function submit(pool,u,input){
 staff(u);
 const b=validate(input);
 return D.tx(pool,async db=>{
  if(!await extensionReady(db))throw C.err(409,'score_schema_not_installed');
  const payloadHash=C.sha(JSON.stringify({ids:b.studentIds,rule:b.rule,date:b.date,reason:b.reason}));
  // INSERT blocks on concurrent callers with the same (actor_id, request_id).
  // The entire transaction rolls back if any student fails.
  await db.execute('INSERT INTO score_bulk_requests(actor_id,request_id,payload_sha256) VALUES(?,?,?) ON DUPLICATE KEY UPDATE id=id',
   [u.id,b.requestId,payloadHash]);
  const prior=await D.one(db,'SELECT payload_sha256,result_json FROM score_bulk_requests WHERE actor_id=? AND request_id=? FOR UPDATE',
   [u.id,b.requestId]);
  if(!prior||prior.payload_sha256!==payloadHash)
   throw C.err(409,'score_request_id_conflict');
  if(prior.result_json)return {...JSON.parse(prior.result_json),replayed:true};

  let rule;
  if(b.rule.type==='merit'){
   rule=await D.one(db,'SELECT id,title,points FROM merit_rules WHERE id=? AND active=1',
    [b.rule.id]);
  }else{
   rule=await D.one(db,'SELECT id,title,category,points,warnings_free FROM conduct_rules WHERE id=? AND active=1',
    [b.rule.id]);
   if(rule&&['serious','very_serious'].includes(rule.category)&&!['admin','affairs'].includes(u.role))
    throw C.err(403,'affairs_only');
   if(rule){
    const warningPolicy={minor:2,moderate:1,serious:0,very_serious:0};
    if(!Object.hasOwn(warningPolicy,rule.category)||
       Number(rule.warnings_free)!==warningPolicy[rule.category])
     throw C.err(409,'invalid_rule_or_warning_policy');
   }
  }
  if(!rule)throw C.err(404,'score_rule_not_found');
  // Invalid imported score rules must never write negative or zero credits.
  const approvedPoints=Number(rule.points);
  if(!Number.isSafeInteger(approvedPoints)||approvedPoints<=0)
   throw C.err(409,'invalid_score_rule_points');
  const name=C.saneString(rule.title,180);
  const reason=b.reason||name;
  const meritReason=b.reason?name+' • '+b.reason:name;
  if(meritReason.length>255)throw C.err(400,'invalid_score_reason');
  let warned=0,deducted=0,meritTotal=0,noticesQueued=0;
  for(const sid of b.studentIds){
   const pupil=await D.one(db,'SELECT id,classroom_id,full_name FROM students WHERE id=? AND active=1 FOR UPDATE',[sid]);
   if(!pupil)throw C.err(404,'student_not_found');
   if(!await S.scoreStudentAllowed(db,u,sid))throw C.err(403,'student_not_authorized');
   if(b.rule.type==='merit'){
    const [entry]=await db.execute(
     "INSERT INTO score_entries(student_id,actor_id,score_type,points,reason) VALUES(?,?,'merit',?,?)",
     [sid,u.id,Number(rule.points),meritReason]);
    await db.execute('INSERT INTO merit_awards(score_entry_id,merit_rule_id,school_date) VALUES(?,?,?)',
     [entry.insertId,b.rule.id,b.date]);
    await D.log(db,u.id,'lab_merit_awarded','score_entries',entry.insertId);
    meritTotal+=Number(rule.points);
   }else{
    const found=await D.one(db,
     'SELECT COUNT(*) AS n FROM behavior_incidents WHERE student_id=? AND rule_id=? AND is_void=0',
     [sid,b.rule.id]);
    const warningNumber=Number(found.n)+1;
    const points=warningNumber>Number(rule.warnings_free)?Number(rule.points):0;
    const [incident]=await db.execute(
     "INSERT INTO behavior_incidents(student_id,rule_id,recorded_by,reason,school_date,warning_number,points_applied,source) VALUES(?,?,?,?,?,?,?,'manual')",
     [sid,b.rule.id,u.id,reason,b.date,warningNumber,points]);
    if(points>0){
     await db.execute(
      "INSERT INTO score_entries(student_id,actor_id,score_type,points,reason,incident_id) VALUES(?,?,'conduct',?,?,?)",
      [sid,u.id,points,name,incident.insertId]);
     deducted++;
    }else warned++;
    await D.log(db,u.id,'lab_conduct_recorded','behavior_incidents',incident.insertId);
    // The same transaction covers incident, ledger and outbox. A replay
    // returns the saved result before this loop; no duplicate notification.
    const outcome=points>0?'หักคะแนน '+points+' คะแนน':
     'ตักเตือนครั้งที่ '+warningNumber+' จาก '+Number(rule.warnings_free);
    // Pupil name is for the *authenticated* inbox only. The actual Web Push
    // payload deliberately contains no names, student numbers or scores.
    const pupilLabel=String(pupil.full_name||'นักเรียน').slice(0,70);
    const detail=('นักเรียน '+pupilLabel+' • '+name+' วันที่ '+b.date+' • '+outcome).slice(0,240);
    noticesQueued+=await S.notifyStudent(db,sid,points>0?'score':'behavior',
     points>0?'แจ้งหักคะแนนพฤติกรรม':'แจ้งตักเตือนพฤติกรรม',detail);
    noticesQueued+=await S.notifyAdvisors(db,sid,points>0?'score':'behavior',
     points>0?'แจ้งนักเรียนถูกหักคะแนน':'แจ้งนักเรียนได้รับคำเตือน',
     ('ห้องที่ปรึกษา • '+detail).slice(0,255),pupil.classroom_id);
   }
  }
  const result={ok:true,count:b.studentIds.length,warned,deducted,
   merit_total:meritTotal,lab_only:true,
   push:{ready:false,reason:b.rule.type==='merit'?'lab_push_disabled':'delivery_not_confirmed',
    events:noticesQueued,delivery_confirmed:false}};
  await db.execute('UPDATE score_bulk_requests SET result_json=? WHERE actor_id=? AND request_id=?',
   [JSON.stringify(result),u.id,b.requestId]);
  await D.log(db,u.id,'lab_score_bulk_committed','score_bulk_requests',b.requestId);
  return result;
 });
}
module.exports={validate,idRule,noteReason,extensionReady,rules,createMeritRule,submit};

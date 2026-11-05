'use strict';
// Explicit, manual Student Affairs measures: they NEVER modify score_entries,
// behavior_incidents, merit, guardian links or notification_outbox.
const crypto=require('node:crypto');
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
const STATES=new Set(['active','resolved','cancelled']);
const MEASURES=new Set(['reprimand','probation']);
function authorize(u){S.deny(['admin','affairs'],u)}
function text(v,max,{optional=false}={}){
 if(optional&&(v==null||v===''))return '';
 if(typeof v!=='string'||!v.trim()||v.length>max||/[<>\x00-\x08\x0b\x0c\x0e-\x1f]/.test(v))
  throw C.err(400,'invalid_case_text');
 return v.trim();
}
function date(v,{required=false}={}){
 if(v==null||v===''){
  if(required)throw C.err(400,'invalid_case_date');
  return null;
 }
 const day=C.ymd(v);
 if(day>C.bkkNow().day)throw C.err(400,'future_case_date');
 return day;
}
function dates(input){
 const informed=date(input.guardian_informed_date),
  ack=date(input.guardian_ack_date);
 if(ack&&(!informed||ack<informed))throw C.err(400,'invalid_guardian_ack_date');
 return {guardian_informed_date:informed,guardian_ack_date:ack};
}
function createInput(body){
 if(!body||typeof body!=='object'||Array.isArray(body)||
    Object.keys(body).some(k=>!['student_id','measure','school_date','details',
      'conditions','guardian_informed_date','guardian_ack_date','request_id'].includes(k)))
  throw C.err(400,'invalid_affairs_case');
 const student_id=C.id(body.student_id);
 if(!MEASURES.has(body.measure))throw C.err(400,'invalid_case_measure');
 const data={student_id,measure:body.measure,school_date:date(body.school_date,{required:true}),
  details:text(body.details,2000),conditions:text(body.conditions,2000,{optional:true}),
  ...dates(body)};
 let request_id=null;
 if(body.request_id!=null){
  if(typeof body.request_id!=='string'||!
     /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.request_id))
   throw C.err(400,'invalid_case_request_id');
  request_id=body.request_id.toLowerCase();
 }
 return {...data,request_id,request_hash:request_id?
  crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex'):null};
}
function reviewInput(body){
 if(!body||typeof body!=='object'||Array.isArray(body)||
    Object.keys(body).some(k=>!['state','resolution','guardian_informed_date',
     'guardian_ack_date'].includes(k)))throw C.err(400,'invalid_case_review');
 if(!STATES.has(body.state))throw C.err(400,'invalid_case_state');
 return {state:body.state,resolution:text(body.resolution,1000,{optional:true}),
  ...dates(body)};
}
async function ready(db){
 const found=await D.rows(db,`SELECT table_name FROM information_schema.tables
  WHERE table_schema=DATABASE()
  AND table_name IN ('affairs_cases','affairs_case_reviews')`);
 if(new Set(found.map(x=>x.table_name)).size!==2)
  throw C.err(503,'affairs_case_schema_not_installed');
 return true;
}
async function list(db,u,studentId){
 authorize(u);
 const sid=C.id(studentId);
 await ready(db);
 const student=await D.one(db,'SELECT id FROM students WHERE id=?',[sid]);
 if(!student)throw C.err(404,'student_not_found');
 const items=await D.rows(db,`SELECT c.id,c.student_id,c.measure,
  DATE_FORMAT(c.school_date,'%Y-%m-%d') AS school_date,
  c.details,c.conditions,c.state,c.resolution,
  DATE_FORMAT(c.guardian_informed_date,'%Y-%m-%d') AS guardian_informed_date,
  DATE_FORMAT(c.guardian_ack_date,'%Y-%m-%d') AS guardian_ack_date,
  c.created_at,c.updated_at,a.display_name AS recorder_name
  FROM affairs_cases c JOIN accounts a ON a.id=c.recorded_by
  WHERE c.student_id=? ORDER BY c.school_date DESC,c.id DESC LIMIT 100`,[sid]);
 if(!items.length)return {items:[]};
 const ids=items.map(x=>String(x.id));
 const placeholders=ids.map(()=>'?').join(',');
 const reviews=await D.rows(db,`SELECT r.id,r.case_id,r.previous_state,r.new_state,r.resolution,
  DATE_FORMAT(r.guardian_informed_date,'%Y-%m-%d') AS guardian_informed_date,
  DATE_FORMAT(r.guardian_ack_date,'%Y-%m-%d') AS guardian_ack_date,
  r.created_at,a.display_name AS reviewer_name
  FROM affairs_case_reviews r JOIN accounts a ON a.id=r.reviewed_by
  WHERE r.case_id IN (${placeholders}) ORDER BY r.id`,ids);
 const byCase=new Map(ids.map(id=>[id,[]]));
 for(const row of reviews)byCase.get(String(row.case_id))?.push(row);
 return {items:items.map(item=>({...item,reviews:byCase.get(String(item.id))||[]}))};
}
async function create(pool,u,body){
 authorize(u);
 const v=createInput(body);
 return D.tx(pool,async db=>{
  await ready(db);
  if(v.request_id){
   const existing=await D.one(db,`SELECT id,request_hash FROM affairs_cases
    WHERE recorded_by=? AND request_id=? FOR UPDATE`,[u.id,v.request_id]);
   if(existing){
    if(existing.request_hash!==v.request_hash)
     throw C.err(409,'case_request_id_conflict');
    return {ok:true,id:Number(existing.id),duplicate:true};
   }
  }
  const student=await D.one(db,'SELECT id FROM students WHERE id=? AND active=1 FOR UPDATE',[v.student_id]);
  if(!student)throw C.err(404,'student_not_found');
  const [result]=await db.execute(`INSERT INTO affairs_cases
   (student_id,measure,school_date,details,conditions,guardian_informed_date,
    guardian_ack_date,state,recorded_by,request_id,request_hash)
   VALUES(?,?,?,?,?,?,?,'active',?,?,?)`,
   [v.student_id,v.measure,v.school_date,v.details,v.conditions||null,
    v.guardian_informed_date,v.guardian_ack_date,u.id,v.request_id,v.request_hash]);
  await D.log(db,u.id,'affairs_case_created','affairs_cases',result.insertId);
  return {ok:true,id:Number(result.insertId),state:'active',created:true};
 });
}
async function review(pool,u,id,body){
 authorize(u);
 const caseId=C.id(id),v=reviewInput(body);
 return D.tx(pool,async db=>{
  await ready(db);
  const old=await D.one(db,`SELECT id,state,resolution,
    DATE_FORMAT(guardian_informed_date,'%Y-%m-%d') AS guardian_informed_date,
    DATE_FORMAT(guardian_ack_date,'%Y-%m-%d') AS guardian_ack_date
    FROM affairs_cases WHERE id=? FOR UPDATE`,[caseId]);
  if(!old)throw C.err(404,'affairs_case_not_found');
  if(old.state==='cancelled'&&v.state!=='cancelled')
   throw C.err(409,'cancelled_case_closed');
  if(v.state==='cancelled'&&!v.resolution)
   throw C.err(400,'case_cancellation_reason_required');
  const informed=v.guardian_informed_date||old.guardian_informed_date||null;
  const ack=v.guardian_ack_date||old.guardian_ack_date||null;
  if(ack&&(!informed||ack<informed))throw C.err(400,'invalid_guardian_ack_date');
  const same=old.state===v.state&&(old.resolution||'')===v.resolution&&
   (old.guardian_informed_date||null)===informed&&
   (old.guardian_ack_date||null)===ack;
  if(same)return {ok:true,id:Number(caseId),unchanged:true};
  await db.execute(`UPDATE affairs_cases SET state=?,resolution=?,
   guardian_informed_date=?,guardian_ack_date=? WHERE id=?`,
   [v.state,v.resolution||null,informed,ack,caseId]);
  await db.execute(`INSERT INTO affairs_case_reviews
   (case_id,previous_state,new_state,resolution,guardian_informed_date,
    guardian_ack_date,reviewed_by) VALUES(?,?,?,?,?,?,?)`,
   [caseId,old.state,v.state,v.resolution||'ปรับปรุงข้อมูลการติดตาม',informed,ack,u.id]);
  await D.log(db,u.id,'affairs_case_reviewed','affairs_cases',caseId);
  return {ok:true,id:Number(caseId),state:v.state,updated:true};
 });
}
module.exports={ready,list,create,review,createInput,reviewInput};

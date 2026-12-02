'use strict';
const crypto=require('node:crypto'),C=require('./core.cjs'),S=require('./service.cjs'),D=require('./database.cjs');
const {vector,crypt}=require('./rd-face-daily-store.cjs');
const {lateCutoff}=require('./legacy-school-settings-live.cjs');
const gallery=' FROM face_daily_templates t JOIN students s ON s.id=t.student_id AND s.active=1 JOIN classrooms c ON c.id=s.classroom_id AND c.active=1 WHERE t.expires_on>=?';
function proof(key,u,id,day,expires,tag){
 return crypto.createHmac('sha256',key).update(['gate-v1',u.id,id,day,expires,tag.toString('hex')].join('|')).digest('hex');
}
async function handle(db,u,env,action,body){
 S.staff(u);
 if(u.role!=='admin'&&!String(env.RD_GATE_CAMERA_STAFF_IDS||'').split(',').map(x=>x.trim()).includes(String(u.id)))throw C.err(403,'gate_duty_required');
 if(env.RD_FACE_DAILY_STORE_ENABLED!=='1'||!/^([a-f0-9]{64})$/i.test(env.RD_FACE_ENROLLMENT_KEY||''))throw C.err(503,'gate_store_unavailable');
 if(action==='camera-status')return {available:Boolean(env.RD_GATE_CAMERA_RTSP_URL)};
 if(action==='camera-frame')return require('./rd-hikvision.cjs').readConfigured(env,Number(body.after)||0);
 const key=Buffer.from(env.RD_FACE_ENROLLMENT_KEY,'hex'),now=new Date(),day=C.bkkNow(now).day;
 if(action==='status'){
  try{await db.execute('SELECT arrived_time FROM gate_arrivals LIMIT 0')}
  catch(e){if(e.code==='ER_NO_SUCH_TABLE')throw C.err(503,'gate_schema_missing');throw e}
  const row=await D.one(db,'SELECT COUNT(*) AS total'+gallery,[day]);return {total:Number(row.total)};
 }
 if(action==='match'){
  if(!Array.isArray(body.faces)||body.faces.length!==1)throw C.err(400,'gate_one_face_required');
  const probe=vector(body.faces[0]),rows=await D.rows(db,'SELECT t.student_id,t.nonce,t.auth_tag,t.encrypted_vector,s.full_name,c.label'+gallery,[day]);
  let best=Infinity,second=Infinity,winner=null;
  try{for(const row of rows){
   const cipher=crypt(key,row.student_id,row.nonce,row.auth_tag);
   const bytes=Buffer.concat([cipher.update(row.encrypted_vector),cipher.final()]);
   let sum=0;for(let i=0;i<512;i+=4)sum+=(bytes.readFloatLE(i)-probe.readFloatLE(i))**2;
   bytes.fill(0);const distance=Math.sqrt(sum);
   if(distance<best){second=best;best=distance;winner=row}else if(distance<second)second=distance;
  }}finally{probe.fill(0)}
  if(!winner||best>0.45||second-best<0.08)return {ids:[null]};
  const id=String(winner.student_id),expires=Date.now()+15000;
  return {ids:[id],day,name:winner.full_name,room:winner.label,expires,proof:proof(key,u,id,day,expires,winner.auth_tag)};
 }
 if(action!=='arrive')throw C.err(404,'unknown_api');
 const id=C.id(body.student_id);
 if(!Number.isSafeInteger(body.expires)||body.expires<Date.now()||body.expires>Date.now()+15000||!/^[a-f0-9]{64}$/.test(body.proof||''))throw C.err(409,'gate_rescan');
 await db.beginTransaction();
 try{
  const student=await D.one(db,'SELECT t.auth_tag'+gallery+' AND s.id=? FOR UPDATE',[day,id]);
  if(!student||!crypto.timingSafeEqual(Buffer.from(proof(key,u,id,day,body.expires,student.auth_tag),'hex'),Buffer.from(body.proof,'hex')))throw C.err(409,'gate_rescan');
  const time=now.toLocaleTimeString('en-GB',{timeZone:'Asia/Bangkok',hour12:false});
  await db.execute('INSERT INTO gate_arrivals(school_date,student_id,arrived_time,recorded_by) VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE student_id=VALUES(student_id)',[day,id,time,u.id]);
  const first=await D.one(db,'SELECT arrived_time FROM gate_arrivals WHERE school_date=? AND student_id=?',[day,id]);
  const late=first.arrived_time.slice(0,5)>=await lateCutoff(db);
  if(!late)await db.execute("INSERT INTO daily_attendance(student_id,school_date,status,recorded_by) VALUES(?,?,'present',?) ON DUPLICATE KEY UPDATE student_id=VALUES(student_id)",[id,day,u.id]);
  const daily=await D.one(db,'SELECT status FROM daily_attendance WHERE student_id=? AND school_date=?',[id,day]);
  await db.commit();return {ok:true,time:first.arrived_time,status:daily?.status||null,late};
 }catch(error){await db.rollback();throw error}
}
module.exports={handle};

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
 const manual=action==='manual-arrive';
 if(manual||action==='lookup'){
  if(typeof body.student_no!=='string'||!/^\d{5}$/.test(body.student_no))throw C.err(400,'invalid_student_no');
 }
 if(action==='status'&&['records','history'].includes(body.view)){
  const history=body.view==='history';
  if(history)S.admin(u);
  const page=body.page??0;
  if(!Number.isSafeInteger(page)||page<0||page>1000000)throw C.err(400,'invalid_page');
  const term=String(body.term||'').trim(),room=String(body.room||'').trim();
  if(term.length>120||room.length>80)throw C.err(400,'invalid_filter');
  const conditions=[],params=[];
  if(history)conditions.push("r.decision IN ('approved','rejected')");
  if(body.day){
   const selected=C.ymd(body.day);
   if(selected>day)throw C.err(400,'invalid_day');
   conditions.push((history?'r':'g')+'.school_date=?');params.push(selected);
  }
  if(room){
   conditions.push(history?'(c.label=? OR ct.label=?)':'c.label=?');
   params.push(room);if(history)params.push(room);
  }
  if(term){
   const fields=history?['s.full_name','s.student_no','t.full_name','t.student_no']:['s.full_name','s.student_no'];
   conditions.push('('+fields.map(field=>'LOCATE(?, '+field+')>0').join(' OR ')+')');
   params.push(...fields.map(()=>term));
  }
  const query=history?`SELECT DATE_FORMAT(r.school_date,'%Y-%m-%d') day,r.arrived_time time,
   s.full_name original_name,s.student_no original_no,t.full_name corrected_name,t.student_no corrected_no,
   r.reason,r.decision,a.display_name reviewer,r.reviewed_by
   FROM gate_corrections r JOIN students s ON s.id=r.original_id JOIN students t ON t.id=r.corrected_id
   LEFT JOIN classrooms c ON c.id=s.classroom_id LEFT JOIN classrooms ct ON ct.id=t.classroom_id
   LEFT JOIN accounts a ON a.id=r.reviewed_by`:`SELECT DATE_FORMAT(g.school_date,'%Y-%m-%d') day,g.arrived_time time,
   s.id,s.full_name name,s.student_no,c.label room FROM gate_arrivals g JOIN students s ON s.id=g.student_id
   LEFT JOIN classrooms c ON c.id=s.classroom_id`;
  const order=history?'r.reviewed_at DESC,r.id DESC':'g.school_date DESC,g.arrived_time DESC,g.student_id DESC';
  const where=conditions.length?' WHERE '+conditions.join(' AND '):'';
  const items=await D.rows(db,query+where+' ORDER BY '+order+' LIMIT 51 OFFSET '+(page*50),params);
  return {items:items.slice(0,50),more:items.length>50};
 }
 if(action==='reviews'){
  S.admin(u);
  return {items:await D.rows(db,`SELECT r.id,DATE_FORMAT(r.school_date,'%Y-%m-%d') AS day,r.arrived_time,r.reason,
   s.full_name AS original_name,t.full_name AS corrected_name,s.student_no AS original_no,t.student_no AS corrected_no,d.status AS daily_status
   FROM gate_corrections r JOIN students s ON s.id=r.original_id JOIN students t ON t.id=r.corrected_id
   LEFT JOIN daily_attendance d ON d.school_date=r.school_date AND d.student_id=r.original_id
   WHERE r.decision='pending' ORDER BY r.id LIMIT 100`,[])};
 }
 if(action==='report'||action==='resolve'){
  if(action==='resolve')S.admin(u);
  await db.beginTransaction();
  try{
   if(action==='report'){
    const reportDay=C.ymd(body.day),id=C.id(body.id),reason=String(body.reason||'').trim();
    if(!reason||reason.length>300||!/^\d{5}$/.test(body.code)||reportDay>day)throw C.err(400,'invalid_report');
    const target=await D.one(db,'SELECT id FROM students WHERE student_no=? AND active=1',[body.code]);
    const source=await D.one(db,'SELECT arrived_time,recorded_by FROM gate_arrivals WHERE student_id=? AND school_date=? FOR UPDATE',[id,reportDay]);
    if(!target||String(target.id)===String(id)||!source||source.arrived_time!==body.time)throw C.err(409,'invalid_source_or_target');
    const pending=await D.one(db,"SELECT id FROM gate_corrections WHERE school_date=? AND original_id=? AND decision='pending' FOR UPDATE",[reportDay,id]);
    if(pending)throw C.err(409,'report_already_pending');
    await db.execute('INSERT INTO gate_corrections(school_date,original_id,corrected_id,arrived_time,original_actor,reason,reported_by) VALUES(?,?,?,?,?,?,?)',[reportDay,id,target.id,source.arrived_time,source.recorded_by,reason,u.id]);
   }else{
    if(!['approved','rejected'].includes(body.decision))throw C.err(400,'invalid_decision');
    const r=await D.one(db,"SELECT *,DATE_FORMAT(school_date,'%Y-%m-%d') AS day FROM gate_corrections WHERE id=? AND decision='pending' FOR UPDATE",[C.id(body.id)]);
    if(!r)throw C.err(409,'report_closed');
    if(body.decision==='approved'){
     const [removed]=await db.execute('DELETE FROM gate_arrivals WHERE school_date=? AND student_id=? AND arrived_time=? AND recorded_by=?',[r.day,r.original_id,r.arrived_time,r.original_actor]);
     if(!removed.affectedRows)throw C.err(409,'arrival_changed');
     await db.execute('INSERT INTO gate_arrivals(school_date,student_id,arrived_time,recorded_by) VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE arrived_time=LEAST(arrived_time,VALUES(arrived_time))',[r.day,r.corrected_id,r.arrived_time,u.id]);
     if(r.arrived_time.slice(0,5)<await lateCutoff(db))await db.execute("INSERT INTO daily_attendance(student_id,school_date,status,recorded_by) VALUES(?,?,'present',?) ON DUPLICATE KEY UPDATE student_id=VALUES(student_id)",[r.corrected_id,r.day,u.id]);
    }
    await db.execute('UPDATE gate_corrections SET decision=?,reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP WHERE id=?',[body.decision,u.id,r.id]);
   }
   await db.commit();return {ok:true};
  }catch(error){await db.rollback();throw error}
 }
 if(action==='lookup'){
  const hits=await D.rows(db,`SELECT s.id,s.full_name,c.label,g.arrived_time
   FROM students s JOIN classrooms c ON c.id=s.classroom_id AND c.active=1
   LEFT JOIN gate_arrivals g ON g.student_id=s.id AND g.school_date=?
   WHERE s.active=1 AND s.student_no=? LIMIT 2`,[day,body.student_no]);
  if(hits.length!==1)return {student:null};
  return {student:hits[0]};
 }
 if(action==='status'&&body?.view==='arrivals'){
  const rows=await D.rows(db,`SELECT s.id,s.full_name,c.label,g.arrived_time,d.status,
   (SELECT COUNT(*) FROM gate_arrivals WHERE school_date=?) AS total
   FROM gate_arrivals g JOIN students s ON s.id=g.student_id
   LEFT JOIN classrooms c ON c.id=s.classroom_id
   LEFT JOIN daily_attendance d ON d.school_date=g.school_date AND d.student_id=g.student_id
   WHERE g.school_date=? ORDER BY g.arrived_time DESC,g.student_id DESC LIMIT 8`,[day,day]);
  return {canReview:u.role==='admin',day,total:Number(rows[0]?.total||0),recent:rows.map(r=>({id:r.id,name:r.full_name,room:r.label,time:r.arrived_time,status:r.status}))};
 }
 if(action==='status'){
  try{await db.execute('SELECT arrived_time FROM gate_arrivals LIMIT 0')}
  catch(e){if(e.code==='ER_NO_SUCH_TABLE')throw C.err(503,'gate_schema_missing');throw e}
  const row=await D.one(db,'SELECT COUNT(*) AS total'+gallery,[day]);return {total:Number(row.total)};
 }
 if(action==='match'){
  if(!Array.isArray(body.faces)||body.faces.length<1||body.faces.length>4)throw C.err(400,'gate_face_count');
  const probes=[];
  try{
   for(const face of body.faces)probes.push(vector(face));
   const ranks=probes.map(()=>({best:Infinity,second:Infinity,winner:null}));
   const rows=await D.rows(db,'SELECT t.student_id,t.nonce,t.auth_tag,t.encrypted_vector,s.full_name,c.label'+gallery,[day]);
   for(const row of rows){
    const cipher=crypt(key,row.student_id,row.nonce,row.auth_tag);
    const bytes=Buffer.concat([cipher.update(row.encrypted_vector),cipher.final()]);
    try{
     probes.forEach((probe,index)=>{
      let sum=0;
      for(let i=0;i<512;i+=4)sum+=(bytes.readFloatLE(i)-probe.readFloatLE(i))**2;
      const distance=Math.sqrt(sum),rank=ranks[index];
      if(distance<rank.best){rank.second=rank.best;rank.best=distance;rank.winner=row}
      else if(distance<rank.second)rank.second=distance;
     });
    }finally{bytes.fill(0)}
   }
   const winners=ranks.map(({best,second,winner})=>best<=0.45&&second-best>=0.08?winner:null);
   const expires=Date.now()+15000;
   const matches=winners.map(row=>{
    if(!row||winners.indexOf(row)!==winners.lastIndexOf(row))return null;
    const id=String(row.student_id);
    if(body.preview_only===true)return {id,name:row.full_name,room:row.label};
    return {id,name:row.full_name,room:row.label,expires,proof:proof(key,u,id,day,expires,row.auth_tag)};
   });
   return {...(matches.length===1?matches[0]:{}),day,ids:matches.map(match=>match?.id||null),matches};
  }finally{for(const probe of probes)probe.fill(0)}
 }
 if(!manual&&action!=='arrive')throw C.err(404,'unknown_api');
 const id=C.id(body.student_id);
 if(!manual&&(!Number.isSafeInteger(body.expires)||body.expires<Date.now()||body.expires>Date.now()+15000||!/^[a-f0-9]{64}$/.test(body.proof||'')))throw C.err(409,'gate_rescan');
 await db.beginTransaction();
 try{
  if(manual){
   const current=await D.one(db,`SELECT s.id FROM students s JOIN classrooms c ON c.id=s.classroom_id
    WHERE s.id=? AND s.student_no=? AND s.active=1 AND c.active=1 FOR UPDATE`,[id,body.student_no]);
   if(!current)throw C.err(409,'student_changed');
  }else{
   const student=await D.one(db,'SELECT t.auth_tag'+gallery+' AND s.id=? FOR UPDATE',[day,id]);
  if(!student||!crypto.timingSafeEqual(Buffer.from(proof(key,u,id,day,body.expires,student.auth_tag),'hex'),Buffer.from(body.proof,'hex')))throw C.err(409,'gate_rescan');
  }
  const time=now.toLocaleTimeString('en-GB',{timeZone:'Asia/Bangkok',hour12:false});
  const previous=await D.one(db,'SELECT arrived_time FROM gate_arrivals WHERE school_date=? AND student_id=? FOR UPDATE',[day,id]);
  await db.execute('INSERT INTO gate_arrivals(school_date,student_id,arrived_time,recorded_by) VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE student_id=VALUES(student_id)',[day,id,time,u.id]);
  const first=await D.one(db,'SELECT arrived_time FROM gate_arrivals WHERE school_date=? AND student_id=?',[day,id]);
  const late=first.arrived_time.slice(0,5)>=await lateCutoff(db);
  if(!late)await db.execute("INSERT INTO daily_attendance(student_id,school_date,status,recorded_by) VALUES(?,?,'present',?) ON DUPLICATE KEY UPDATE student_id=VALUES(student_id)",[id,day,u.id]);
  if(manual&&!previous)await D.log(db,u.id,'gate_manual_arrival','student',id);
  const daily=await D.one(db,'SELECT status FROM daily_attendance WHERE student_id=? AND school_date=?',[id,day]);
  await db.commit();return {ok:true,already:Boolean(previous),time:first.arrived_time,status:daily?.status||null,late};
 }catch(error){await db.rollback();throw error}
}
module.exports={handle};

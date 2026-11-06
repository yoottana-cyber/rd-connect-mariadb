'use strict';
// One-to-one student messages for original RD CONNECT UI on MariaDB.
// Guardians are never recipients, and no personal text is placed into Push.
const C=require('./core.cjs'),D=require('./database.cjs');
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ERR='student_messages_schema_not_installed';
const object=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
function sender(u){if(!['admin','affairs'].includes(u?.role))throw C.err(403,'affairs_only')}
function pupil(u){if(u?.role!=='student')throw C.err(403,'student_only')}
function validate(b){
 if(!object(b)||Object.keys(b).length!==4||
  Object.keys(b).some(x=>!['student_id','subject','body','request_id'].includes(x)))
  throw C.err(400,'invalid_student_message');
 const student_id=C.id(b.student_id);
 if(typeof b.subject!=='string'||b.subject.trim().length<2||b.subject.trim().length>80||
    /[\x00-\x1f\x7f<>]/.test(b.subject))throw C.err(400,'invalid_message_subject');
 if(typeof b.body!=='string'||b.body.trim().length<5||b.body.trim().length>500||
    /[\x00-\x08\x0b-\x1f\x7f<>]/.test(b.body))throw C.err(400,'invalid_message_body');
 if(typeof b.request_id!=='string'||!UUID.test(b.request_id))
  throw C.err(400,'invalid_message_request_id');
 return {student_id,subject:b.subject.trim(),body:b.body.trim(),request_id:b.request_id.toLowerCase()};
}
async function ready(db){
 const r=await D.one(db,"SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='student_messages'");
 if(Number(r?.n)!==1)throw C.err(409,ERR);
}
async function recipientStatus(db,u,studentId){
 sender(u);
 const sid=C.id(studentId);
 await ready(db);
 // Identity is the internal students.id; student_no and roll_no are NOT account IDs.
 const record=await D.one(db,[
  'SELECT s.active AS student_active,sl.account_id,',
  'a.role AS account_role,a.active AS account_active',
  'FROM students s',
  'LEFT JOIN student_account_links sl ON sl.student_id=s.id',
  'LEFT JOIN accounts a ON a.id=sl.account_id',
  'WHERE s.id=? LIMIT 1'
 ].join(' '),[sid]);
 if(!record)throw C.err(404,'portal_student_not_found');
 let reason=null;
 if(Number(record.student_active)!==1)reason='student_inactive';
 else if(record.account_id==null)reason='student_account_not_linked';
 else if(record.account_role!=='student')reason='student_account_wrong_role';
 else if(Number(record.account_active)!==1)reason='student_account_inactive';
 return {student_id:Number(sid),available:reason===null,reason,
  // No username, credentials or portal account IDs needed by the UI.
  account_linked:record.account_id!=null};
}
async function inbox(db,u){
 pupil(u);
 await ready(db);
 const items=await D.rows(db,[
  'SELECT m.id,m.subject,m.body,m.created_at,m.read_at,',
  'a.display_name AS sender_name',
  'FROM student_messages m',
  'JOIN students s ON s.id=m.student_id AND s.active=1',
  'JOIN student_account_links sl ON sl.student_id=s.id',
  'AND sl.account_id=m.recipient_account_id',
  'JOIN accounts a ON a.id=m.sender_id',
  'WHERE m.recipient_account_id=? ORDER BY m.id DESC LIMIT 201'
 ].join(' '),[C.id(u.id)]);
 const count=await D.one(db,[
  'SELECT COUNT(*) AS n FROM student_messages m',
  'JOIN students s ON s.id=m.student_id AND s.active=1',
  'JOIN student_account_links sl ON sl.student_id=s.id',
  'AND sl.account_id=m.recipient_account_id',
  'WHERE m.recipient_account_id=? AND m.read_at IS NULL'
 ].join(' '),[C.id(u.id)]);
 return {items:items.slice(0,200).map(x=>({...x,id:Number(x.id)})),
  unread:Number(count?.n||0),has_more:items.length>200};
}
async function sent(db,u){
 sender(u);
 await ready(db);
 const items=await D.rows(db,[
  'SELECT m.id,m.student_id,m.subject,m.body,m.created_at,m.read_at,',
  's.full_name,s.student_no,c.label AS classroom_label',
  'FROM student_messages m JOIN students s ON s.id=m.student_id',
  'JOIN classrooms c ON c.id=s.classroom_id',
  'WHERE m.sender_id=? ORDER BY m.id DESC LIMIT 201'
 ].join(' '),[C.id(u.id)]);
 return {items:items.slice(0,200).map(x=>({...x,
  id:Number(x.id),student_id:Number(x.student_id),push_delivered:0})),
  has_more:items.length>200};
}
async function markRead(pool,u,id){
 pupil(u);
 const messageId=C.id(id);
 return D.tx(pool,async db=>{
  await ready(db);
  const row=await D.one(db,[
   'SELECT m.id,m.read_at FROM student_messages m',
   'JOIN students s ON s.id=m.student_id AND s.active=1',
   'JOIN student_account_links sl ON sl.student_id=s.id',
   'AND sl.account_id=m.recipient_account_id',
   'WHERE m.id=? AND m.recipient_account_id=? FOR UPDATE'
  ].join(' '),[messageId,C.id(u.id)]);
  if(!row)throw C.err(404,'student_message_not_found');
  if(row.read_at)return {ok:true,id:Number(messageId),already_read:true};
  await db.execute('UPDATE student_messages SET read_at=UTC_TIMESTAMP() WHERE id=? AND read_at IS NULL',[messageId]);
  return {ok:true,id:Number(messageId),already_read:false};
 });
}
async function send(pool,u,body,mount='/'){
 sender(u);
 const b=validate(body);
 if(mount!=='/'&&(!/^\/[a-z0-9/-]+$/.test(mount)||mount.includes('..')||
   mount.includes('//')||mount.endsWith('/')))throw C.err(400,'invalid_app_mount');
 return D.tx(pool,async db=>{
  await ready(db);
  const prior=await D.one(db,[
   'SELECT id,student_id,subject,body FROM student_messages',
   'WHERE sender_id=? AND request_id=? FOR UPDATE'
  ].join(' '),[C.id(u.id),b.request_id]);
  if(prior){
   if(String(prior.student_id)!==b.student_id||prior.subject!==b.subject||prior.body!==b.body)
    throw C.err(409,'student_message_request_conflict');
   return {ok:true,id:Number(prior.id),already_sent:true,push_devices:0,push_queued:false};
  }
  const target=await D.one(db,[
   'SELECT sl.account_id FROM students s',
   'JOIN student_account_links sl ON sl.student_id=s.id',
   "JOIN accounts a ON a.id=sl.account_id AND a.role='student' AND a.active=1",
   'WHERE s.id=? AND s.active=1 FOR UPDATE'
  ].join(' '),[b.student_id]);
  if(!target)throw C.err(409,'student_message_recipient_unavailable');
  let inserted;
  try{
   [inserted]=await db.execute([
    'INSERT INTO student_messages',
    '(student_id,recipient_account_id,sender_id,request_id,subject,body)',
    'VALUES(?,?,?,?,?,?)'
   ].join(' '),[b.student_id,target.account_id,C.id(u.id),
    b.request_id,b.subject,b.body]);
  }catch(e){
   if(e?.code==='ER_DUP_ENTRY')throw C.err(409,'student_message_request_conflict');
   throw e;
  }
  const messageId=Number(inserted.insertId);
  // Only an eligible, subscribed student device can receive an OUTBOX event.
  // This does not mean a Push service is deployed or that a device received it.
  const policy=await D.one(db,
   "SELECT setting_value FROM app_settings WHERE setting_key='school_push_message'");
  let devices=0;
  if(policy?.setting_value!=='0'){
   const count=await D.one(db,[
    'SELECT COUNT(*) AS n FROM push_subscriptions ps',
    'LEFT JOIN notification_preferences np ON np.account_id=ps.account_id',
    "AND np.event_key='message'",
    'WHERE ps.account_id=? AND ps.active=1 AND COALESCE(np.enabled,1)=1'
   ].join(' '),[target.account_id]);
   devices=Number(count?.n||0);
   if(devices){
    await db.execute([
     'INSERT INTO notification_outbox',
     '(recipient_id,event_key,title,body,url) VALUES(?,?,?,?,?)'
    ].join(' '),[target.account_id,'message',
     'มีข้อความใหม่จากโรงเรียน','กรุณาเข้าสู่ระบบนักเรียนเพื่ออ่านข้อความ',
     (mount==='/'?'':mount)+'/?login=student&student_message='+messageId]);
   }
  }
  await D.log(db,C.id(u.id),'student_message_sent','student_messages',messageId);
  return {ok:true,id:messageId,already_sent:false,push_devices:devices,push_queued:devices>0};
 });
}
module.exports={validate,ready,recipientStatus,inbox,sent,markRead,send};

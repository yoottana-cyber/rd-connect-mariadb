'use strict';
// Existing admin schoolwide push switches, backed by MariaDB app_settings.
// A switch controls future eligibility, NOT device consent or dispatcher setup.
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
const EVENTS=Object.freeze([
 {key:'attendance_daily',group:'การเข้าเรียน',label:'แจ้งสถานะการเข้าเรียนรายวัน'},
 {key:'attendance_reminder',group:'การเข้าเรียน',label:'เตือนครูที่ปรึกษาเช็คชื่อรายวัน'},
 {key:'truancy',group:'การเข้าเรียน',label:'แจ้งหนีเรียนรายคาบ'},
 {key:'late',group:'การเข้าเรียน',label:'แจ้งมาสายผ่าน QR'},
 {key:'behavior',group:'พฤติกรรมและการติดตาม',label:'แจ้งตักเตือนและหักคะแนน (นักเรียน ครูที่ปรึกษา ผู้ปกครอง)'},
 {key:'score',group:'พฤติกรรมและการติดตาม',label:'แจ้งการบันทึกคะแนน'},
 {key:'message',group:'ข้อความโรงเรียน',label:'มีข้อความใหม่ถึงบัญชีนักเรียน'}
]);
function keyName(key){
 if(!EVENTS.some(e=>e.key===key))throw C.err(400,'invalid_push_policy_key');
 return 'school_push_'+key;
}
async function isEnabled(db,eventKey){
 // Unrecognized event types do not get a new implicit permission.
 if(!EVENTS.some(e=>e.key===eventKey))return false;
 const setting=await D.one(db,'SELECT setting_value FROM app_settings WHERE setting_key=?',
  [keyName(eventKey)]);
 return setting?.setting_value!=='0';
}
async function list(db,u){
 S.admin(u);
 const keys=EVENTS.map(e=>keyName(e.key));
 const rows=await D.rows(db,'SELECT setting_key,setting_value FROM app_settings WHERE setting_key IN ('+
  keys.map(()=>'?').join(',')+')',keys);
 const values=new Map(rows.map(r=>[r.setting_key,String(r.setting_value)]));
 return {items:EVENTS.map(e=>({...e,enabled:values.get(keyName(e.key))!=='0'})),
  // Dispatcher currently requires a separate LAB-only opt-in. A toggle alone
  // does not confirm that a Push worker is running or delivering.
  dispatcher_confirmed:false};
}
async function save(pool,u,body){
 S.admin(u);
 if(!body||typeof body!=='object'||Array.isArray(body)||
    Object.keys(body).length!==2||typeof body.enabled!=='boolean')
  throw C.err(400,'invalid_push_policy_request');
 const setting=keyName(body.key),value=body.enabled?'1':'0';
 return D.tx(pool,async db=>{
  const old=await D.one(db,'SELECT setting_value FROM app_settings WHERE setting_key=? FOR UPDATE',[setting]);
  if(old?.setting_value===value)return {ok:true,unchanged:true,enabled:body.enabled};
  await db.execute('INSERT INTO app_settings(setting_key,setting_value) VALUES(?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)',[setting,value]);
  // Pending events of this type are no longer eligible. The existing outbox
  // enum has no "suppressed" value; failed means not delivered, and the audit
  // records the intentional policy suppression.
  if(!body.enabled){
   await db.execute("UPDATE notification_outbox SET state='failed' WHERE event_key=? AND state='queued'",[body.key]);
  }
  await D.log(db,u.id,body.enabled?'school_push_policy_enabled':'school_push_policy_disabled','app_settings',setting);
  return {ok:true,enabled:body.enabled,unchanged:false};
 });
}
// Explicit Admin action; never automatically changes school settings on Deploy.
// Transactional and auditable; enabling applies to FUTURE events only.
async function saveAll(pool,u,body){
 S.admin(u);
 if(!body||typeof body!=='object'||Array.isArray(body)||
   Object.keys(body).length!==1||typeof body.enabled!=='boolean')
  throw C.err(400,'invalid_push_policy_request');
 const value=body.enabled?'1':'0';
 return D.tx(pool,async db=>{
  const keys=EVENTS.map(e=>keyName(e.key));
  for(const key of keys)await db.execute(
   'INSERT INTO app_settings(setting_key,setting_value) VALUES(?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)',
   [key,value]);
  if(!body.enabled)await db.execute(
   "UPDATE notification_outbox SET state='failed' WHERE state='queued' AND event_key IN ("+
   EVENTS.map(()=>'?').join(',')+')',
   EVENTS.map(e=>e.key));
  await D.log(db,u.id,body.enabled?'school_push_all_enabled':'school_push_all_disabled',
   'app_settings','school_push_bulk');
  return {ok:true,enabled:body.enabled,updated:keys.length,
   delivery_confirmed:false,replayed:false};
 });
}
module.exports={EVENTS,keyName,isEnabled,list,save,saveAll};

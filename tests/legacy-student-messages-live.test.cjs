'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Msg=require('../src/legacy-student-messages-live.cjs');
const D=require('../src/database.cjs');
const admin={id:1,role:'admin'},affairs={id:5,role:'affairs'},teacher={id:7,role:'teacher'},
 student={id:11,role:'student'},guardian={id:12,role:'guardian'};
const uuid='68c1d938-a334-46ab-80a1-7224b4a87c02';
const payload={student_id:99,subject:'พบฝ่ายกิจการนักเรียน',body:'ขอให้มาติดต่อช่วงพักกลางวัน',request_id:uuid};
function mock(overrides={}){
 const original={one:D.one,rows:D.rows,tx:D.tx,log:D.log},calls=[];
 const db={async execute(sql,args=[]){calls.push({type:'execute',sql,args});
  if(overrides.execute)return overrides.execute(sql,args);
  return [{insertId:333,affectedRows:1}];
 }};
 D.one=async(_db,sql,args=[])=>{
  calls.push({type:'one',sql,args});
  if(overrides.one)return overrides.one(sql,args);
  if(sql.includes('information_schema.TABLES'))return {n:overrides.missing?0:1};
  if(sql.includes('WHERE sender_id=? AND request_id=?'))return overrides.prior||null;
  if(sql.includes('SELECT sl.account_id FROM students'))return overrides.target===false?null:{account_id:11};
  if(sql.includes("setting_key='school_push_message'"))return {setting_value:overrides.policyOff?'0':'1'};
  if(sql.includes('FROM push_subscriptions ps'))return {n:overrides.devices??1};
  if(sql.includes('SELECT m.id,m.read_at FROM student_messages'))return overrides.readRow===false?null:
   {id:15,read_at:overrides.readAt||null};
  if(sql.includes('COUNT(*) AS n FROM student_messages'))return {n:3};
  return null;
 };
 D.rows=async(_db,sql,args=[])=>{
  calls.push({type:'rows',sql,args});
  if(overrides.rows)return overrides.rows(sql,args);
  if(sql.includes('FROM student_messages m'))return [{id:15,subject:'พบครู',body:'ข้อความตัวอย่าง',
   sender_name:'ฝ่ายกิจการ',created_at:'2026-11-05 10:10:00',read_at:null}];
  return [];
 };
 D.tx=async(_p,fn)=>{calls.push({type:'transaction'});return fn(db)};
 D.log=async(_db,actor,action,entity,id)=>{calls.push({type:'audit',actor,action,entity,id})};
 return {calls,restore(){Object.assign(D,original)}};
}
test('only admin/affairs can write and see their own sent records; only students can view inbox',async()=>{
 const m=mock({one(){throw Error('no DB')},rows(){throw Error('no DB')}});
 try{
  for(const u of [teacher,guardian,student]){
   await assert.rejects(()=>Msg.send({},u,payload),{code:'affairs_only'});
   await assert.rejects(()=>Msg.sent({},u),{code:'affairs_only'});
  }
  for(const u of [admin,affairs,guardian,teacher]){
   await assert.rejects(()=>Msg.inbox({},u),{code:'student_only'});
   await assert.rejects(()=>Msg.markRead({},u,14),{code:'student_only'});
  }
  assert.equal(m.calls.length,0);
 }finally{m.restore()}
});
test('all student message inputs are whitelisted, typed, and have a client UUID',()=>{
 const clean=Msg.validate({...payload});
 assert.equal(clean.student_id,'99');
 assert.equal(clean.request_id,uuid);
 for(const b of [
  {...payload,extra:'bad'}, {...payload,request_id:'bad'},
  {...payload,subject:'x'}, {...payload,body:'hi'},
  {...payload,subject:'hello<script>'},{...payload,body:'Hello\u0000world'},
  {...payload,student_id:'0'}, {...payload,student_id:'999999999999999999999'}
 ])assert.throws(()=>Msg.validate(b));
});
test('sender-only history never exposes another staff account or student password fields',async()=>{
 const m=mock();
 try{
  const r=await Msg.sent({},affairs);
  assert.equal(r.items[0].id,15);
  assert.equal(r.items[0].push_delivered,0);
  const query=m.calls.find(c=>c.type==='rows');
  assert.deepEqual(query.args,['5']);
  assert.match(query.sql,/WHERE m.sender_id=\?/);
  assert.doesNotMatch(query.sql,/password_hash|password_salt/);
 }finally{m.restore()}
});
test('student inbox is bound to own active account and lists read/unread without guardian data',async()=>{
 const m=mock();
 try{
  const data=await Msg.inbox({},student);
  assert.equal(data.items[0].id,15);
  assert.equal(data.unread,3);
  assert.equal(data.has_more,false);
  const q=m.calls.find(c=>c.type==='rows');
  assert.deepEqual(q.args,['11']);
  assert.match(q.sql,/WHERE m.recipient_account_id=\?/);
  assert.match(q.sql,/sl.account_id=m.recipient_account_id/);
  assert.match(q.sql,/s.active=1/);
  assert.doesNotMatch(q.sql,/guardian_student_links/);
  assert.ok(!m.calls.some(c=>c.type==='execute'));
 }finally{m.restore()}
});
test('read receipt can update only the signed-in student account and remains idempotent',async()=>{
 const m=mock();
 try{
  const out=await Msg.markRead({},student,'15');
  assert.deepEqual(out,{ok:true,id:15,already_read:false});
  const lock=m.calls.find(c=>c.type==='one'&&c.sql.includes('SELECT m.id,m.read_at'));
  assert.deepEqual(lock.args,['15','11']);
  assert.match(lock.sql,/FOR UPDATE/);
  const writes=m.calls.filter(c=>c.type==='execute');
  assert.equal(writes.length,1);
  assert.match(writes[0].sql,/SET read_at=UTC_TIMESTAMP\(\)/);
  const audits=m.calls.filter(c=>c.type==='audit');
  assert.equal(audits.length,0);
 }finally{m.restore()}
 const read=mock({readAt:'2026-11-05 10:32:00'});
 try{
  assert.equal((await Msg.markRead({},student,15)).already_read,true);
  assert.equal(read.calls.filter(c=>c.type==='execute').length,0);
 }finally{read.restore()}
 const missing=mock({readRow:false});
 try{
  await assert.rejects(()=>Msg.markRead({},student,15),{code:'student_message_not_found'});
  assert.equal(missing.calls.filter(c=>c.type==='execute').length,0);
 }finally{missing.restore()}
});
test('sending inserts one private message, queues generic Push only to consenting student device',async()=>{
 const m=mock({devices:2});
 try{
  const sent=await Msg.send({},affairs,payload,'/web/rd-connect-rebuild-lab');
  assert.deepEqual(sent,{ok:true,id:333,already_sent:false,push_devices:2,push_queued:true});
  const writes=m.calls.filter(c=>c.type==='execute');
  assert.equal(writes.length,2);
  assert.match(writes[0].sql,/INSERT INTO student_messages/);
  assert.deepEqual(writes[0].args,[ '99',11,'5',uuid,payload.subject,payload.body ]);
  assert.match(writes[1].sql,/INSERT INTO notification_outbox/);
  assert.equal(writes[1].args[0],11);
  assert.equal(writes[1].args[1],'message');
  assert.match(writes[1].args[4],/student_message=333/);
  assert.doesNotMatch(writes[1].args.join(' '),/พักกลางวัน|พบฝ่ายกิจการนักเรียน/);
  const check=m.calls.find(c=>c.type==='one'&&c.sql.includes('FROM push_subscriptions ps'));
  assert.deepEqual(check.args,[11]);
  assert.match(check.sql,/np.event_key='message'/);
  assert.ok(!m.calls.some(c=>c.sql&&/DELETE FROM (?:students|accounts|attendance)/.test(c.sql)));
  assert.deepEqual(m.calls.filter(c=>c.type==='audit').map(c=>c.action),['student_message_sent']);
 }finally{m.restore()}
});
test('no consent or school message policy OFF saves inbox message but never queues Push',async()=>{
 for(const opts of [{devices:0},{policyOff:true,devices:3}]){
  const m=mock(opts);
  try{
   const r=await Msg.send({},admin,payload,'/');
   assert.equal(r.push_queued,false);
   assert.equal(r.push_devices,0);
   assert.equal(m.calls.filter(c=>c.type==='execute').length,1);
   assert.ok(!m.calls.some(c=>c.sql?.includes('INSERT INTO notification_outbox')));
  }finally{m.restore()}
 }
});
test('inactive student or unlinked account cannot receive messages',async()=>{
 const m=mock({target:false});
 try{
  await assert.rejects(()=>Msg.send({},affairs,payload),{
   code:'student_message_recipient_unavailable'});
  assert.equal(m.calls.filter(c=>c.type==='execute').length,0);
 }finally{m.restore()}
});
test('repeat request is idempotent and a conflicting payload cannot overwrite existing content',async()=>{
 const prior={id:111,student_id:99,subject:payload.subject,body:payload.body};
 const m=mock({prior});
 try{
  const r=await Msg.send({},affairs,payload);
  assert.equal(r.already_sent,true);
  assert.equal(r.id,111);
  assert.equal(m.calls.filter(c=>c.type==='execute').length,0);
  await assert.rejects(()=>Msg.send({},affairs,{...payload,body:'ข้อความใหม่ไม่เหมือนเดิม'}),
   {code:'student_message_request_conflict'});
  assert.equal(m.calls.filter(c=>c.type==='execute').length,0);
 }finally{m.restore()}
});
test('missing 008 SQL migration reports an error, not a fake empty inbox or success',async()=>{
 const m=mock({missing:true});
 try{
  await assert.rejects(()=>Msg.inbox({},student),{code:'student_messages_schema_not_installed'});
  await assert.rejects(()=>Msg.send({},affairs,payload),{code:'student_messages_schema_not_installed'});
  assert.equal(m.calls.filter(c=>c.type==='execute').length,0);
 }finally{m.restore()}
});
test('original student portal and affairs send/read routes use cookie and CSRF; no bearer',async()=>{
 const script=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 const base='/web/rd-connect-rebuild-lab/',calls=[],csrf='a'.repeat(64);
 function win(role){
  const window={fetch:async(url,init={})=>{
   const route=String(url).slice((base+'api/').length);calls.push({route,init});
   const body=['portal/auth/me','me'].includes(route)?{account:{id:7,role,username:'u'},csrf}:
    {ok:true,items:[],unread:0};
   return new Response(JSON.stringify(body),{headers:{'Content-Type':'application/json'}});
  }};
  vm.runInNewContext(script,{window,
   document:{currentScript:{src:'https://ratsada.ac.th'+base+'compat-preview.js'}},
   location:{origin:'https://ratsada.ac.th',href:'https://ratsada.ac.th'+base},
   URL,Headers,Response,console});
  return window;
 }
 const studentWindow=win('student');
 assert.equal((await studentWindow.fetch(base+'api/portal/messages')).status,200);
 assert.equal((await studentWindow.fetch(base+'api/portal/messages/15/read',{method:'POST'})).status,200);
 assert.deepEqual(calls.map(c=>c.route),[
  'legacy-preview/portal/messages','portal/auth/me','legacy-preview/portal/messages/15/read'
 ]);
 assert.equal(calls[2].init.headers.get('X-RD-CSRF'),csrf);
 assert.equal(calls[2].init.credentials,'same-origin');
 assert.equal(calls[2].init.headers.has('Authorization'),false);
 calls.length=0;
 const affairsWindow=win('affairs');
 assert.equal((await affairsWindow.fetch(base+'api/affairs/messages/sent')).status,200);
 assert.equal((await affairsWindow.fetch(base+'api/affairs/messages/send',{method:'POST',
  headers:{Authorization:'Bearer ignore'},body:JSON.stringify(payload)})).status,200);
 assert.deepEqual(calls.map(c=>c.route),[
  'legacy-preview/affairs/messages/sent','me','legacy-preview/affairs/messages/send'
 ]);
 assert.equal(calls[2].init.headers.get('X-RD-CSRF'),csrf);
 assert.equal(calls[2].init.headers.has('Authorization'),false);
});
test('guardian or teacher cannot cross-submit messages through browser bridge',async()=>{
 const script=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 for(const [role,route,method] of [
  ['guardian','portal/messages/15/read','POST'],['teacher','affairs/messages/send','POST']
 ]){
  const base='/web/rd-connect-rebuild-lab/',calls=[];
  const window={fetch:async(url)=>{
   calls.push(String(url));
   return new Response(JSON.stringify({account:{id:4,role},csrf:'f'.repeat(64)}),{
    headers:{'Content-Type':'application/json'}});
  }};
  vm.runInNewContext(script,{window,
   document:{currentScript:{src:'https://ratsada.ac.th'+base+'compat-preview.js'}},
   location:{origin:'https://ratsada.ac.th',href:'https://ratsada.ac.th'+base},
   URL,Headers,Response,console});
  const response=await window.fetch(base+'api/'+route,{
   method,body:JSON.stringify(payload)});
  assert.equal(response.status,403);
  assert.equal(calls.length,1);
 }
});
test('served original UI generates message UUID and does not claim Push delivered',()=>{
 const ui=require('../src/legacy-live-ui.cjs');
 const affairs=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/student-affairs.js'),'utf8');
 const served=ui.cleanLiveUi('student-affairs.js',affairs);
 assert.match(served,/request_id:state\.messageRequestId/);
 assert.match(served,/state\.messageRequestId=crypto\.randomUUID\(\)/);
 assert.match(served,/RD_CARE_AFFAIRS_MESSAGE_STABLE_RETRY_V1/);
 assert.doesNotMatch(served,/request_id:crypto\.randomUUID\(\)/);
 assert.match(served,/เข้าคิว Push \(ยังไม่ยืนยันการส่งถึงอุปกรณ์\)/);
 assert.equal(ui.cleanLiveUi('student-affairs.js',served),served);
 const original=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/portal-ui.js'),'utf8');
 const patched=require('../src/legacy-preview.cjs').patchPortalUi(original);
 assert.equal(patched.complete,true);
 assert.doesNotMatch(patched.text,/not_supported:true/);
 assert.doesNotMatch(patched.text,/ระบบข้อความนักเรียนยังไม่รองรับ/);
});
test('008 migration is additive, private and idempotent per sender request',()=>{
 const sql=fs.readFileSync(path.resolve(__dirname,'../db/008_student_messages_live.sql'),'utf8');
 assert.match(sql,/USE ratsadaa_rebuild_lab/);
 assert.match(sql,/CREATE TABLE student_messages/);
 assert.match(sql,/UNIQUE KEY uq_student_message_sender_request \(sender_id,request_id\)/);
 for(const key of ['fk_student_messages_student','fk_student_messages_recipient','fk_student_messages_sender'])
  assert.ok(sql.includes(key));
 const statements=sql.split('\n').filter(line=>!line.trim().startsWith('--')).join('\n');
 assert.doesNotMatch(statements,/\b(?:DROP|TRUNCATE|DELETE FROM|ALTER TABLE|UPDATE)\b/i);
});

test('partial deployment does not hide a broken inbox or block attendance records',()=>{
 const preview=require('../src/legacy-preview.cjs').patchPortalUi;
 const src=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/portal-ui.js'),'utf8');
 const p=preview(src);
 assert.equal(p.complete,true);
 assert.match(p.text,/load_error:String\(error/);
 assert.match(p.text,/โหลดกล่องข้อความไม่สำเร็จ/);
 assert.doesNotMatch(p.text,/not_supported:true/);
});
test('schema verifier accepts exactly the 008 private-message extension with expected columns, unique key and FKs',async()=>{
 const Schema=require('../scripts/schema.cjs');
 function db({missingCol=false,wrongIndex=false,wrongFk=false}={}){
  return {async execute(sql,args=[]){
   if(sql.includes('FROM information_schema.TABLES'))
    return [[...Schema.TABLES,'student_messages'].map(TABLE_NAME=>({TABLE_NAME}))];
   if(sql.includes('FROM information_schema.TABLE_CONSTRAINTS'))
    return [[{n:Schema.FK+3+(wrongFk?1:0)}]];
   if(sql.includes("FROM app_settings WHERE setting_key='schema_sha256'"))
    return [[{setting_value:Schema.SHA}]];
   if(sql.includes('FROM information_schema.COLUMNS')){
    assert.deepEqual(args,['student_messages']);
    const cols=['id','student_id','recipient_account_id','sender_id','request_id',
     'subject','body','read_at','created_at'];
    return [(missingCol?cols.slice(1):cols).map(COLUMN_NAME=>({COLUMN_NAME}))];
   }
   if(sql.includes('FROM information_schema.STATISTICS')){
    assert.deepEqual(args,['student_messages']);
    return [(wrongIndex?['request_id','sender_id']:['sender_id','request_id'])
     .map(COLUMN_NAME=>({COLUMN_NAME}))];
   }
   throw Error('unexpected SQL '+sql);
  }};
 }
 const r=await Schema.verify(db());
 assert.equal(r.student_messages_installed,true);
 assert.equal(r.tables,Schema.TABLES.length+1);
 assert.equal(r.fks,Schema.FK+3);
 assert.equal(r.checksum_valid,true);
 await assert.rejects(()=>Schema.verify(db({missingCol:true})),/student_messages_schema_mismatch/);
 await assert.rejects(()=>Schema.verify(db({wrongIndex:true})),/student_messages_unique_key_missing/);
 await assert.rejects(()=>Schema.verify(db({wrongFk:true})),/schema_inventory_mismatch/);
});

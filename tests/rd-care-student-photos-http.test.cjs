'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {Readable}=require('node:stream');
const Server=require('../src/server.cjs'),C=require('../src/core.cjs');
const cfg=Server.config({RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',
 RD_DB_NAME:'ratsadaa_rebuild_lab',RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',
 RD_APP_SECRET:'x'.repeat(64),RD_LEGACY_UI_PREVIEW:'1',
 RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:'live'});
const token='a'.repeat(64),csrf='b'.repeat(64);
function jpeg(){
 const b=Buffer.alloc(160,0);
 b[0]=0xff;b[1]=0xd8;b[2]=0xff;b[3]=0xc0;
 b.writeUInt16BE(11,4);b[6]=8;b.writeUInt16BE(600,7);b.writeUInt16BE(450,9);
 b[158]=0xff;b[159]=0xd9;
 return b;
}
function fake({role='teacher',advisor=true,missing=false}={}){
 const history=[];
 const db={
  history,
  beginTransaction:async()=>{},commit:async()=>{},rollback:async()=>{},release(){},
  async execute(sql,args){
   history.push({sql,args});
   if(sql.includes('FROM sessions s JOIN accounts a'))return [[{
    id:9,role,username:'teacher9',display_name:'ครูตัวอย่าง',csrf_hash:C.sha(csrf)
   }]];
   if(sql.includes('FROM classroom_advisors WHERE classroom_id=? AND teacher_id=?'))
    return [advisor?[{ok:1}]:[]];
   if(sql.includes('FROM classroom_advisors ca JOIN classrooms c'))
    return [[{id:7,label:'ม.1/1'}]];
   if(sql.includes('FROM classrooms WHERE active=1'))return [[{id:7,label:'ม.1/1'}]];
   if(sql.includes('FROM students WHERE id=? AND active=1'))
    return [[{id:42,classroom_id:7}]];
   if(sql.includes('FROM students s LEFT JOIN student_photos p')){
    if(missing)throw Object.assign(new Error('missing'),{code:'ER_NO_SUCH_TABLE'});
    return [[{id:42,student_no:'00042',full_name:'นักเรียน ตัวอย่าง',
     roll_no:2,has_photo:1,photo_version:'20261113090000'}]];
   }
   if(sql.includes('SELECT mime_type,photo,sha256 FROM student_photos'))
    return [[{mime_type:'image/jpeg',photo:jpeg(),sha256:'f'.repeat(64)}]];
   if(sql.startsWith('DELETE FROM student_photos'))return [{affectedRows:1}];
   return [{affectedRows:1}];
  }
 };
 return db;
}
async function request(db,method,route,{session=true,csrfHeader=true,body=null}={}){
 const req=Readable.from(body===null?[]:[JSON.stringify(body)]);
 req.method=method;
 req.url=cfg.mount+route;
 req.headers={'origin':cfg.origin,
  ...(session?{cookie:'rd_session='+token}:{}),
  ...(method==='POST'?{'content-type':'application/json',
   ...(csrfHeader?{'x-rd-csrf':csrf}:{})}:{})};
 let status,headers={};
 const res={
  writeHead(n,h){status=n;headers=h},
  end(data){this.data=data}
 };
 const p={getConnection:async()=>db};
 await Server.handle(req,res,{p,cfg});
 return {status,headers,body:res.data,decoded:Buffer.isBuffer(res.data)?null:JSON.parse(String(res.data||'{}'))};
}
test('role-scoped GET includes a room and a student for the assigned advisor',async()=>{
 const db=fake();
 const a=await request(db,'GET','/api/student-photos/rooms');
 assert.equal(a.status,200);
 assert.deepEqual(a.decoded.items,[{id:7,label:'ม.1/1'}]);
 const b=await request(db,'GET','/api/student-photos/roster?classroom_id=7');
 assert.equal(b.status,200);
 assert.equal(b.decoded.items[0].student_no,'00042');
 const img=await request(db,'GET','/api/student-photos/42/image');
 assert.equal(img.status,200);
 assert.equal(img.headers['Content-Type'],'image/jpeg');
 assert.equal(img.headers['Cache-Control'],'private, no-store');
 assert.ok(Buffer.isBuffer(img.body));
});
test('unassigned teacher and portal users are denied image delivery',async()=>{
 for(const entry of [{role:'teacher',advisor:false},{role:'student'},{role:'guardian'}]){
  const db=fake(entry);
  const img=await request(db,'GET','/api/student-photos/42/image');
  assert.equal(img.status,403);
  assert.equal(db.history.some(x=>x.sql.includes('SELECT mime_type,photo,sha256')),false);
 }
});
test('all photo routes require real session cookies before reading school data',async()=>{
 const db=fake();
 const out=await request(db,'GET','/api/student-photos/42/image',{session:false});
 assert.equal(out.status,401);
 assert.equal(db.history.length,0);
 const rooms=await request(db,'GET','/api/student-photos/rooms',{session:false});
 assert.equal(rooms.status,401);
 assert.equal(db.history.length,0);
});
test('photo POST requires CSRF and exact adviser assignment',async()=>{
 for(const missingCSRF of [true,false]){
  const db=fake({advisor:missingCSRF});
  const out=await request(db,'POST','/api/student-photos/42',{
   csrfHeader:!missingCSRF,
   body:{image_base64:jpeg().toString('base64')}
  });
  assert.equal(out.status,403);
  assert.equal(db.history.some(x=>x.sql.startsWith('INSERT INTO student_photos')),false);
 }
});
test('assigned advisor saves and removes photo using existing connection and audit',async()=>{
 const db=fake();
 const saved=await request(db,'POST','/api/student-photos/42',{
  body:{image_base64:jpeg().toString('base64')}});
 assert.equal(saved.status,200);
 assert.equal(saved.decoded.ok,true);
 const deleted=await request(db,'POST','/api/student-photos/42/delete',{body:{}});
 assert.equal(deleted.status,200);
 assert.equal(deleted.decoded.removed,true);
 assert.equal(db.history.filter(x=>x.sql.includes('audit_logs')).length,2);
});
test('missing photo table reports actionable 503 instead of masking database changes',async()=>{
 const db=fake({missing:true});
 const out=await request(db,'GET','/api/student-photos/roster?classroom_id=7');
 assert.equal(out.status,503);
 assert.equal(out.decoded.error,'student_photos_table_missing');
});

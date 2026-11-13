'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {Readable}=require('node:stream');
const Server=require('../src/server.cjs'),C=require('../src/core.cjs');
const base=fs.mkdtempSync(path.join(os.tmpdir(),'rd-photo-http-'));
test.after(()=>fs.rmSync(base,{recursive:true,force:true}));
const env={RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',
 RD_DB_NAME:'ratsadaa_rebuild_lab',RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',
 RD_APP_SECRET:'x'.repeat(64),RD_LEGACY_UI_PREVIEW:'1',
 RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:'live',
 RD_STUDENT_PHOTO_DIR:path.join(base,'upload','student-photos')};
const cfg=Server.config(env),token='a'.repeat(64),csrf='b'.repeat(64);
const photo='UklGRlIAAABXRUJQVlA4IEYAAADQBACdASpQAHgAPm02mUmkIyKhIMgAgA2JaQAABje6m+jahzjKAe6m+jahzjJ/oAD+yL//6Fesvvpsf+k4go6AAAAAAAAA';
function fake({role='teacher',advisor=true}={}){
 const history=[];
 return {history,release(){},
  async execute(sql,args=[]){
   history.push({sql,args});
   if(sql.includes('FROM sessions s JOIN accounts a'))
    return [[{id:9,role,username:'teacher9',display_name:'ครูตัวอย่าง',csrf_hash:C.sha(csrf)}]];
   if(sql.includes('FROM classroom_advisors WHERE classroom_id=? AND teacher_id=?'))
    return [advisor?[{ok:1}]:[]];
   if(sql.includes('FROM classroom_advisors ca JOIN classrooms c'))
    return [[{id:7,label:'ม.1/1'}]];
   if(sql.includes('FROM classrooms WHERE active=1'))
    return [[{id:7,label:'ม.1/1'}]];
   // Unlinked portal account: no student or guardian relationship.
   if(sql.includes('FROM student_account_links sl JOIN students'))return [[]];
   if(sql.includes('FROM guardian_student_links gl JOIN students'))return [[]];
   if(sql.includes('FROM students WHERE id=? AND active=1'))
    return [[{id:42,classroom_id:7}]];
   if(sql.includes('FROM students WHERE classroom_id=? AND active=1'))
    return [[{id:42,student_no:'00042',full_name:'นักเรียน ตัวอย่าง',roll_no:2}]];
   return [{affectedRows:1}];
  }
 };
}
async function request(db,method,route,{session=true,csrfHeader=true,body=null}={}){
 const req=Readable.from(body===null?[]:[JSON.stringify(body)]);
 req.method=method;req.url=cfg.mount+route;
 req.headers={'origin':cfg.origin,
  ...(session?{cookie:'rd_session='+token}:{}),
  ...(method==='POST'?{'content-type':'application/json',
   ...(csrfHeader?{'x-rd-csrf':csrf}:{})}:{})};
 let status,headers={};
 const res={writeHead(n,h){status=n;headers=h},end(data){this.data=data}};
 await Server.handle(req,res,{p:{getConnection:async()=>db},cfg});
 return {status,headers,body:res.data,
  decoded:Buffer.isBuffer(res.data)?null:JSON.parse(String(res.data||'{}'))};
}
test('assigned advisor saves 800px-bounded WebP, lists it and sees private binary response',async()=>{
 const db=fake();
 const rooms=await request(db,'GET','/api/student-photos/rooms');
 assert.equal(rooms.status,200);
 assert.deepEqual(rooms.decoded.items,[{id:7,label:'ม.1/1'}]);
 const saved=await request(db,'POST','/api/student-photos/42',{body:{image_base64:photo}});
 assert.equal(saved.status,200);assert.equal(saved.decoded.format,'webp');
 const filename=path.join(env.RD_STUDENT_PHOTO_DIR,'42.webp');
 assert.equal(fs.readFileSync(filename).toString('base64'),photo);
 const roster=await request(db,'GET','/api/student-photos/roster?classroom_id=7');
 assert.equal(roster.status,200);assert.equal(roster.decoded.items[0].has_photo,true);
 const image=await request(db,'GET','/api/student-photos/42/image');
 assert.equal(image.status,200);
 assert.equal(image.headers['Content-Type'],'image/webp');
 assert.equal(image.headers['Cache-Control'],'private, no-store');
 assert.ok(Buffer.isBuffer(image.body));
 assert.equal(image.body.toString('base64'),photo);
 const direct=await request(db,'GET','/upload/student-photos/42.webp');
 assert.notEqual(direct.status,200);
 assert.ok(db.history.some(h=>h.sql.includes('INSERT INTO audit_logs')));
});
test('permission and CSRF checks occur before any filesystem write or image read',async()=>{
 const filename=path.join(env.RD_STUDENT_PHOTO_DIR,'42.webp');
 const original=fs.readFileSync(filename);
 for(const role of ['student','guardian']){
  const db=fake({role});
  const image=await request(db,'GET','/api/student-photos/42/image');
  assert.equal(image.status,403);
  const save=await request(db,'POST','/api/student-photos/42',{body:{image_base64:photo}});
  assert.equal(save.status,403);
 }
 for(const denied of [{advisor:false,csrfHeader:true},{advisor:true,csrfHeader:false}]){
  const db=fake({advisor:denied.advisor});
  const save=await request(db,'POST','/api/student-photos/42',{
   csrfHeader:denied.csrfHeader,body:{image_base64:photo}});
  assert.equal(save.status,403);
 }
 assert.deepEqual(fs.readFileSync(filename),original);
});
test('photo routes require the authentication cookie; no SQL queries without it',async()=>{
 const db=fake();
 for(const route of ['/api/student-photos/rooms','/api/student-photos/roster?classroom_id=7',
  '/api/student-photos/42/image']){
  const out=await request(db,'GET',route,{session:false});
  assert.equal(out.status,401);
 }
 assert.equal(db.history.length,0);
});
test('photo removal unlinks only this student file and preserves registry',async()=>{
 const db=fake();
 const del=await request(db,'POST','/api/student-photos/42/delete',{body:{}});
 assert.equal(del.status,200);assert.equal(del.decoded.removed,true);
 const second=await request(db,'POST','/api/student-photos/42/delete',{body:{}});
 assert.equal(second.status,200);assert.equal(second.decoded.removed,false);
 assert.equal(fs.existsSync(path.join(env.RD_STUDENT_PHOTO_DIR,'42.webp')),false);
 const image=await request(db,'GET','/api/student-photos/42/image');
 assert.equal(image.status,404);
 assert.equal(db.history.some(h=>h.sql.includes('student_photos')),false);
});
test('no database photos table is needed for a fresh room roster',async()=>{
 const db=fake();
 const out=await request(db,'GET','/api/student-photos/roster?classroom_id=7');
 assert.equal(out.status,200);
 assert.equal(out.decoded.items[0].has_photo,false);
});

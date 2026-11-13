'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),child=require('node:child_process');
const Photos=require('../src/rd-care-student-photos.cjs');
const Root=path.resolve(__dirname,'..');
const C=require('../src/core.cjs');
function jpeg(){
 const b=Buffer.alloc(160,0);
 b[0]=0xff;b[1]=0xd8;b[2]=0xff;b[3]=0xc0;
 b.writeUInt16BE(11,4);b[6]=8;
 b.writeUInt16BE(600,7);b.writeUInt16BE(450,9);
 b[158]=0xff;b[159]=0xd9;
 return b;
}
const sample=()=>({image_base64:jpeg().toString('base64')});
function fakeDb({advisor=true,photos=true}={}){
 const history=[];
 const db={
  history,beginTransaction:async()=>{},commit:async()=>{},rollback:async()=>{},
  release(){},
  async execute(sql,args=[]){
   history.push({sql,args});
   if(sql.includes('FROM students WHERE id=? AND active=1'))return [[{id:42,classroom_id:7}]];
   if(sql.includes('FROM classroom_advisors WHERE classroom_id=? AND teacher_id=?'))
    return [advisor?[{ok:1}]:[]];
   if(sql.startsWith('DELETE FROM student_photos'))return [{affectedRows:photos?1:0}];
   if(sql.includes('FROM student_photos WHERE student_id=?'))
    return [photos?[{mime_type:'image/jpeg',photo:jpeg(),sha256:'f'.repeat(64)}]:[]];
   if(sql.includes('FROM students s LEFT JOIN student_photos p'))
    return [[{id:42,student_no:'12345',full_name:'นักเรียนตัวอย่าง',
      roll_no:5,has_photo:photos?1:0,photo_version:'20261113090000'}]];
   if(sql.includes('FROM classroom_advisors ca JOIN classrooms c'))
    return [[{id:7,label:'ม.1/1'}]];
   if(sql.includes('FROM classrooms WHERE active=1'))return [[{id:7,label:'ม.1/1'}]];
   return [{affectedRows:1}];
  }
 };
 return db;
}
test('only canonical, bounded JPEG uploads are accepted',()=>{
 const x=Photos.decodeImage(sample());
 assert.equal(x.width,450);assert.equal(x.height,600);
 assert.equal(x.buffer.length,160);
 assert.equal(x.sha256.length,64);
 for(const invalid of [null,{},[],{image_base64:'AAAA'}, {image_base64:'AA=='},
  {image_base64:'data:image/jpeg;base64,AAAA'}, {image_base64:'abc',type:'jpeg'}]){
  assert.throws(()=>Photos.decodeImage(invalid));
 }
 const oversize=jpeg().toString('base64').repeat(2500);
 assert.throws(()=>Photos.decodeImage({image_base64:oversize}));
 const bad=jpeg();bad.writeUInt16BE(3000,9);
 assert.throws(()=>Photos.decodeImage({image_base64:bad.toString('base64')}),
  e=>e.code==='photo_invalid_dimensions');
});
test('a timetabled teacher without classroom_advisors link cannot see or edit portraits',async()=>{
 const u={id:9,role:'teacher'},db=fakeDb({advisor:false});
 await assert.rejects(Photos.advisorRoom(db,u,7),e=>e.status===403);
 await assert.rejects(Photos.roster(db,u,7),e=>e.status===403);
 await assert.rejects(Photos.read(db,u,42),e=>e.status===403);
 await assert.rejects(Photos.write(db,u,42,sample()),e=>e.status===403);
 assert.equal(db.history.some(x=>x.sql.includes('INSERT INTO student_photos')),false);
});
test('advisor can list only assigned room, update and remove own students, with audit',async()=>{
 const db=fakeDb(),u={id:9,role:'teacher'};
 assert.deepEqual((await Photos.rooms(db,u)).items,[{id:7,label:'ม.1/1'}]);
 const list=await Photos.roster(db,u,7);
 assert.equal(list.items[0].has_photo,true);
 const saved=await Photos.write(db,u,42,sample());
 assert.equal(saved.student_id,42);
 assert.ok(db.history.some(x=>x.sql.includes('INSERT INTO student_photos')));
 const image=await Photos.read(db,u,42);
 assert.ok(Buffer.isBuffer(image.bytes));
 const removed=await Photos.remove(db,u,42,{});
 assert.equal(removed.removed,true);
 assert.ok(db.history.some(x=>x.sql.includes('audit_logs')&&
  x.args[1]==='student_photo_saved'));
 assert.ok(db.history.some(x=>x.sql.includes('audit_logs')&&
  x.args[1]==='student_photo_removed'));
});
test('admin has school-wide scope; students, guardians and invalid input do not',async()=>{
 const admin={id:1,role:'admin'};
 assert.equal((await Photos.rooms(fakeDb(),admin)).items.length,1);
 assert.equal((await Photos.roster(fakeDb(),admin,7)).items.length,1);
 for(const role of ['student','guardian']){
  const u={id:4,role};
  await assert.rejects(Photos.rooms(fakeDb(),u),e=>e.status===403);
  await assert.rejects(Photos.read(fakeDb(),u,42),e=>e.status===403);
 }
 await assert.rejects(Photos.remove(fakeDb(),admin,42,{confirm:true}),
  e=>e.status===400);
});
test('school photo writes use the existing authenticated DB connection, not a second pool connection',()=>{
 const server=fs.readFileSync(path.join(Root,'src/server.cjs'),'utf8');
 const code=fs.readFileSync(path.join(Root,'src/rd-care-student-photos.cjs'),'utf8');
 assert.match(server,/StudentPhotos\.write\(db,u/);
 assert.match(server,/StudentPhotos\.remove\(db,u/);
 assert.match(code,/await db\.beginTransaction\(\)/);
 assert.match(code,/await db\.commit\(\)/);
 assert.match(code,/await db\.rollback\(\)/);
 assert.doesNotMatch(code,/D\.tx\(pool|pool\.getConnection/);
});
test('private photo API, CSRF-gated mutations and original LIVE UI assets are wired',()=>{
 const server=fs.readFileSync(path.join(Root,'src/server.cjs'),'utf8');
 const preview=fs.readFileSync(path.join(Root,'src/legacy-preview.cjs'),'utf8');
 const client=fs.readFileSync(path.join(Root,'src/rd-care-student-photos-addon.js'),'utf8');
 const css=fs.readFileSync(path.join(Root,'src/rd-care-student-photos.css'),'utf8');
 const migration=fs.readFileSync(path.join(Root,'db/012_student_photos_live.sql'),'utf8');
 assert.match(server,/const StudentPhotos=require/);
 assert.match(server,/if\(req.method==='POST'\)csrf\(req,u\)/);
 assert.match(server,/StudentPhotos\.roster\(db,u/);
 assert.match(server,/StudentPhotos\.write\(db,u/);
 assert.match(server,/StudentPhotos\.remove\(db,u/);
 assert.match(server,/StudentPhotos\.read\(db,u/);
 assert.match(server,/Cross-Origin-Resource-Policy/);
 assert.match(preview,/student-photo-addon\.js\?rd_photo=20261113a/);
 assert.match(preview,/student-photo-addon\.css\?rd_photo=20261113a/);
 assert.match(client,/createImageBitmap/);
 assert.match(client,/canvas\.toBlob/);
 assert.match(client,/api\/student-photos\/roster/);
 assert.match(client,/X-RD-CSRF/);
 assert.match(css,/max-width:780px/);
 assert.match(migration,/CREATE TABLE IF NOT EXISTS student_photos/);
 assert.match(migration,/FOREIGN KEY\(student_id\)/);
 assert.doesNotMatch(client,/innerHTML\s*=/);
 child.execFileSync(process.execPath,['--check',
  path.join(Root,'src/rd-care-student-photos-addon.js')]);
});
test('LIVE original UI serves optional addon assets without database access',async()=>{
 const Server=require('../src/server.cjs');
 const cfg=Server.config({RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',
  RD_DB_NAME:'ratsadaa_rebuild_lab',RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',
  RD_APP_SECRET:'x'.repeat(64),RD_LEGACY_UI_PREVIEW:'1',
  RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:'live'});
 async function get(pathname){
  return new Promise((resolve,reject)=>{
   const req={method:'GET',url:'/web/rd-connect-rebuild-lab'+pathname,headers:{}};
   let status=0,headers={};
   const res={writeHead(code,h){status=code;headers=h},end(data){resolve({status,headers,body:data})}};
   Server.handle(req,res,{cfg,p:{getConnection(){throw Error('No database during static asset access')}}})
    .catch(reject);
  });
 }
 const html=await get('/');
 assert.equal(html.status,200);
 assert.match(String(html.body),/student-photo-addon\.js/);
 assert.match(String(html.body),/student-photo-addon\.css/);
 const js=await get('/student-photo-addon.js');
 assert.equal(js.status,200);
 assert.match(js.headers['Content-Type'],/javascript/);
 const css=await get('/student-photo-addon.css');
 assert.equal(css.status,200);
 assert.match(css.headers['Content-Type'],/text\/css/);
});

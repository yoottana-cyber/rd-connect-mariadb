'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),child=require('node:child_process');
const Photos=require('../src/rd-care-student-photos.cjs');
const Root=path.resolve(__dirname,'..');
const env={RD_STUDENT_PHOTO_DIR:path.join(fs.mkdtempSync(path.join(os.tmpdir(),'rd-photo-unit-')),'student-photos')};
test.after(()=>fs.rmSync(path.dirname(env.RD_STUDENT_PHOTO_DIR),{recursive:true,force:true}));
const JPG64='UklGRlIAAABXRUJQVlA4IEYAAADQBACdASpQAHgAPm02mUmkIyKhIMgAgA2JaQAABje6m+jahzjKAe6m+jahzjJ/oAD+yL//6Fesvvpsf+k4go6AAAAAAAAA';
const JPG64B='UklGRlwAAABXRUJQVlA4IFAAAAAQBQCdASpQAHgAPm02mUmkIyKhIMgAgA2JaQB2AAAPRRtQ5xlAPdTfRtQ5xlAPdTbgAPGP/xvN5rZx///YO//Qd/+g7/ZS0GlE7hAAAAAAAA==';
const sample=()=>({image_base64:JPG64});
function fakeDb({advisor=true}={}){
 const history=[];
 return {history,async execute(sql,args=[]){
  history.push({sql,args});
  // Unlinked portal account must fail authorization, not the fake DB parser.
  if(sql.includes('FROM student_account_links sl JOIN students'))return [[]];
  if(sql.includes('FROM guardian_student_links gl JOIN students'))return [[]];
  if(sql.includes('FROM students WHERE id=? AND active=1'))return [[{id:42,classroom_id:7}]];
  if(sql.includes('FROM classroom_advisors WHERE classroom_id=? AND teacher_id=?'))
   return [advisor?[{ok:1}]:[]];
  if(sql.includes('FROM students WHERE classroom_id=? AND active=1'))
   return [[{id:42,student_no:'00042',full_name:'นักเรียนตัวอย่าง',roll_no:5}]];
  if(sql.includes('FROM classroom_advisors ca JOIN classrooms c'))
   return [[{id:7,label:'ม.1/1'}]];
  if(sql.includes('FROM classrooms WHERE active=1'))return [[{id:7,label:'ม.1/1'}]];
  return [{affectedRows:1}];
 }};
}
test('accept real WebP at fixed width, reject JPEG, spoofed headers and oversized images',()=>{
 const out=Photos.decodeImage(sample());
 assert.deepEqual({width:out.width,height:out.height},{width:80,height:120});
 assert.equal(out.buffer.toString('base64'),JPG64);
 assert.equal(out.sha256.length,64);
 for(const invalid of [null,{},[],{image_base64:'AAAA'},
  {image_base64:'data:image/webp;base64,AAAA'},
  {image_base64:Buffer.from('not webp').toString('base64')},
  {image_base64:'abc',type:'image/webp'}])
  assert.throws(()=>Photos.decodeImage(invalid));
 const tooWide=Buffer.from(JPG64,'base64');tooWide.writeUInt16LE(801,26);
 assert.throws(()=>Photos.decodeImage({image_base64:tooWide.toString('base64')}),
  e=>e.code==='photo_invalid_dimensions');
 const invalidRiff=Buffer.from(JPG64,'base64');invalidRiff.writeUInt32LE(100,4);
 assert.throws(()=>Photos.decodeImage({image_base64:invalidRiff.toString('base64')}),
  e=>e.code==='photo_must_be_webp');
 assert.throws(()=>Photos.decodeImage({image_base64:JPG64.repeat(10000)}));
});
test('timetabled teachers without an actual advisor assignment have no photo privileges',async()=>{
 const u={id:9,role:'teacher'},db=fakeDb({advisor:false});
 await assert.rejects(Photos.advisorRoom(db,u,7),e=>e.status===403);
 await assert.rejects(Photos.roster(db,u,7,env),e=>e.status===403);
 await assert.rejects(Photos.read(db,u,42,env),e=>e.status===403);
 await assert.rejects(Photos.write(db,u,42,sample(),env),e=>e.status===403);
 assert.equal(fs.existsSync(Photos.photoPath(42,env)),false);
});
test('adviser uploads WebP to a private stable filename and replacement overwrites the same file',async()=>{
 const db=fakeDb(),u={id:9,role:'teacher'};
 assert.deepEqual((await Photos.rooms(db,u)).items,[{id:7,label:'ม.1/1'}]);
 const before=await Photos.roster(db,u,7,env);
 assert.equal(before.items[0].has_photo,false);
 const r1=await Photos.write(db,u,42,sample(),env);
 assert.equal(r1.format,'webp');
 assert.equal(r1.width,80);
 const target=Photos.photoPath(42,env);
 assert.equal(path.basename(target),'42.webp');
 assert.equal(fs.readFileSync(target).toString('base64'),JPG64);
 const files1=fs.readdirSync(env.RD_STUDENT_PHOTO_DIR).filter(x=>x.endsWith('.webp'));
 assert.deepEqual(files1,['42.webp']);
 const r2=await Photos.write(db,u,42,{image_base64:JPG64B},env);
 assert.notEqual(r1.sha256,r2.sha256);
 assert.equal(fs.readFileSync(target).toString('base64'),JPG64B);
 assert.deepEqual(fs.readdirSync(env.RD_STUDENT_PHOTO_DIR).filter(x=>x.endsWith('.webp')),['42.webp']);
 assert.ok(fs.existsSync(path.join(path.dirname(env.RD_STUDENT_PHOTO_DIR),'.htaccess')));
 const after=await Photos.roster(db,u,7,env);
 assert.equal(after.items[0].has_photo,true);
 const image=await Photos.read(db,u,42,env);
 assert.equal(image.mime_type,'image/webp');
 assert.equal(image.bytes.toString('base64'),JPG64B);
 assert.equal((await Photos.remove(db,u,42,{},env)).removed,true);
 assert.equal(fs.existsSync(target),false);
 assert.equal((await Photos.roster(db,u,7,env)).items[0].has_photo,false);
 assert.equal(db.history.filter(x=>x.sql.includes('INSERT INTO audit_logs')).length,3);
 assert.equal(db.history.some(x=>x.sql.includes('student_photos')),false);
});
test('admin manages all rooms; unlinked guardians/students cannot read portraits',async()=>{
 const db=fakeDb(),admin={id:1,role:'admin'};
 assert.equal((await Photos.rooms(db,admin)).items.length,1);
 assert.equal((await Photos.roster(db,admin,7,env)).items.length,1);
 for(const role of ['guardian','student']){
  await assert.rejects(Photos.rooms(db,{id:2,role}),e=>e.status===403);
  await assert.rejects(Photos.read(db,{id:2,role},42,env),e=>e.status===403);
 }
 await assert.rejects(Photos.remove(db,admin,42,{confirm:true},env),e=>e.status===400);
});
test('photo path forbids outside-file and public-root storage; no SQL migration is required',()=>{
 for(const input of ['../../.env','index.html','0','123/45'])assert.throws(()=>Photos.photoPath(input,env));
 assert.throws(()=>Photos.uploadDir({RD_STUDENT_PHOTO_DIR:path.join(Root,'public','images')}));
 assert.throws(()=>Photos.uploadDir({RD_STUDENT_PHOTO_DIR:'relative/path'}));
 const server=fs.readFileSync(path.join(Root,'src/server.cjs'),'utf8');
 const preview=fs.readFileSync(path.join(Root,'src/legacy-preview.cjs'),'utf8');
 const client=fs.readFileSync(path.join(Root,'src/rd-care-student-photos-addon.js'),'utf8');
 const css=fs.readFileSync(path.join(Root,'src/rd-care-student-photos.css'),'utf8');
 assert.match(server,/StudentPhotos\.write\(db,u,photoAction\[1\],body,cfg\.env\)/);
 assert.match(server,/StudentPhotos\.remove\(db,u,photoAction\[1\],body,cfg\.env\)/);
 assert.match(server,/if\(req.method==='POST'\)csrf\(req,u\)/);
 assert.match(server,/Content-Type':'image\/webp/);
 assert.match(client,/canvas\.toBlob\(resolve,'image\/webp',1\.00\)/);
 assert.match(client,/const nav=\$\('#rdSidebarNav'\)/);
 assert.match(client,/overview\.insertAdjacentElement\('afterend',group\)/);
 assert.match(client,/quick\.append\(b\)/);
 assert.match(client,/const schoolSearch=\$\('\.rd-global-search'\)/);
 assert.match(client,/window\.RDStudentPhotos=Object\.freeze\(\{open\}\)/);
 assert.match(client,/schoolSearch\.append\(b\)/);
 assert.match(client,/rd-photo-top-shortcut/);
 assert.doesNotMatch(client,/rd-photo-fab/);
 assert.doesNotMatch(css,/rd-photo-fab/);
 assert.match(client,/rd-photo-nav/);
 assert.match(client,/!nav\.querySelector\('\[data-tab="studentPhotos"\]'\)/);
 assert.doesNotMatch(client,/querySelector\('\[data-nav-group="care"\]'\)/);
 assert.match(client,/800\/w/);
 assert.match(client,/blob\.size>2\*1024\*1024/);
 assert.equal(Photos.MAX_BYTES,2*1024*1024);
 assert.equal(Photos.MAX_BASE64,Math.ceil(Photos.MAX_BYTES/3)*4);
 assert.match(server,/StudentPhotos\.MAX_BASE64\+4096/);
 assert.doesNotMatch(client,/image\/jpeg',q/);
 assert.match(preview,/student-photo-addon\.js\?rd_photo=20261114_quality100/);
 assert.match(preview,/student-photo-addon\.css\?rd_photo=20261113g/);
 assert.match(preview,/patchStudentPhotoNavigation\(name,data\.toString\('utf8'\)\)/);
 assert.doesNotMatch(client,/innerHTML\s*=/);
 child.execFileSync(process.execPath,['--check',path.join(Root,'src/rd-care-student-photos-addon.js')]);
});
test('original LIVE UI continues to serve optional addon files',async()=>{
 const Server=require('../src/server.cjs');
 const cfg=Server.config({RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',
  RD_DB_NAME:'ratsadaa_rebuild_lab',RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',
  RD_APP_SECRET:'x'.repeat(64),RD_LEGACY_UI_PREVIEW:'1',
  RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:'live'});
 async function get(route){
  return new Promise((resolve,reject)=>{
   const req={method:'GET',url:'/web/rd-connect-rebuild-lab'+route,headers:{}};
   const res={writeHead(status,headers){this.status=status;this.headers=headers},
    end(body){resolve({status:this.status,headers:this.headers,body})}};
   Server.handle(req,res,{cfg,p:{getConnection(){throw Error('No DB for static')}}}).catch(reject);
  });
 }
 const html=await get('/');
 assert.equal(html.status,200);assert.match(String(html.body),/student-photo-addon\.js/);
 const js=await get('/student-photo-addon.js');
 assert.equal(js.status,200);assert.match(js.headers['Content-Type'],/javascript/);
 const css=await get('/student-photo-addon.css');
 assert.equal(css.status,200);assert.match(css.headers['Content-Type'],/text\/css/);
});

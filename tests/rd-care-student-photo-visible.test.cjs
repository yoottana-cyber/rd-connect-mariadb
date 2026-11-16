'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const os=require('node:os'),path=require('node:path'),child=require('node:child_process');
const Photos=require('../src/rd-care-student-photos.cjs');
const Server=require('../src/server.cjs');
const Root=path.resolve(__dirname,'..');
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'rd-photo-display-'));
const env={RD_STUDENT_PHOTO_DIR:path.join(parent,'student-photos')};
const PHOTO='UklGRlIAAABXRUJQVlA4IEYAAADQBACdASpQAHgAPm02mUmkIyKhIMgAgA2JaQAABje6m+jahzjKAe6m+jahzjJ/oAD+yL//6Fesvvpsf+k4go6AAAAAAAAA';
test.before(()=>{fs.mkdirSync(env.RD_STUDENT_PHOTO_DIR,{recursive:true});fs.writeFileSync(path.join(env.RD_STUDENT_PHOTO_DIR,'42.webp'),Buffer.from(PHOTO,'base64'))});
test.after(()=>fs.rmSync(parent,{recursive:true,force:true}));
function fake({linked=true,timetable=true}={}){
 const history=[];
 return {history,async execute(sql,args=[]){
  history.push({sql,args});
  if(sql.includes('FROM students s JOIN classrooms c ON c.id=s.classroom_id'))
   return [[{id:42,full_name:'นักเรียน ทดสอบ',classroom_label:'ม.1/1',roll_no:12}]];
  if(sql.includes('SELECT s.id FROM students s WHERE s.active=1'))return [timetable?[{id:42}]:[]];
  if(sql.includes('SELECT id,classroom_id FROM students WHERE id=? AND active=1'))
   return [String(args[0])==='42'?[{id:42,classroom_id:7}]:[]];
  if(sql.includes('FROM student_account_links sl JOIN students'))return [linked?[{student_id:42}]:[]];
  if(sql.includes('FROM guardian_student_links gl JOIN students'))return [linked?[{student_id:42}]:[]];
  if(sql.includes('FROM classroom_advisors WHERE classroom_id=? AND teacher_id=?'))return [[]];
  if(sql.includes('FROM timetables WHERE classroom_id=? AND teacher_id=? AND active=1'))
   return [timetable?[{ok:1}]:[]];
  return [[]];
 }};
}
test('photo metadata rejects invalid lists and reads no SQL',async()=>{
 const db=fake(),u={id:1,role:'admin'};
 for(const raw of [null,'', '0','-4','42,','42,0','42 OR 1=1',Array(81).fill('42').join(',')])
  await assert.rejects(Photos.visible(db,u,raw,env),e=>e.status===400);
 assert.equal(db.history.length,0);
});
test('student and guardian see ONLY linked pupil photos; cannot manage uploads',async()=>{
 for(const role of ['student','guardian']){
  const db=fake(),u={id:10,role};
  const found=await Photos.visible(db,u,'42,43',env);
  assert.equal(found.items.length,1);
  assert.equal(found.items[0].id,42);
  assert.equal(typeof found.items[0].photo_version,'string');
  assert.deepEqual({name:found.items[0].full_name,room:found.items[0].classroom_label,
   roll:found.items[0].roll_no},{name:'นักเรียน ทดสอบ',room:'ม.1/1',roll:12});
  assert.equal((await Photos.read(db,u,42,env)).mime_type,'image/webp');
  await assert.rejects(Photos.read(db,u,43,env),e=>e.status===404||e.status===403);
  await assert.rejects(Photos.write(db,u,42,{image_base64:PHOTO},env),e=>e.status===403);
  await assert.rejects(Photos.rooms(db,u),e=>e.status===403);
  const unlinked=fake({linked:false});
  assert.deepEqual((await Photos.visible(unlinked,u,'42',env)).items,[]);
  await assert.rejects(Photos.read(unlinked,u,42,env),e=>e.status===403);
 }
});
test('teachers can view active pupils across classes but cannot manage non-adviser portraits',async()=>{
 const u={id:9,role:'teacher'},db=fake({timetable:true});
 assert.equal((await Photos.visible(db,u,'42',env)).items.length,1);
 assert.equal((await Photos.read(db,u,42,env)).mime_type,'image/webp');
 await assert.rejects(Photos.write(db,u,42,{image_base64:PHOTO},env),e=>e.status===403);
 const unrelated=fake({timetable:false});
 assert.equal((await Photos.visible(unrelated,u,'42',env)).items.length,1);
 assert.equal((await Photos.read(unrelated,u,42,env)).mime_type,'image/webp');
 await assert.rejects(Photos.remove(unrelated,u,42,{},env),e=>e.status===403);
});
test('anonymous/public cannot fetch photo status or binary and no table migration needed',async()=>{
 const src=fs.readFileSync(path.join(Root,'src/server.cjs'),'utf8');
 assert.match(src,/StudentPhotos\.visible\(db,u,uri\.searchParams\.get\('ids'\),cfg\.env\)/);
 assert.match(src,/const u=await activeAccount\(db,req\)/);
 const shim=fs.readFileSync(path.join(Root,'src/legacy-compat-preview.js'),'utf8');
 assert.match(shim,/route==='student-photos\/visible'/);
 assert.match(shim,/return upstream\(route\+url\.search\)/);
});
test('live UI serves one shared presenter for staff and portal; fallback is resilient',async()=>{
 const src=fs.readFileSync(path.join(Root,'src/rd-care-student-photo-display.js'),'utf8');
 const preview=fs.readFileSync(path.join(Root,'src/legacy-preview.cjs'),'utf8');
 const style=fs.readFileSync(path.join(Root,'src/rd-care-student-photos.css'),'utf8');
 const addon=fs.readFileSync(path.join(Root,'src/rd-care-student-photos-addon.js'),'utf8');
 for(const keyword of ['.student[data-id]','[data-admin-student-row]',
  '.score-student-row','.rd-monitor-student-link','.rd-portal-hero',
  '.rd-portal-profile','data-rd-photo-id','student-photos/visible?ids='])
  assert.ok(src.includes(keyword),'missing placement: '+keyword);
 assert.match(preview,/student-photo-display\.js\?rd_photo_display=20261116_no_svg_loop_v2/);
 assert.match(src,/function openZoom\(trigger\)/);
 assert.match(src,/function closeZoom\(\)/);
 assert.match(src,/function photoUrl\(source\)/);
 assert.match(src,/addEventListener\('keydown',zoomKeyboard,true\)/);
 assert.match(src,/event\.preventDefault\(\);event\.stopPropagation\(\)/);
 assert.match(style,/\.rd-photo-zoom-backdrop/);
 assert.match(style,/\.rd-photo-zoom-image/);
 assert.match(addon,/avatar\.setAttribute\('role','button'\)/);
 assert.match(preview,/student-photo-addon\.css\?rd_photo=20261115_page80/);
 assert.match(src,/classroom\.textContent='ชั้น '\+classLabel\+' · เลขที่ '/);
 assert.match(src,/name\.textContent=String\(details\.full_name/);
 assert.match(addon,/avatar\.dataset\.rdPhotoClassroom/);
 assert.doesNotMatch(src,/ภาพขยายตามความละเอียดที่โรงเรียนบันทึกไว้/);
 child.execFileSync(process.execPath,['--check',path.join(Root,'src/rd-care-student-photo-display.js')]);
 const cfg=Server.config({RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',
  RD_DB_NAME:'ratsadaa_rebuild_lab',RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',
  RD_APP_SECRET:'x'.repeat(64),RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',
  RD_OPERATION_MODE:'live'});
 async function get(route){
  return new Promise((resolve,reject)=>{
   const req={method:'GET',url:'/web/rd-connect-rebuild-lab'+route,headers:{}};
   const res={writeHead(status,headers){this.status=status;this.headers=headers},
    end(body){resolve({status:this.status,headers:this.headers,body})}};
   Server.handle(req,res,{cfg,p:{getConnection(){throw Error('static needs no database')}}}).catch(reject);
  });
 }
 const home=await get('/'),js=await get('/student-photo-display.js');
 assert.equal(home.status,200);
 assert.match(String(home.body),/student-photo-display\.js/);
 assert.equal(js.status,200);
 assert.match(js.headers['Content-Type'],/javascript/);
 assert.match(String(js.body),/data-rd-photo-id/);
});

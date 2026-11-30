'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Server=require('../src/server.cjs');
const Preview=require('../src/legacy-preview.cjs');

function config(enabled,version='v3'){
 return Server.config({
  RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',
  RD_APP_SECRET:'x'.repeat(64),
  RD_DB_NAME:'ratsadaa_rebuild_lab',
  RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',
  RD_OPERATION_MODE:'live',
  RD_LEGACY_UI_PREVIEW:'1',
  RD_LEGACY_AUTH_PREVIEW:'1',
  RD_CARE_UI_VERSION:version,
  RD_FACE_PILOT_ENABLED:enabled?'1':'0'
 });
}
async function request(cfg,name){
 const out={};
 const req={url:'/web/rd-connect-rebuild-lab/'+name,method:'GET',headers:{}};
 const res={writeHead(status,headers){out.status=status;out.headers=headers},
  end(value){out.body=Buffer.isBuffer(value)?value.toString('utf8'):String(value||'')}};
 const pool={getConnection(){throw Error('static pilot routes may not read or write MariaDB')}};
 await Server.handle(req,res,{p:pool,cfg});
 return out;
}
test('administrator receives pilot in V3 by default without a separate environment flag',async()=>{
 const cfg=config(false);
 delete cfg.env.RD_FACE_PILOT_ENABLED;
 const html=await request(cfg,'index.html');
 const app=await request(cfg,'app.js');
 assert.equal(html.status,200);
 assert.match(html.body,/face-pilot\.js\?rd_face=pilot_09_recognition_candidates/);
 assert.equal((await request(cfg,'face-pilot.js')).status,200);
 assert.equal((await request(cfg,'face-pilot.css')).status,200);
 assert.match(app.body,/RD_CARE_FACE_CAMERA_PILOT_V1/);
 // Examine only Face Pilot's menu gate: nearby Student Affairs is an
 // independent menu with its own unrelated role logic.
 const nav=app.body.slice(app.body.indexOf("const navs=[['dashboard'"),
  app.body.indexOf("['facePilot','ทดลองกล้องสแกนใบหน้า','📷']")+48);
 assert.match(nav,/\.\.\.\(\(state\.user\?\.role==='admin'\)\?\[\['facePilot'/);
 assert.doesNotMatch(nav,/role==='affairs'|student_affairs/);
 assert.match(app.body,/if\(tab==='facePilot'\)/);
 assert.match(app.body,/if\(!\(state\.user\?\.role==='admin'\)\)/);
 assert.match(app.body,/if\(tab==='facePilot'\)return \(state\.user\?\.role==='admin'\)/);
 assert.match(app.body,/return staffNavigationItems\(\)\.some\(\(\[id\]\)=>id===normalized\)/);
});
test('explicitly disabled pilot has no staff link, scripts or exposed assets',async()=>{
 const cfg=config(false);
 const html=await request(cfg,'index.html');
 const staff=await request(cfg,'app.js');
 assert.equal(html.status,200);assert.equal(staff.status,200);
 assert.doesNotMatch(html.body,/face-pilot\.(css|js)/);
 assert.doesNotMatch(staff.body,/RD_CARE_FACE_CAMERA_PILOT_V1|facePilot/);
 assert.equal((await request(cfg,'face-pilot.js')).status,404);
 assert.equal((await request(cfg,'face-pilot.css')).status,404);
});
test('explicit pilot flag serves isolated CSS/JS and an authorized staff-only route',async()=>{
 const cfg=config(true);
 const html=await request(cfg,'index.html');
 assert.equal(html.status,200);
 assert.match(html.body,/face-pilot\.css\?rd_face=pilot_09_recognition_candidates/);
 assert.match(html.body,/face-pilot\.js\?rd_face=pilot_09_recognition_candidates/);
 const js=await request(cfg,'face-pilot.js'),css=await request(cfg,'face-pilot.css');
 assert.equal(js.status,200);
 assert.equal(css.status,200);
 assert.match(String(js.headers['Content-Type']),/javascript/);
 assert.match(String(css.headers['Content-Type']),/css/);
 assert.match(js.body,/window\.RDFacePilot/);
 const app=await request(cfg,'app.js');
 assert.equal(app.status,200);
 assert.match(app.body,/RD_CARE_FACE_CAMERA_PILOT_V1/);
 assert.match(app.body,/facePilot/);
 assert.match(app.body,/RD_CARE_APP_SHELL_V3/);
 assert.match(app.body,/confirmAttendanceExit\(\)/);
 assert.match(app.body,/if\(tab==='facePilot'\)return \(state\.user\?\.role==='admin'\|\|state\.user\?\.role==='affairs'\|\|Number\(state\.user\?\.student_affairs\)===1\)/);
});
test('student, guardian, safe mode and non-V3 staff never load pilot UI',async()=>{
 const on=config(true);
 for(const route of ['index.html?login=student','index.html?login=guardian','index.html?rd_safe=1']){
  const html=await request(on,route);
  assert.equal(html.status,200,route);
  assert.doesNotMatch(html.body,/face-pilot\.(css|js)/,route);
 }
 const v2=config(true,'v2');
 assert.doesNotMatch((await request(v2,'index.html')).body,/face-pilot\.(css|js)/);
 assert.equal((await request(v2,'face-pilot.js')).status,404);
});

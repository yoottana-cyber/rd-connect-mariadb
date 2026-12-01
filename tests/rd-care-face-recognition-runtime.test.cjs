'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm');
const Server=require('../src/server.cjs');
const Adapter=require('../src/rd-care-face-pilot-adapter.cjs');
function config(recognition){
 return Server.config({
  RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',
  RD_APP_SECRET:'x'.repeat(64),
  RD_DB_NAME:'ratsadaa_rebuild_lab',
  RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',
  RD_OPERATION_MODE:'live',
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',
  RD_CARE_UI_VERSION:'v3',
  RD_FACE_ENROLLMENT_ENABLED:'1',
  RD_FACE_RECOGNITION_ENABLED:recognition?'1':'0',
  RD_FACE_PILOT_ENABLED:'1'
 });
}
async function request(cfg,name){
 const out={};
 const req={url:'/web/rd-connect-rebuild-lab/'+name,method:'GET',headers:{}};
 const res={writeHead(status,headers){out.status=status;out.headers=headers},
  end(data){out.body=Buffer.isBuffer(data)?data.toString('utf8'):String(data||'')}};
 const p={getConnection(){throw Error('static recognition assets may not read MariaDB')}};
 await Server.handle(req,res,{p,cfg});return out;
}
test('feature OFF preserves original enrollment and never serves recognition script',async()=>{
 const cfg=config(false);
 const html=await request(cfg,'index.html?login=staff');
 const js=await request(cfg,'face-recognition.js');
 assert.equal(html.status,200);
 assert.equal(js.status,404);
 assert.doesNotMatch(html.body,/face-recognition\.js/);
});
test('feature ON serves only opt-in recognition UI with same-origin model names',async()=>{
 const cfg=config(true);
 const html=await request(cfg,'index.html?login=staff');
 const client=await request(cfg,'face-recognition.js');
 const app=await request(cfg,'app.js');
 assert.equal(html.status,200);
 assert.equal(client.status,200);
 assert.equal(app.status,200);
 assert.match(html.body,/face-recognition\.js\?rd_face=recognition_07_score_diagnostics/);
 assert.match(client.body,/RDFaceRecognitionUI/);
 assert.match(client.body,/face-human\/human\.js/);
 assert.match(app.body,/face-recognition\/match/);
 assert.match(app.body,/face-recognition\/enroll/);
 assert.match(app.body,/RD_CARE_FACE_CAMERA_PILOT_V1/);
 assert.doesNotMatch(app.body,/unsafe-eval/);
});
test('generated staff app with recognition callbacks is valid JS and does not break the old adapter',()=>{
 const fixture='function facePage(){\n'+Adapter.NAV+
  "['attendance','เช็กชื่อ','📋']];\n"+Adapter.ALLOWED_STAFF_TAB+'\n'+
  Adapter.CLEANUP+'\n'+Adapter.SHOW+'\n'+Adapter.BOOT+'}\n}';
 const old=Adapter.patch('app.js',fixture,'admin',true,false);
 const next=Adapter.patch('app.js',fixture,'admin',true,true);
 assert.doesNotThrow(()=>new vm.Script(old));
 assert.doesNotThrow(()=>new vm.Script(next));
 assert.doesNotMatch(old,/recognition:state\.user/);
 assert.match(next,/recognition:state\.user/);
 assert.match(next,/match:body=>api\('\/api\/face-recognition\/match'/);
 assert.equal(Adapter.patch('app.js',next,'admin',true,true),next,
  'no duplicate routing or handlers');
});

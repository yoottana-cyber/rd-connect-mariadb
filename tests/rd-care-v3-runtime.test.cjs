'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Server=require('../src/server.cjs');
function fixture(version='v3'){
 const cfg=Server.config({
  RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',
  RD_APP_SECRET:'x'.repeat(64),
  RD_DB_NAME:'ratsadaa_rebuild_lab',
  RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',
  RD_OPERATION_MODE:'live',
  RD_LEGACY_UI_PREVIEW:'1',
  RD_LEGACY_AUTH_PREVIEW:'1',
  RD_CARE_UI_VERSION:version
 });
 const p={getConnection(){throw Error('UI static routes may not query database')}};
 async function get(name){
  const out={};
  const req={url:'/web/rd-connect-rebuild-lab/'+name,method:'GET',headers:{}};
  const res={writeHead(status,headers){out.status=status;out.headers=headers},
   end(bytes){out.body=Buffer.isBuffer(bytes)?bytes.toString('utf8'):String(bytes||'')}};
  await Server.handle(req,res,{p,cfg});
  return out;
 }
 return {get};
}
test('V3 LIVE serves one active design with real staff JS and local assets',async()=>{
 const {get}=fixture();
 const html=await get('index.html');
 assert.equal(html.status,200);
 assert.match(html.body,/data-rd-ui="v3"/);
 assert.doesNotMatch(html.body,/modern-school-v2\.css\?rd_design=/);
 assert.doesNotMatch(html.body,/modern-school-ui\.js\?rd_design=/);
 assert.doesNotMatch(html.body,/modern-school\.css\?rd_design=/);
 for(const name of ['app-shell-v3.css','dashboard-v3.css','components-v3.css','mobile-v3.css','ui-v3.js']){
  assert.match(html.body,new RegExp(name.replace('.','\\.')+'\\?rd_design=20261130_v3_'));
  const resource=await get(name);
  assert.equal(resource.status,200,name);
  assert.ok(resource.body.length>500,name);
  assert.match(String(resource.headers['Content-Type']),/css|javascript/);
 }
 const app=await get('app.js');
 assert.equal(app.status,200);
 assert.match(app.body,/RD_CARE_APP_SHELL_V3/);
 assert.match(app.body,/class="shell rd-shell rd-v3-app rd-tw-polished tw:font-sarabun tw:min-w-0" data-rd-ui="v3"/);
 assert.match(app.body,/class="rd-workspace rd-v3-content" id="rdWorkspace"/);
 assert.match(app.body,/RD_CARE_MOBILE_NAV_MOUNT_V3/);
 assert.match(app.body,/data-rd-ui="v3"/);
 assert.match(app.body,/rd-v3-dashboard-grid/);
});
test('V3 staff safe and V2 default are independent and work without DB',async()=>{
 const v3=fixture('v3'),v2=fixture('v2');
 const safe=await v3.get('index.html?rd_safe=1');
 assert.equal(safe.status,200);
 assert.doesNotMatch(safe.body,/data-rd-ui="v3"|app-shell-v3\.css|ui-v3\.js/);
 const portal=await v3.get('index.html?login=student');
 assert.equal(portal.status,200);
 assert.doesNotMatch(portal.body,/data-rd-ui="v3"/);
 const previous=await v2.get('index.html');
 assert.equal(previous.status,200);
 assert.doesNotMatch(previous.body,/data-rd-ui="v3"|app-shell-v3\.css|ui-v3\.js/);
 assert.match(previous.body,/modern-school-v2\.css/);
 assert.match(previous.body,/kpi-reference-ui\.css/);
 const v3Html=await v3.get('index.html');
 assert.doesNotMatch(v3Html.body,/kpi-reference-ui\.css/);
 assert.equal((await v2.get('ui-v3.js')).status,404);
});

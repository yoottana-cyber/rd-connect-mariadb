'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const cp=require('node:child_process');
const {preview}=require('../src/legacy-preview.cjs');
function serve(path,method='GET',mode='live'){
 const output={status:null,body:'',headers:{}};
 const res={writeHead(status,headers){output.status=status;output.headers=headers},
  end(body){output.body=String(body||'')}};
 const cfg={mount:'/web/rd-care',env:{RD_LEGACY_UI_PREVIEW:'1',
  RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:mode}};
 const requestUrl='/web/rd-care/'+path;
 const uri=new URL('https://school.invalid/original-ui/'+path);
 const pathname=uri.pathname;
 assert.equal(preview({method,url:requestUrl},res,
  {...uri,pathname},cfg,()=>({'Content-Security-Policy':"default-src 'self'; script-src 'self'"}),
  (r,status,value)=>{output.status=status;output.body=JSON.stringify(value);return true}),true);
 return output;
}
test('students/guardians start portal directly without any staff app.js entry',()=>{
 for(const role of ['student','guardian']){
  const html=serve('index.html?login='+role).body;
  const schoolRoot=serve('?login='+role).body;
  assert.ok(schoolRoot.includes('./portal-entry.js?rd_build='),
   'root role page should also use isolated portal');
  assert.match(html,/type="module" src="\.\/portal-entry\.js\?rd_build=[a-f0-9]{20}"/);
  assert.doesNotMatch(html,/type="module" src="\.\/app\.js\?rd_build=/);
  assert.match(html,/src="\.\/compat-preview\.js"/);
  assert.match(html,/name="rd-connect-release"/);
 }
});
test('staff and LAB continue using the original full app.js',()=>{
 for(const role of ['staff','admin']){
  const html=serve('index.html?login='+role).body;
  assert.match(html,/type="module" src="\.\/app\.js\?rd_build=/);
  assert.doesNotMatch(html,/type="module" src="\.\/portal-entry\.js/);
 }
 const root=serve('index.html').body;
 assert.match(root,/type="module" src="\.\/app\.js\?rd_build=/);
 const lab=serve('index.html?login=student','GET','lab').body;
 assert.match(lab,/type="module" src="\.\/app\.js"/);
 assert.doesNotMatch(lab,/portal-entry\.js/);
});
test('direct portal entry serves JavaScript that parses and catches bootstrap failures',()=>{
 const entry=serve('portal-entry.js');
 assert.equal(entry.status,200);
 assert.match(entry.headers['Content-Type'],/javascript/);
 assert.equal(entry.headers['Cache-Control'],'no-store');
 assert.match(entry.body,/await import\(moduleUrl\.href\)/);
 assert.match(entry.body,/createPortalUi\(/);
 assert.match(entry.body,/portal\.showLogin\(role\)/);
 assert.match(entry.body,/portal\.resume\(role\)/);
 assert.match(entry.body,/setTimeout\(/);
 assert.match(entry.body,/RD_PORTAL_DIRECT_BOOT_FAILED/);
 assert.match(entry.body,/configureRolePwa/);
 assert.match(entry.body,/onInstallApp:installApp/);
 assert.match(entry.body,/rdDirectLateForm/);
 assert.match(entry.body,/api\\/student\\/late\\/report/);
 assert.match(entry.body,/onLegacyLateReport:\\(\\)=>showLegacyLateForm\\(portal\\)/);
 assert.doesNotMatch(entry.body,/\bfrom\s+['"]\.\/app\.js/);
 const check=cp.spawnSync(process.execPath,['--input-type=module','--check'],{
  input:entry.body,encoding:'utf8'});
 assert.equal(check.status,0,check.stderr||'module syntax failure');
 assert.equal(serve('portal-entry.js','HEAD').body,'');
 assert.equal(serve('portal-entry.js','GET','lab').status,404);
});
test('the portal module remains provided with expected exports through the LIVE adapter',()=>{
 const source=serve('portal-ui.js');
 assert.equal(source.status,200);
 assert.match(source.body,/export function createPortalUi\(/);
 assert.match(source.body,/function showLogin\(/);
 assert.match(source.body,/return \{showLogin,resume,acceptLateQr,hasSession:/);
});

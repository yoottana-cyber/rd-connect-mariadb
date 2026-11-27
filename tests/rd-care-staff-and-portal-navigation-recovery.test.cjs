'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),cp=require('node:child_process');
const {preview}=require('../src/legacy-preview.cjs');
function served(path,mode='live'){
 const output={status:0,body:'',headers:{}};
 const res={writeHead(status,headers){output.status=status;output.headers=headers;},end(data){output.body=String(data||'');}};
 const cfg={mount:'/web/rd-care',env:{RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:mode}};
 const url='/web/rd-care/'+path;
 const uri=new URL('https://school.invalid/original-ui/'+path);
 assert.equal(preview({method:'GET',url},res,uri,cfg,
  ()=>({'Content-Security-Policy':"default-src 'self'; script-src 'self'; img-src 'self' data:"}),
  (_,status,value)=>{output.status=status;output.body=JSON.stringify(value);return true}),true);
 return output;
}
function parses(code){
 const child=cp.spawnSync(process.execPath,['--input-type=module','--check'],{input:code,encoding:'utf8'});
 assert.equal(child.status,0,child.stderr||'JavaScript syntax invalid');
}
test('student and guardian login HTML excludes staff-only visual observers and keeps portal scripts',()=>{
 for(const role of ['student','guardian']){
  const html=served('index.html?login='+role).body;
  assert.match(html,/portal-entry\.js\?rd_build=/);
  assert.doesNotMatch(html,/<script[^>]*ui-svg-icons\.js/);
  for(const filename of ['student-photo-addon.js','dmc-history-addon.js',
    'attendance-report-addon.js','advisor-coverage-addon.js','personnel-import-addon.js','personnel-profile-addon.js'])
   assert.ok(!html.includes('<script defer src="./'+filename),'role '+role+' should not load '+filename);
  assert.ok(html.includes('account-push-recovery.js'));
  assert.ok(html.includes('portal-profile-addon.js'));
 }
});
test('staff retains its existing staff-only add-ons and receives a delegated navigation binder',()=>{
 const html=served('index.html?login=staff').body;
 for(const filename of ['student-photo-addon.js','dmc-history-addon.js','attendance-report-addon.js','ui-svg-icons.js'])
  assert.ok(html.includes(filename),'staff addon missing: '+filename);
 assert.match(html,/type="module" src="\.\/app\.js\?rd_build=/);
 const app=served('app.js').body;
 assert.match(app,/RD_CARE_STAFF_MENU_DELEGATE_V1/);
 assert.match(app,/document\.addEventListener\('click',event=>\{/);
 assert.ok(app.includes("button[data-tab]"));
 assert.ok(app.includes('safeRun(()=>showTab(tab))'));
 assert.doesNotMatch(app,/\$\$\('\[data-tab\]'\)\.forEach\(btn=>btn\.addEventListener/);
 parses(app);
});
test('portal error status sits by the submit button with bounded request and accessible text',()=>{
 const js=served('portal-ui.js').body;
 assert.match(js,/RD_PORTAL_LOGIN_VISIBLE_STATUS_V1/);
 assert.match(js,/submit\.insertAdjacentElement\('afterend',feedback\)/);
 assert.match(js,/feedback\.setAttribute\('role','alert'\)/);
 assert.match(js,/scrollIntoView\?\.\(\{block:'nearest'\}\)/);
 assert.match(js,/button\[type="submit"\]/);
 assert.match(js,/portal_login_timeout/);
 parses(js);
});
test('LAB never receives LIVE navigation or role-specific script filtering',()=>{
 const html=served('index.html?login=student','lab').body;
 assert.match(html,/type="module" src="\.\/app\.js"/);
 assert.doesNotMatch(html,/portal-entry\.js/);
 assert.doesNotMatch(served('app.js','lab').body,/RD_CARE_STAFF_MENU_DELEGATE_V1/);
});


test('body-attached staff mobile navigation remains clickable but unrelated external buttons are ignored',()=>{
 const app=served('app.js').body;
 const begin=app.indexOf(' // RD_CARE_STAFF_MENU_DELEGATE_V1');
 const end=app.indexOf('\n }',begin)+3;
 assert.ok(begin>=0&&end>begin,'staff delegated click handler missing');
 const code=app.slice(begin,end);
 assert.match(code,/onBodyMobileNav/);
 assert.match(code,/ownNav\.dataset\.rdCareFloating==='v3'/);
 assert.match(code,/app\?\.contains\(button\)\|\|onBodyMobileNav/);
 let handler=null,prevented=0;
 const body={};
 const document={
  body,
  getElementById(id){assert.equal(id,'app');return {contains(button){return button.area==='inApp'}}},
  addEventListener(type,fn){assert.equal(type,'click');handler=fn}
 };
 const selected=[];
 const run=fn=>fn();
 const window={};
 new Function('document','window','safeRun','showTab',code)(
  document,window,run,id=>selected.push(id));
 function click(area,location,id='dashboard',disabled=false){
  const button={
   area,disabled,dataset:{tab:id},
   closest(selector){
    if(selector==='.rd-mobile-bar,.rd-mobile-sheet')
     return location==='realMobileMenu'?{parentElement:body,dataset:{rdCareFloating:'v3'}}:location==='fakeMobileMenu'?{parentElement:{},dataset:{rdCareFloating:'v3'}}:null;
    return null;
   }
  };
  handler({target:{closest:()=>button},preventDefault(){prevented++}});
 }
 click('inApp','none','dashboard');
 click('outside','realMobileMenu','attendance');
 click('outside','realMobileMenu','notifications');
 click('outside','realMobileMenu','admin');
 click('outside','fakeMobileMenu','good');
 click('outside','none','late');
 click('outside','realMobileMenu','behavior',true);
 assert.deepEqual(selected,['dashboard','attendance','notifications','admin']);
 assert.equal(prevented,4);
});

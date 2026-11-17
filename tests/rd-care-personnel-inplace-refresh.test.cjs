'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const Patch=require('../src/rd-care-personnel-inplace-refresh.cjs');
const {preview}=require('../src/legacy-preview.cjs');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
function served(filename,mode='live'){
 const result={status:0,headers:{},body:''};
 const res={writeHead(code,headers){result.status=code;result.headers=headers},
  end(data){result.body=data?String(data):''}};
 const url='/web/rd-care/original-ui/'+filename;
 const uri=new URL('/original-ui/'+filename,'https://school.invalid');
 const cfg={mount:'/web/rd-care',env:{
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:mode
 }};
 preview({method:'GET',url},res,uri,cfg,
  ()=>({'Content-Security-Policy':"default-src 'self'"}),
  (_r,status,data)=>{result.status=status;result.body=JSON.stringify(data)});
 return result;
}
test('Admin People subtab refresh event is injected only in LIVE, not archived original',()=>{
 const raw=read('legacy-original-web/admin-settings.js');
 assert.ok(raw.includes(Patch.ANCHOR));
 assert.ok(!raw.includes(Patch.MARK));
 assert.equal(Patch.patch('admin-settings.js',Patch.patch('admin-settings.js',raw)),
  Patch.patch('admin-settings.js',raw),'idempotent');
 assert.equal(Patch.patch('app.js',raw),raw);
 const live=served('admin-settings.js');
 assert.equal(live.status,200);
 assert.equal(live.body.split(Patch.MARK).length-1,1);
 assert.match(live.body,/document\.addEventListener\('rd:personnel-profile-saved'/);
 assert.match(live.body,/tab!=='people'\|\|!editUserId/);
 assert.match(live.body,/String\(editUserId\)!==String\(event\.detail\?\.accountId\)/);
 assert.match(live.body,/event\.preventDefault\(\)/);
 assert.match(live.body,/await reload\(\)/);
 assert.match(live.body,/window\.scrollBy\(/);
 assert.doesNotMatch(live.body,/window\.location\.reload\(\)/);
 const parse=cp.spawnSync(process.execPath,['--input-type=module','--check'],
  {input:live.body,encoding:'utf8'});
 assert.equal(parse.status,0,parse.stderr);
 const lab=served('admin-settings.js','lab');
 assert.equal(lab.status,200);
 assert.doesNotMatch(lab.body,/RD_CARE_PERSONNEL_INPLACE_REFRESH_V1/);
});
test('Admin personnel list labels management by saved work level, not underlying teacher permission',()=>{
 const live=served('admin-settings.js');
 assert.equal(live.status,200);
 assert.match(live.body,/const personnelLevelLabel=u=>/);
 assert.match(live.body,/if\(u.work_level==='5'\)/);
 assert.match(live.body,/return 'ผู้บริหาร'/);
 assert.match(live.body,/return 'ผู้อำนวยการ'/);
 assert.match(live.body,/return 'รองผู้อำนวยการ'/);
 assert.match(live.body,/return 'ปฏิบัติหน้าที่รองผู้อำนวยการ'/);
 assert.match(live.body,/data-work-level=/);
 assert.match(live.body,/personnelLevelLabel\(u\)/);
 assert.match(live.body,/settingsRoleFilter/);
 assert.match(live.body,/value="executive"/);
 assert.match(live.body,/row.dataset.workLevel==='5'/);
 assert.doesNotMatch(live.body,/\$\{safe\(roleText\[u.role\]\|\|u.role\)\}<\/td>/);
});
test('Admin editor stays on original page and refreshes server role rather than reloading browser',()=>{
 const addon=read('src/legacy-personnel-profile-addon.js');
 assert.match(addon,/CustomEvent\('rd:personnel-profile-saved'/);
 assert.match(addon,/cancelable:true,detail:\{accountId:editingId\}/);
 assert.match(addon,/const handled=!document\.dispatchEvent\(event\)/);
 assert.match(addon,/form\.dataset\.rdPersonnelRevision=current\.revision/);
 assert.match(addon,/feedback\.textContent='บันทึกข้อมูลส่วนตัวสำเร็จ/);
 assert.doesNotMatch(addon,/window\.location\.reload\(\)/);
 // Credential changes must still redirect to login: revocation is intentional.
 assert.match(addon,/if\(reply\.relogin\)/);
 assert.match(addon,/window\.location\.assign\('\.\/\?login=staff'\)/);
 const parser=cp.spawnSync(process.execPath,['--check'],
  {input:addon,encoding:'utf8'});
 assert.equal(parser.status,0,parser.stderr);
 const html=served('index.html');
 assert.match(html.body,/personnel-profile-addon\.js\?rd_profile=/);
 const app=served('app.js');
 assert.equal(app.status,200);
 assert.match(app.body,/reload:loadAdmin/);
});
test('in-place refresh does not change Admin write permission or add hidden data operations',()=>{
 const patch=read('src/rd-care-personnel-inplace-refresh.cjs');
 assert.doesNotMatch(patch,/\/api\/|fetch\(|localStorage|sessionStorage|UPDATE accounts/);
 assert.match(patch,/if\(name!=='admin-settings\.js'/);
 assert.match(patch,/!document\.getElementById\('adminPersonnelEdit'\)/);
 assert.ok(!read('legacy-original-web/admin-settings.js').includes('rd:personnel-profile-saved'));
});

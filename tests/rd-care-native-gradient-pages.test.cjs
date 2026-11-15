'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),
 fs=require('node:fs'),path=require('node:path');
const Root=path.resolve(__dirname,'..');
const {preview,patchStudentPhotoNavigation}=require('../src/legacy-preview.cjs');
function staticAsset(name,mode='live'){
 const result={status:0,headers:{},body:''};
 const req={method:'GET'},res={
  writeHead(code,headers){result.status=code;result.headers=headers},
  end(body){result.body=String(body||'')}
 };
 const cfg={mount:'/web/rd-connect-rebuild-lab',
  env:{RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:mode}};
 const handled=preview(req,res,{pathname:'/original-ui/'+name},cfg,()=>({'Content-Security-Policy':"script-src 'self'; img-src 'self' data:"}),
  (_res,code,data)=>{result.status=code;result.body=JSON.stringify(data);return true});
 assert.equal(handled,true);return result;
}
test('new gradient layer is live-only, loaded after original and scoped to both role portals',()=>{
 const page=staticAsset('index.html');assert.equal(page.status,200);
 const html=page.body;
 assert.match(html,/gradient-v4\.css\?rd_visual=20261115v4/);
 assert.ok(html.indexOf('professional-ui.css')<html.indexOf('gradient-v4.css'));
 assert.ok(html.indexOf('dmc-history.css')<html.indexOf('gradient-v4.css'));
 const theme=staticAsset('gradient-v4.css');
 assert.equal(theme.status,200);
 assert.match(theme.headers['Content-Type'],/text\/css/);
 const css=theme.body;
 for(const selector of ['.rd-shell .rd-sidebar','.rd-content-head','.rd-workspace',
  '.dashboard-hero','.quick-action','.table th','.login-wrap','.rd-portal-mobile',
  'data-role="student"','data-role="guardian"','@media(max-width:780px)',
  'prefers-reduced-motion','data-theme="dark"'])
  assert.ok(css.includes(selector),'Missing gradient coverage '+selector);
 assert.equal(staticAsset('gradient-v4.css','lab').status,404);
 assert.doesNotMatch(staticAsset('index.html','lab').body,/gradient-v4\.css/);
 assert.doesNotMatch(css,/@import\b|url\s*\(\s*['"]?https?:/);
});
test('both staff pages are native tabs, not full-screen modal overlays',()=>{
 const app=fs.readFileSync(path.join(Root,'legacy-original-web/app.js'),'utf8');
 const nav=fs.readFileSync(path.join(Root,'legacy-original-web/navigation-ui.js'),'utf8');
 const servedApp=patchStudentPhotoNavigation('app.js',app);
 const servedNav=patchStudentPhotoNavigation('navigation-ui.js',nav);
 assert.match(servedApp,/studentPhotos','รูปนักเรียน','📷'/);
 assert.match(servedApp,/studentHistory','ประวัตินักเรียน','📚'/);
 assert.match(servedApp,/if\(tab==='studentPhotos'\|\|tab==='studentHistory'\)/);
 assert.ok(servedApp.includes('mount(\'<section id="rdAddonPage"'));
 assert.match(servedApp,/state\.tab=tab/);
 assert.match(servedNav,/pages:\['dashboard','studentPhotos','studentHistory','attendanceReports'\]/);
 // The original attendance draft safeguard must run on every tab switch.
 const originalGuard=servedApp.indexOf('if(!confirmAttendanceExit())return;');
 const route=servedApp.indexOf("if(tab==='studentPhotos'||tab==='studentHistory')");
 assert.ok(originalGuard>=0&&route>originalGuard);
 const photo=fs.readFileSync(path.join(Root,'src/rd-care-student-photos-addon.js'),'utf8');
 const dmc=fs.readFileSync(path.join(Root,'src/rd-care-dmc-history-addon.js'),'utf8');
 assert.match(photo,/rdAddonPage\[data-addon="photo"\]/);
 assert.match(dmc,/rdAddonPage\[data-addon="dmc"\]/);
 assert.doesNotMatch(photo,/node\('div','','rd-photo-backdrop'\)/);
 assert.doesNotMatch(dmc,/make\('div','','rd-dmc-overlay'\)/);
 assert.match(photo,/canvas\.toBlob\(resolve,'image\/webp',0\.80\)/);
 assert.match(photo,/isBusy:\(\)=>working/);
 assert.match(dmc,/isBusy:\(\)=>busy/);
 for(const name of ['rd-care-student-photos.css','rd-care-dmc-history.css']){
  const css=fs.readFileSync(path.join(Root,'src',name),'utf8');
  assert.match(css,/width:100%;max/);
  assert.match(css,/@media\(max-width:/);
 }
});

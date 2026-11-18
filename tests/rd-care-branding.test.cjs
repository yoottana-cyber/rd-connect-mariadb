'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const Brand=require('../src/rd-care-branding.cjs');
const Preview=require('../src/legacy-preview.cjs');
const root=path.resolve(__dirname,'../legacy-original-web');
const base='/web/rd-connect-rebuild-lab';
const cfg={mount:base,env:{RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',
 RD_OPERATION_MODE:'live',RD_PUSH_DELIVERY_ENABLED:'1',RD_LEGACY_DAILY_WRITE_LAB:'1',
 RD_LEGACY_PERIOD_WRITE_LAB:'1'}};
function original(file){return fs.readFileSync(path.join(root,file),'utf8')}
function served(file){
 const out={},res={
  writeHead(status,headers){out.status=status;out.headers=headers},
  end(bytes){out.body=Buffer.isBuffer(bytes)?bytes.toString('utf8'):String(bytes||'')}
 };
 const handled=Preview.preview({method:'GET'},res,{pathname:'/original-ui/'+file},cfg,
  ()=>({'Content-Security-Policy':"default-src 'self'; img-src 'self' data:; script-src 'self'"}),
  (_res,status,value)=>{out.status=status;out.body=JSON.stringify(value)});
 assert.equal(handled,true);
 assert.equal(out.status,200,file);
 assert.equal(Number(out.headers['Content-Length']),Buffer.byteLength(out.body));
 return out.body;
}
test('official product display name is RD Care โรงเรียนรัษฎา',()=>{
 assert.equal(Brand.SHOW_NAME,'RD Care');
 assert.equal(Brand.FULL_NAME,'RD Care โรงเรียนรัษฎา');
 const homepage=served('index.html');
 assert.match(homepage,/<title>RD Care โรงเรียนรัษฎา<\/title>/);
 assert.match(homepage,/content="RD Care"/);
 assert.match(homepage,/script type="module" src="\.\/app.js(?:\?[^"]*)?"/);
 assert.match(original('index.html'),/RD CONNECT/,'signed original must remain untouched');
});
test('staff portal, student portal and mobile menu show RD Care without changing API or client keys',()=>{
 for(const file of ['app.js','portal-ui.js','mobile-nav.js','pwa-role.js']){
  const output=served(file);
  assert.match(output,/RD Care/,file);
  assert.doesNotMatch(output,/RD CONNECT/,file);
 }
 const pwa=served('pwa-role.js');
 assert.match(pwa,/rd_preview_last_app_role/,'keep legacy session-key isolation');
 const app=served('app.js');
 assert.match(app,/rd_token/);
 assert.match(app,/legacy_period_save_anchor|saveAttendance/);
});
test('role-specific PWA manifests keep IDs, scope, start_url and icon paths',()=>{
 for(const file of ['manifest.webmanifest','manifest-staff.webmanifest',
  'manifest-student.webmanifest','manifest-guardian.webmanifest']){
  const before=JSON.parse(original(file));
  const after=JSON.parse(served(file));
  assert.match(after.name,/^RD Care โรงเรียนรัษฎา/);
  assert.match(after.short_name,/^RD Care/);
  assert.equal(after.id,before.id,file);
  assert.equal(after.scope,before.scope,file);
  assert.equal(after.start_url,before.start_url,file);
  assert.deepEqual(after.icons,before.icons,file);
  assert.equal(before.name.includes('RD CONNECT'),true,'original checksum source remains unchanged');
 }
});
test('push notification titles use RD Care, privacy-safe event routing remains unchanged',()=>{
 const sw=served('sw.js');
 assert.match(sw,/RD Care • แจ้งเรื่องหนีเรียน/);
 assert.match(sw,/RD Care • ตรวจการรับแจ้งเตือน/);
 assert.doesNotMatch(sw,/RD CONNECT • แจ้งเรื่องหนีเรียน/);
 assert.match(sw,/rd-care-shell-v131/,'do not touch offline cache identity in rename');
 assert.match(sw,/notificationclick/);
 const fallback=fs.readFileSync(path.resolve(__dirname,'../public/sw.js'),'utf8');
 assert.match(fallback,/RD Care • ตรวจการรับแจ้งเตือน/);
 assert.match(fallback,/rd-connect-/,'technical notification tag remains stable');
});
test('does not rebrand backend routes, keys or arbitrary data, and only modifies allowlisted assets',()=>{
 const source="const key='rd_connect_last_app_role';const alert='RD CONNECT • แจ้งเตือน';";
 assert.equal(Brand.branding('any-api-config.cjs',source),source);
 const updated=Brand.branding('app.js',source);
 assert.match(updated,/rd_connect_last_app_role/);
 assert.match(updated,/RD Care • แจ้งเตือน/);
 for(const file of ['manifest-staff.webmanifest','manifest-student.webmanifest','manifest-guardian.webmanifest']){
  const before=JSON.parse(original(file)),after=JSON.parse(Brand.branding(file,original(file)));
  assert.equal(after.id,before.id);
 }
});
test('fallback page and PWA manifest use same public product name',()=>{
 const page=fs.readFileSync(path.resolve(__dirname,'../public/index.html'),'utf8');
 const manifest=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../public/manifest.webmanifest'),'utf8'));
 assert.match(page,/RD Care/);
 assert.equal(manifest.name,'RD Care โรงเรียนรัษฎา');
 assert.equal(manifest.short_name,'RD Care');
});

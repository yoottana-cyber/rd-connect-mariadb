'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {preview}=require('../src/legacy-preview.cjs');
const Dashboard=require('../src/rd-care-dashboard-ui.cjs');
const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const input=read('src/rd-care-tailwind-input.css');
const compiled=read('src/rd-care-tailwind-live.css');
function serve(filename,mode='live'){
 const output={status:null,headers:{},body:''};
 const res={writeHead(code,headers){output.status=code;output.headers=headers},
  end(body){output.body=String(body||'')}};
 const uri=new URL('https://school.invalid/original-ui/'+filename);
 const cfg={mount:'/web/rd-care',env:{
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:mode
 }};
 assert.equal(preview({method:'GET',url:'/web/rd-care/original-ui/'+filename},res,uri,cfg,
  ()=>({'Content-Security-Policy':"default-src 'self'"}),
  (_r,status,result)=>{output.status=status;output.body=JSON.stringify(result);return true}),true);
 return output;
}
test('Tailwind v4 source uses prefixed utilities without destructive Preflight or CDN',()=>{
 assert.match(input,/tailwindcss\/theme\.css" layer\(theme\) prefix\(tw\)/);
 assert.match(input,/tailwindcss\/utilities\.css" prefix\(tw\)/);
 assert.doesNotMatch(input,/@import\s+"tailwindcss";|tailwindcss\/preflight\.css|@tailwind\s+base/);
 assert.match(input,/@source inline\(/);
 assert.match(input,/--font-sarabun/);
 assert.match(input,/--color-school/);
 const pkg=JSON.parse(read('package.json'));
 assert.match(pkg.scripts['css:build:tailwind'],/@tailwindcss\/cli@4\.1\.10/);
 assert.equal(pkg.dependencies.tailwindcss,undefined,
  'runtime server must not require a new npm dependency');
});
test('compiled CSS is present and contains prefixed actual Tailwind utilities',()=>{
 assert.match(compiled,/tailwindcss v4\.1\.10/);
 for(const selector of [
  '.tw\\:inline-flex','.tw\\:\\!rounded-3xl','.tw\\:\\!rounded-2xl',
  '.tw\\:font-sarabun','.tw\\:\\!p-5','.tw\\:focus-visible\\:\\!outline-2'
 ])assert.ok(compiled.includes(selector),'missing built utility '+selector);
 assert.doesNotMatch(compiled,/tailwindcss\/preflight\.css|cdn\.tailwindcss\.com|@import\s+"tailwindcss"/i);
 assert.doesNotMatch(compiled,/^\s*(?:html|body|button|input|select|textarea)\s*\{/m);
 assert.ok(compiled.length<30000,'staff Tailwind design layer must remain compact and local');
});
test('Dashboard renders new utility classes while retaining existing navigation and data contracts',()=>{
 const app=read('legacy-original-web/app.js');
 const patched=Dashboard.patchDashboard(app);
 assert.match(patched,/RD_CARE_DASHBOARD_V1/);
 assert.match(patched,/tw:!rounded-3xl/);
 assert.match(patched,/tw:font-sarabun/);
 assert.match(patched,/tw:!rounded-2xl/);
 for(const pattern of [
  /data-quick-tab/,/data-quick-tab=/,/id="refreshDashboard"/,
  /renderAttendanceCharts\(s\)/,/teacherDailyWorkMarkup\(/,
  /bindFilters\(loadDashboard\)/,/api\('\/api\/dashboard\?date=/
 ])assert.match(patched,pattern);
 assert.equal(Dashboard.patchDashboard(patched),patched,'patch must be idempotent');
 assert.doesNotMatch(app,/tw:!rounded-3xl/,'immutable original app untouched');
});
test('Tailwind pilot CSS serves after old theme only for LIVE staff pages',()=>{
 const staff=serve('index.html');
 assert.equal(staff.status,200);
 const html=staff.body;
 const theme=html.indexOf('school-theme.css?rd_theme=');
 const tailwind=html.indexOf('tailwind-ui.css?rd_tw=20261117_dashboard_v1');
 assert.ok(theme>=0&&tailwind>theme,'Tailwind must load after existing theme');
 assert.equal((html.match(/tailwind-ui\.css\?rd_tw=/g)||[]).length,1);
 const css=serve('tailwind-ui.css');
 assert.equal(css.status,200);
 assert.equal(css.body,compiled);
 assert.match(css.headers['Content-Type'],/text\/css/);
 assert.equal(css.headers['Cache-Control'],'no-store');
 for(const name of ['index.html?login=student','index.html?login=guardian']){
  const portal=serve(name);
  assert.equal(portal.status,200);
  assert.doesNotMatch(portal.body,/tailwind-ui\.css\?rd_tw=/);
 }
 const lab=serve('index.html','lab');
 assert.equal(lab.status,200);
 assert.doesNotMatch(lab.body,/tailwind-ui\.css\?rd_tw=/);
 assert.equal(serve('tailwind-ui.css','lab').status,404);
});
test('Tailwind activation leaves attendance and other interactive APIs unchanged',()=>{
 const live=serve('app.js');
 assert.equal(live.status,200);
 assert.match(live.body,/RD_CARE_DASHBOARD_V1/);
 assert.match(live.body,/RD_CARE_ATTENDANCE_PARALLEL_READ_V1/);
 assert.match(live.body,/RD_CARE_STAFF_NAV_SCROLL_TOP_V1/);
 assert.match(live.body,/tw:!rounded-3xl/);
 assert.doesNotMatch(read('src/rd-care-tailwind-input.css'),/\/api\/|POST|DROP TABLE/i);
});

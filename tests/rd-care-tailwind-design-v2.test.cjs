'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const {preview}=require('../src/legacy-preview.cjs');
const Shell=require('../src/rd-care-tailwind-shell.cjs');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const compiled=read('src/rd-care-tailwind-live.css');
const input=read('src/rd-care-tailwind-input.css');
const marker='/* RD_CARE_TAILWIND_DESIGN_SYSTEM_V2';
const design=compiled.slice(compiled.indexOf(marker));
const original=read('legacy-original-web/app.js');
function serve(name='app.js',mode='live'){
 const out={status:null,headers:{},body:''};
 const res={writeHead(status,headers){out.status=status;out.headers=headers},
  end(value){out.body=String(value||'')}};
 const cfg={mount:'/web/rd-care',env:{RD_LEGACY_UI_PREVIEW:'1',
  RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:mode}};
 const uri=new URL('https://school.invalid/original-ui/'+name);
 assert.equal(preview({method:'GET',url:'/web/rd-care/original-ui/'+name},res,uri,cfg,
  ()=>({'Content-Security-Policy':"default-src 'self'"}),
  (_res,status,data)=>{out.status=status;out.body=JSON.stringify(data)}),true);
 return out;
}
function contrast(a,b){
 function luminance(x){
  const rgb=[1,3,5].map(i=>parseInt(x.slice(i,i+2),16)/255)
   .map(c=>c<=0.04045?c/12.92:Math.pow((c+0.055)/1.055,2.4));
  return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
 }
 const x=luminance(a),y=luminance(b);
 return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
}
test('LIVE staff shell gets opt-in Tailwind classes without changing original RAR',()=>{
 const live=serve().body;
 assert.match(live,/RD_CARE_TAILWIND_SHELL_V2/);
 assert.equal(live.split(Shell.MARK).length-1,1);
 assert.match(live,/<main class="shell rd-shell rd-tw-polished tw:font-sarabun tw:min-w-0">/);
 assert.match(live,/id="rdSidebarNav"/);
 assert.match(live,/id="rdMenuSearch"/);
 assert.match(live,/id="sidebarToggle"/);
 assert.match(live,/data-tab=/);
 assert.match(live,/id="logout"/);
 assert.match(live,/RD_CARE_TAILWIND_ATTENDANCE_V1/);
 assert.match(live,/RD_CARE_ADMIN_READINESS_PANEL_V1/);
 assert.match(live,/RD_CARE_ATTENDANCE_PARALLEL_READ_V1/);
 assert.match(live,/RD_CARE_STAFF_NAV_SCROLL_TOP_V1/);
 assert.equal(Shell.patch('app.js',live),live,'live renderer patched once');
 assert.equal(Shell.patch('app.js',Shell.patch('app.js',original)),
  Shell.patch('app.js',original),'source patch idempotent');
 assert.equal(Shell.patch('portal-ui.js',original),original);
 assert.doesNotMatch(original,/RD_CARE_TAILWIND_SHELL_V2|rd-tw-polished/);
 assert.doesNotMatch(serve('app.js','lab').body,/RD_CARE_TAILWIND_SHELL_V2/);
 assert.doesNotMatch(serve('portal-ui.js').body,/RD_CARE_TAILWIND_SHELL_V2/);
 const parsed=cp.spawnSync(process.execPath,['--input-type=module','--check'],
  {input:live,encoding:'utf8'});
 assert.equal(parsed.status,0,parsed.stderr);
});
test('new Tailwind design tokens are shipped as local static styles, not remote CDN',()=>{
 assert.ok(compiled.includes(marker));
 assert.equal(compiled.split(marker).length-1,1);
 assert.equal(input.split(marker).length-1,1);
 assert.equal(input.slice(input.indexOf(marker)),design,'source/output design layers match');
 const html=serve('index.html');
 assert.equal(html.status,200);
 assert.equal((html.body.match(/tailwind-ui\.css\?rd_tw=/g)||[]).length,1);
 const css=serve('tailwind-ui.css');
 assert.equal(css.status,200);
 assert.equal(css.body,compiled);
 assert.match(css.headers['Content-Type'],/text\/css/);
 assert.ok(compiled.includes('.tw\\:font-sarabun'),'genuine prefixed utilities available');
 assert.doesNotMatch(compiled,/@import\s+"tailwindcss"|tailwindcss\/preflight\.css|cdn\.tailwindcss\.com/);
 assert.ok(compiled.length<30000,'keep the additional staff design bundle compact');
});
test('green, blue and burgundy tokens are explicit and maintain accessible navigation ink',()=>{
 for(const key of ['green','ocean','burgundy'])
  assert.ok(design.includes('data-rd-school-theme="'+key+'"'),
   'theme '+key+' must stay supported');
 for(const phrase of [
  '--rdtw-ink:#193a32','--rdtw-canvas:#f3f9f6',
  '--rdtw-brand:#174d80','--rdtw-brand:#862c34',
  ':root[data-theme="dark"]','.rd-sidebar-nav .rd-sidebar-link.active'
 ])assert.ok(design.includes(phrase),'missing token '+phrase);
 assert.ok(contrast('#064d36','#ebf8f0')>=4.5,
  'selected green navigation passes WCAG AA');
 assert.ok(contrast('#e2f4eb','#07533e')>=4.5,
  'green sidebar navigation is readable');
 assert.ok(contrast('#193a32','#ffffff')>=4.5,
  'pupil name on a light card passes WCAG AA');
 assert.match(design,/prefers-reduced-motion:reduce/);
 assert.match(design,/@media print/);
});
test('attendance cards remain readable and operable at 320px with all status choices',()=>{
 for(const selector of [
  '.attendance-list .student','.attendance-list .student-name',
  '.attendance-list .student-sub','.attendance-list .pills',
  '.attendance-list .pill','.rd-mobile-bar'
 ])assert.ok(design.includes(selector),'missing student design '+selector);
 assert.match(design,/@media\(max-width:780px\)/);
 assert.match(design,/@media\(max-width:380px\)/);
 assert.match(design,/flex-wrap:wrap/);
 assert.match(design,/min-height:44px/);
 assert.match(design,/focus-visible/);
 assert.match(design,/#saveAttendance/);
 assert.doesNotMatch(design,/\.pill\[data-status|data-student\s*=|data-status\s*=|display:none|pointer-events:none/i);
 const live=serve().body;
 assert.match(live,/id="saveAttendance"/);
 assert.match(live,/data-student=/);
 assert.match(live,/data-status=/);
 assert.match(live,/el\.className='pill '\+\(chosen\?el\.dataset\.status:''\)/);
 assert.match(live,/api\('\/api\/attendance',\{method:'POST',body\}\)/);
 assert.match(live,/confirmAttendanceExit\(\)/);
});
test('brand refresh is scoped to staff UI and never resets role or security settings',()=>{
 assert.match(design,/\.rd-shell\.rd-tw-polished/);
 assert.doesNotMatch(design,/\b(?:body|html)\s*:\s*has\(/);
 assert.doesNotMatch(design,/^\s*(?:body|html|button|input|select|textarea)\s*\{/m);
 assert.doesNotMatch(design,/\.rd-portal-mobile/);
 const addon=read('src/rd-care-tailwind-shell.cjs');
 assert.doesNotMatch(addon,/\/api\/|localStorage|sessionStorage|fetch\(|\.remove\(|\.disabled\s*=/);
 assert.match(addon,/if\(name!=='app\.js'/);
});

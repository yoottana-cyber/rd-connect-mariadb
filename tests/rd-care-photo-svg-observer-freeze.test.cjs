'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const path=require('node:path'),vm=require('node:vm');
const {preview}=require('../src/legacy-preview.cjs');
const src=n=>fs.readFileSync(path.join(__dirname,'../src',n),'utf8');
function serve(name,role='staff'){
 const result={status:0,body:'',headers:{}};
 const res={writeHead(code,headers){result.status=code;result.headers=headers},
  end(data){result.body=String(data||'')}};
 const cfg={mount:'/web/rd-care',env:{RD_LEGACY_UI_PREVIEW:'1',
  RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:'live'}};
 const url='/web/rd-care/'+name+(name==='index.html'?'?login='+role:'');
 const uri=new URL('https://school.invalid/original-ui/'+name);
 assert.equal(preview({method:'GET',url},res,uri,cfg,
  ()=>({'Content-Security-Policy':"default-src 'self'; script-src 'self'; img-src 'self' data:"}),
  (_,code,payload)=>{result.status=code;result.body=JSON.stringify(payload);return true}),true);
 assert.equal(result.status,200,name);
 return result.body;
}
test('SVG observer skips shared student portrait placeholders, including previously cached markup',()=>{
 const svg=src('rd-care-svg-icons.js');
 assert.match(svg,/\.rd-photo-shared/);
 assert.match(svg,/\[data-rd-no-svg\]/);
 assert.match(svg,/parent\.closest\(skip\)/);
 new vm.Script(svg);
});
test('photo slot never resets an already converted SVG to emoji (prevents infinite DOM microtasks)',()=>{
 const source=src('rd-care-student-photo-display.js');
 const from=source.indexOf('function slot('),to=source.indexOf('function collect(){',from);
 assert.ok(from>=0&&to>from);
 const attrs={};
 const slot=vm.runInNewContext('('+source.slice(from,to).trim()+')',{
  idOf:v=>String(v),
  $:(q,root)=>root.querySelector(q),
  document:{createElement:()=>{throw Error('unexpected creation')}}
 });
 const existing={
  dataset:{rdPhotoId:'123',photoState:''},
  textContent:'',
  setAttribute:(k,v)=>{attrs[k]=v},
  querySelector:q=>q==='img,svg,.rd-svg-icon-box'?{nodeName:'svg'}:null
 };
 const target={querySelector:q=>q===':scope > .rd-photo-shared'?existing:null};
 for(let i=0;i<250;i++)slot(target,'123');
 assert.equal(existing.textContent,'','an already converted SVG must not be replaced');
 assert.equal(attrs['data-rd-no-svg'],'','placeholder opts out of the SVG observer');
});
test('new photo slots are excluded from SVG conversion from their first mutation',()=>{
 const source=src('rd-care-student-photo-display.js');
 const from=source.indexOf('function slot('),to=source.indexOf('function collect(){',from);
 const span={dataset:{},textContent:'',attributes:{},setAttribute(k,v){this.attributes[k]=v},
  querySelector(){return null}};
 const slot=vm.runInNewContext('('+source.slice(from,to).trim()+')',{
  idOf:v=>String(v),$:(q,root)=>root.querySelector(q),
  document:{createElement:()=>span}
 });
 let child=null;
 const target={querySelector:()=>child,prepend:s=>{child=s}};
 slot(target,'456');
 assert.equal(child,span);
 assert.equal(span.attributes['data-rd-no-svg'],'');
 assert.equal(span.textContent,'👤');
 assert.equal(span.dataset.rdPhotoId,'456');
});
test('staff and linked student/guardian dashboards load a private photo viewer without portal SVG observer',()=>{
 const staff=serve('index.html','staff');
 assert.ok(staff.includes('ui-svg-icons.js?rd_icons=20261116_svg_perf_contrast_v3'));
 assert.ok(staff.includes('student-photo-display.js?rd_photo_display=20261116_no_svg_loop_v2'));
 for(const role of ['student','guardian']){
  const page=serve('index.html',role);
  assert.ok(page.includes('portal-entry.js?rd_build='));
  assert.ok(page.includes('student-photo-display.js?rd_photo_display=20261117_portal_v1'));
  assert.equal((page.match(/student-photo-display\.js/g)||[]).length,1);
  assert.ok(!page.includes('ui-svg-icons.js'));
  assert.ok(!page.includes('student-photo-addon.js'));
 }
 assert.match(serve('ui-svg-icons.js'),/\.rd-photo-shared/);
 assert.match(serve('student-photo-display.js'),/data-rd-no-svg/);
});

test('staff Safe UI mode leaves login and attendance module active but bypasses optional observers',()=>{
 const html=serve('index.html','staff&rd_safe=1');
 assert.match(html,/type="module" src="\.\/app\.js\?rd_build=/);
 assert.ok(html.includes('compat-preview.js'));
 for(const optional of ['ui-svg-icons.js','student-photo-display.js','student-photo-addon.js',
  'dmc-history-addon.js','attendance-report-addon.js']){
  assert.ok(!html.includes('<script defer src="./'+optional),optional+' should be omitted in Safe UI');
 }
 // The visible build/Safe UI caption was intentionally removed from
 // the redesigned launch and login screens. Safe mode is proved by omitted
 // optional scripts while the pinned diagnostic build meta remains available.
 assert.match(html,/<meta name="rd-connect-release" content="[a-f0-9]{20}">/);
 assert.doesNotMatch(html,/rd-care-version-label|aria-label="เวอร์ชัน RD Care"/);
 assert.equal(serve('index.html','student&rd_safe=1'),serve('index.html','student'),
  'staff-only Safe UI flag must not change the student portal');
});

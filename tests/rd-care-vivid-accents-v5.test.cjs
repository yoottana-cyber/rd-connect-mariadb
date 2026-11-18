'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {preview}=require('../src/legacy-preview.cjs');
const source=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-reference-layout-v3.css'),'utf8');
const original=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/app.js'),'utf8');
const mark='/* RD_CARE_VIVID_ACCENTS_V5';
const index=source.indexOf(mark);
const nextSection=source.indexOf('/* Shared screen surfaces and the staff dashboard. */',index);
const vivid=source.slice(index,nextSection>index?nextSection:undefined);
function serve(filename,query='',mode='live'){
 const result={status:0,headers:{},body:''};
 const res={writeHead(code,headers){result.status=code;result.headers=headers},
  end(bytes){result.body=bytes?String(bytes):''}};
 const url='/web/rd-care/original-ui/'+filename+query;
 const uri=new URL('/original-ui/'+filename+query,'https://school.invalid');
 const cfg={mount:'/web/rd-care',env:{
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:mode
 }};
 preview({method:'GET',url},res,uri,cfg,
  ()=>({'Content-Security-Policy':"default-src 'self'"}),
  (_r,code,body)=>{result.status=code;result.body=JSON.stringify(body)});
 return result;
}
function luminance(hex){
 return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255)
  .map(x=>x<=0.04045?x/12.92:((x+.055)/1.055)**2.4)
  .reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
}
function ratio(a,b){
 const x=luminance(a),y=luminance(b);
 return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
}
test('vivid V5 is one extra section in existing optional reference stylesheet',()=>{
 assert.ok(index>0,'existing V4 CSS precedes V5');
 assert.equal(source.split(mark).length-1,1);
 assert.ok(vivid.length<9000,'avoid a new framework-sized override');
 assert.equal(serve('reference-layout.css').body,source);
 for(const query of ['', '?login=student','?login=guardian']){
  const out=serve('index.html',query);
  assert.equal(out.status,200);
  assert.equal((out.body.match(/reference-layout\.css\?rd_visual=/g)||[]).length,1);
  assert.match(out.body,/reference-layout\.css\?rd_visual=20261117_reference_v6_executive/);
 }
 assert.doesNotMatch(serve('index.html','?rd_safe=1').body,/reference-layout\.css\?rd_visual=/);
 assert.equal(serve('reference-layout.css','','lab').status,404);
});
test('vivid icon colors are sufficiently dark for white label and SVG ink',()=>{
 const colors=[
  ['blue','#1262b0'],['violet','#6446b7'],['coral','#b73543'],
  ['pink','#a3286a'],['amber','#955000'],['teal','#087654'],
  ['cyan','#075c86'],['indigo','#114b95']
 ];
 for(const [name,color] of colors){
  assert.ok(vivid.includes('--rdr-vivid-'+name+':'+color),name+' token');
  assert.ok(ratio(color,'#ffffff')>=4.5,
   name+' white on '+color+' '+ratio(color,'#ffffff').toFixed(2)+':1');
 }
 assert.match(vivid,/\.quick-action\.quick-blue/);
 assert.match(vivid,/\.quick-action\.quick-purple/);
 assert.match(vivid,/\.quick-action\.quick-pink/);
 assert.match(vivid,/\.quick-action\.quick-orange/);
 assert.match(vivid,/\.quick-action\.quick-teal/);
 assert.match(vivid,/\.quick-symbol\{/);
 assert.match(vivid,/color:var\(--rdr-vivid-ink\)!important/);
});
test('visible brightness on quick links and top borders leaves status semantics intact',()=>{
 for(const tone of ['violet','cyan','blue','indigo','rose','amber','green']){
  assert.ok(vivid.includes('.rd-care-dash-stat.stat-'+tone),'stat '+tone);
 }
 for(const token of [
  '--rdr-pale-blue','#fff 52%',
  '--rdr-pale-violet','--rdr-pale-pink','--rdr-pale-amber',
  '.rd-settings-panel','.rd-photo-item','.rd-dmc-section','.rd-ar-page',
  '.rd-portal-quick'
 ])assert.ok(vivid.includes(token),'missing bright visual accent '+token);
 assert.doesNotMatch(vivid,/\.pill\[data-status|\.status-(?:present|late|absent|leave|truancy)|data-student=|\/api\/|fetch\(|localStorage|sessionStorage/);
 assert.doesNotMatch(vivid,/\bdisplay\s*:\s*none\b|pointer-events\s*:\s*none\b|overflow-x\s*:\s*hidden/i);
 assert.doesNotMatch(vivid,/^\s*(?:html|body|button|input|select|textarea)\s*\{/m);
 assert.match(vivid,/prefers-reduced-motion:reduce/);
 assert.match(vivid,/@media print/);
 assert.ok(original.includes("data-status="),'do not alter original attendance interactions');
});
test('colorful accents retain original green theme, dark mode, mobile and print',()=>{
 for(const token of [
  '.rd-shell.rd-tw-polished','.rd-portal-mobile',
  ':root:not([data-theme="dark"])',
  ':root[data-theme="dark"]',
  '@media(max-width:780px)','@media print'
 ])assert.ok(vivid.includes(token),'missing UI scope '+token);
 const strip=vivid.replace(/\/\*[\s\S]*?\*\//g,'');
 let braces=0;
 for(const c of strip){
  if(c==='{')braces++;
  if(c==='}')braces--;
  assert.ok(braces>=0,'unexpected closing CSS brace');
 }
 assert.equal(braces,0,'unclosed CSS declaration');
 const out=serve('app.js');
 assert.equal(out.status,200);
 assert.match(out.body,/RD_CARE_TAILWIND_SHELL_V2/);
 assert.match(out.body,/RD_CARE_ATTENDANCE_PARALLEL_READ_V1/);
 assert.match(out.body,/confirmAttendanceExit\(\)/);
});

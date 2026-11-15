'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {preview}=require('../src/legacy-preview.cjs');
const cssPath=path.resolve(__dirname,'../src/rd-care-modern-thai-v7.css');
function resAt(name,mode='live',method='GET'){
 const capture={status:null,headers:{},body:''};
 const req={method};
 const res={writeHead(status,headers){capture.status=status;capture.headers=headers},
  end(data){capture.body=String(data||'')}};
 const cfg={mount:'/web/rd-care',env:{
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:mode
 }};
 const served=preview(req,res,{pathname:'/original-ui/'+name},cfg,
  ()=>({"Content-Security-Policy":"default-src 'self'; style-src 'self'"}),
  (_res,status,data)=>{capture.status=status;capture.body=JSON.stringify(data);return true});
 assert.equal(served,true);
 return capture;
}
test('modern Thai theme is served only on live, after existing Emerald visuals',()=>{
 const page=resAt('index.html');
 assert.equal(page.status,200);
 const html=page.body;
 const old=html.indexOf('emerald-ui-v6.css?');
 const next=html.indexOf('modern-thai-v7.css?rd_visual=20261116_v7_initial');
 assert.ok(old>=0&&next>old);
 assert.equal(resAt('modern-thai-v7.css','lab').status,404);
 assert.doesNotMatch(resAt('index.html','lab').body,/modern-thai-v7\.css/);
 const css=resAt('modern-thai-v7.css');
 assert.equal(css.status,200);
 assert.match(css.headers['Content-Type'],/text\/css/);
 assert.equal(css.headers['Cache-Control'],'no-store');
 assert.match(css.body,/--rd-care-font:/);
 assert.equal(resAt('modern-thai-v7.css','live','HEAD').body,'');
});
test('visual layer chooses modern Thai UI font and preserves icon/print behavior',()=>{
 const css=fs.readFileSync(cssPath,'utf8');
 assert.match(css,/--rd-care-font:"Prompt","Noto Sans Thai","Leelawadee UI"/);
 assert.match(css,/html,body\{\s*font-family:var\(--rd-care-font\)!important/);
 assert.match(css,/@media print\{/);
 assert.doesNotMatch(css,/@import\s|url\(\s*https?:|\.ttf|\.woff/);
 assert.doesNotMatch(css,/display:none!important|pointer-events:none!important|visibility:hidden!important/);
});
test('new skin covers navigation, cards, attendance, DMC, reports and mobile without route changes',()=>{
 const css=fs.readFileSync(cssPath,'utf8');
 for(const selector of [
  '.rd-shell .rd-sidebar','.rd-sidebar-label','.rd-shell>.top',
  '.rd-content-head','.rd-care-dash-stat-info',
  '.rd-care-dash-hero','.rd-photo-head','.rd-dmc-head','.rd-ar-hero',
  '.table th','.rd-ar-table th','.attendance-list .pill',
  '.rd-portal-mobile','.login-wrap','@media(max-width:780px)'
 ])assert.ok(css.includes(selector),'missing visual section '+selector);
 const report=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-attendance-print.css'),'utf8');
 assert.match(report,/@page rd-daily \{size:A4 portrait/);
 assert.match(report,/@page rd-monthly \{size:A3 landscape/);
});

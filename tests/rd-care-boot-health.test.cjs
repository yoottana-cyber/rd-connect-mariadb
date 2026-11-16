'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const base=path.resolve(__dirname,'..');
const source=fs.readFileSync(path.join(base,'src/rd-care-boot-health.js'),'utf8');
const {preview}=require('../src/legacy-preview.cjs');
function served(name,mode='live',method='GET'){
 const result={status:0,body:'',headers:{}};
 const res={writeHead(n,headers){result.status=n;result.headers=headers;},end(data){result.body=String(data||'')}};
 const cfg={mount:'/web/rd-care',env:{RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:mode}};
 assert.equal(preview({method},res,{pathname:'/original-ui/'+name},cfg,
  ()=>({'Content-Security-Policy':"default-src 'self'; script-src 'self'"}),
  (r,n,value)=>{result.status=n;result.body=JSON.stringify(value);return true}),true);
 return result;
}
test('stuck startup splash provides no-JS recovery link and pre-module error watcher',()=>{
 const html=served('index.html').body;
 assert.match(html,/class="rd-boot-help"/);
 assert.match(html,/href="\.\/api\/ui-recovery"/);
 assert.match(html,/ui-boot-health\.js\?rd_boot=/);
 assert.ok(html.indexOf('ui-boot-health.js?')<html.indexOf('app.js?rd_build='));
 assert.equal((html.match(/ui-boot-health\.js\?/g)||[]).length,1);
 assert.ok(html.includes('กำลังเตรียม RD Care'));
 const js=served('ui-boot-health.js');
 assert.equal(js.status,200);
 assert.match(js.headers['Content-Type'],/javascript/);
 assert.equal(js.headers['Cache-Control'],'no-store');
 assert.equal(served('ui-boot-health.js','live','HEAD').body,'');
 assert.equal(served('ui-boot-health.js','lab').status,404);
 assert.doesNotThrow(()=>new Function(js.body));
});
test('early error watcher displays a safe module filename only while original splash remains',()=>{
 const events={},timers=[];
 const elements=[];
 const make=(tag)=>{
  const o={tagName:tag.toUpperCase(),children:[],textContent:'',className:'',
   setAttribute(k,v){this[k]=v;},
   append(...xs){this.children.push(...xs)}};
  elements.push(o);return o;
 };
 let appended=null;
 let loading=true;
 const root={querySelector(selector){
  if(selector===':scope > .loading')return loading?{}:null;
  return null;
 },appendChild(node){appended=node;}};
 const doc={
  baseURI:'https://ratsada.ac.th/web/rd-care/?login=student',
  readyState:'complete',getElementById:id=>id==='app'?root:null,
  createElement:make,
  addEventListener:(name,cb)=>events[name]=cb
 };
 const win={addEventListener:(name,fn)=>events[name]=fn,
  setTimeout:(fn,ms)=>timers.push({fn,ms})};
 vm.runInNewContext(source,{window:win,document:doc,URL});
 assert.equal(timers.length,1);
 assert.equal(timers[0].ms,9000);
 events.error({target:{tagName:'SCRIPT',src:'https://ratsada.ac.th/web/rd-care/portal-ui.js'}});
 timers[0].fn();
 assert.ok(appended);
 assert.equal(appended.role,'alert');
 assert.ok(elements.some(e=>e.textContent==='ไม่สามารถโหลดไฟล์ JavaScript: portal-ui.js'));
 assert.ok(elements.some(e=>e.href==='https://ratsada.ac.th/web/rd-care/api/ui-recovery'));
 loading=false;
 appended=null;
 timers[0].fn();
 assert.equal(appended,null,'a functioning login page must not be replaced');
});
test('boot watcher never reads credentials, cookie values or portal records',()=>{
 assert.doesNotMatch(source,/\b(?:localStorage|sessionStorage)\s*\.|document\.cookie|[\"']password[\"']|studentNo|student_id|accountId|\/api\/portal\//);
 assert.match(source,/unhandledrejection/);
 assert.match(source,/querySelector\(':scope > \.loading'\)/);
 assert.match(source,/window\.addEventListener\('error'/);
});

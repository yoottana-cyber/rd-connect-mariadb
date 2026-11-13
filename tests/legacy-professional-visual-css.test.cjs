'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),
 fs=require('node:fs'),path=require('node:path');
const {preview}=require('../src/legacy-preview.cjs');
const base=path.resolve(__dirname,'..');
const css=fs.readFileSync(path.join(base,'src/legacy-professional-ui.css'),'utf8');
function served(name,mode='live',method='GET'){
 const result={status:0,headers:{},body:''};
 const handled=preview({method},{
  writeHead(status,headers){result.status=status;result.headers=headers},
  end(body){result.body=String(body||'')}
 },{pathname:'/original-ui/'+name},{
  mount:'/web/rd-connect-rebuild-lab',
  env:{RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:mode}
 },()=>({'Content-Security-Policy':"script-src 'self'; style-src 'self'"}),
 (_res,status,data)=>{result.status=status;result.body=JSON.stringify(data);return true});
 assert.equal(handled,true);
 return result;
}
test('CSS is optional, LIVE-only, versioned, loaded AFTER original RAR design system',()=>{
 const html=served('index.html');
 assert.equal(html.status,200);
 assert.equal((html.body.match(/professional-ui\.css/g)||[]).length,1);
 assert.match(html.body,/rd-design-system\.css/);
 assert.match(html.body,/professional-ui\.css\?rd_visual=20261109_dashboard_v3/);
 assert.ok(html.body.indexOf('rd-design-system.css')<
  html.body.indexOf('professional-ui.css'));
 assert.ok(html.body.indexOf('professional-ui.css')<
  html.body.indexOf('</head>'));
 assert.match(html.body,/<script type="module" src="\.\/app\.js(?:\?[^"]*)?"><\/script>/);
 const style=served('professional-ui.css');
 assert.equal(style.status,200);
 assert.equal(style.headers['Content-Type'],'text/css; charset=utf-8');
 assert.equal(style.headers['Cache-Control'],'no-store');
 assert.equal(style.headers['Content-Length'],Buffer.byteLength(css));
 assert.equal(style.body,css);
 assert.equal(served('professional-ui.css','lab').status,404);
 assert.doesNotMatch(served('index.html','lab').body,/professional-ui\.css/);
 const head=served('professional-ui.css','live','HEAD');
 assert.equal(head.status,200);
 assert.equal(head.body,'');
 assert.equal(head.headers['Content-Length'],Buffer.byteLength(css));
});
test('visual patch never replaces JavaScript, Login or original RAR styles',()=>{
 for(const module of ['app.js','admin-settings.js','student-affairs.js',
  'portal-ui.js','personnel-import.js']){
  const res=served(module);
  assert.equal(res.status,200,module);
  assert.doesNotMatch(res.body,/rd_visual=20261109_dashboard_v3|legacy-professional-ui\.css/,module);
 }
 const original=fs.readFileSync(path.join(base,'legacy-original-web/index.html'),'utf8');
 assert.doesNotMatch(original,/professional-ui\.css/);
 for(const name of ['app.css','rd-design-system.css','student-affairs.css',
  'admin-settings.css','login.css','portal-mobile.css']){
  const original=fs.readFileSync(path.join(base,'legacy-original-web',name),'utf8');
  assert.equal(typeof original,'string');
  assert.ok(original.length>100);
 }
});
test('all major existing views have a scoped professional treatment',()=>{
 for(const selector of [
  '.rd-shell','.rd-workspace','.rd-sidebar','.rd-content-head',
  '.dashboard-hero','.quick-action','.rd-settings','.rd-settings-panel',
  '.rd-settings-stat','.rd-affairs-hero','.rd-affairs-tabs',
  '.rd-att-table-progress','.table-wrap','.table',
  '.field label','.field input','.field select',
  '.rd-portal-mobile','.rd-portal-content','.rd-portal-card',
  '.rd-portal-bottom','.login-wrap','.login-card',
  '@media(max-width:780px)','@media(max-width:480px)',
  '@media(prefers-reduced-motion:reduce)','@media print',
  '[data-theme="dark"]'
 ])assert.ok(css.includes(selector),'missing expected styling '+selector);
});
test('safe CSS contract: no functionality-hiding declarations or remote dependencies',()=>{
 assert.doesNotMatch(css,/@import\b|url\s*\(\s*["']?https?:/i);
 assert.doesNotMatch(css,/\bdisplay\s*:\s*none\b/i);
 assert.doesNotMatch(css,/\bvisibility\s*:\s*hidden\b/i);
 assert.doesNotMatch(css,/\bpointer-events\s*:\s*none\b/i);
 assert.doesNotMatch(css,/\bposition\s*:\s*(?:fixed|absolute)\b/i);
 assert.doesNotMatch(css,/\b(?:cursor\s*:\s*not-allowed|opacity\s*:\s*0)\b/i);
 assert.doesNotMatch(css,/!important\b/i);
 assert.doesNotMatch(css,/\b(?:-webkit-user-select|user-select)\s*:\s*none\b/i);
 assert.doesNotMatch(css,/\b(?:transition\s*:\s*all|animation\s*:)\b/i);
 assert.ok(css.includes('input[type="checkbox"]'));
 assert.ok(css.includes('focus-visible'),'do not remove keyboard focus visibility');
});
test('CSS braces, comments and strings are balanced; no unterminated rules',()=>{
 const pairs={'}':'{',']':'[',')':'('};
 const stack=[];let comment=false,string=null,escape=false;
 for(let i=0;i<css.length;i++){
  const c=css[i],next=css[i+1];
  if(comment){
   if(c==='*'&&next==='/'){comment=false;i++}
   continue;
  }
  if(string){
   if(escape){escape=false;continue}
   if(c==='\\'){escape=true;continue}
   if(c===string)string=null;
   continue;
  }
  if(c==='/'&&next==='*'){comment=true;i++;continue}
  if(c==='"'||c==="'"){string=c;continue}
  if('([{'.includes(c))stack.push(c);
  else if(')]}'.includes(c)){
   assert.equal(stack.pop(),pairs[c], 'unbalanced CSS token at offset '+i);
  }
 }
 assert.equal(comment,false,'open CSS comment');
 assert.equal(string,null,'open CSS string');
 assert.deepEqual(stack,[],'open CSS rules');
 const rules=(css.match(/{/g)||[]).length;
 assert.ok(rules>=100,'expected complete styling, not a partial file');
});

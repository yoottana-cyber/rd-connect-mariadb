'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),
 fs=require('node:fs'),path=require('node:path');
const Preview=require('../src/legacy-preview.cjs');
const root=path.resolve(__dirname,'../legacy-original-web');
function served(name){
 const out={};
 const headers=()=>({'Content-Security-Policy':"default-src 'self'; img-src 'self' data:"});
 Preview.preview({method:'GET'},{
  writeHead(code,all){out.status=code;out.headers=all},
  end(bytes){out.body=String(bytes)}
 },{pathname:'/original-ui/'+name},{
  mount:'/web/rd-connect-rebuild-lab',
  env:{RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',
   RD_LEGACY_ADJUST_WRITE_LAB:'0'}
 },headers,()=>{throw Error('unexpected response')});
 assert.equal(out.status,200,name);
 return out.body;
}
test('original app UI exposes approved policy menu for affairs/admin while keeping original assets byte exact',()=>{
 const old=fs.readFileSync(path.join(root,'app.js'),'utf8');
 const js=served('app.js');
 assert.doesNotMatch(js,/^import \{createLabScorePolicy\}/m);
 assert.match(js,/await import\('\.\/score-policy-lab\.js'\)/);
 assert.match(js,/scorePolicyLab=module\.createLabScorePolicy/);
 assert.match(js,/จัดการเกณฑ์คะแนน \(LAB\)/);
 assert.match(js,/if\(tab==='scorePolicyLab'\)/);
 assert.match(js,/student_affairs/);
 assert.equal(fs.readFileSync(path.join(root,'app.js'),'utf8'),old);
});
test('original adjustment writer gets same UUID across retry while preserving original module',()=>{
 const old=fs.readFileSync(path.join(root,'behavior-adjustment.js'),'utf8');
 const js=served('behavior-adjustment.js');
 assert.match(js,/pendingFingerprint/);
 assert.match(js,/pendingRequestId/);
 assert.match(js,/crypto\.randomUUID\(\)/);
 assert.match(js,/request_id:state\.pendingRequestId/);
 assert.match(js,/state\.pendingFingerprint='';state\.pendingRequestId=null/);
 assert.match(js,/api\('\/api\/affairs\/behavior\/adjust\/preview'/);
 assert.equal(fs.readFileSync(path.join(root,'behavior-adjustment.js'),'utf8'),old);
});
test('policy editor javascript served on original UI route parses and exports a functional loader',()=>{
 const source=served('score-policy-lab.js');
 assert.match(source,/createLabScorePolicy/);
 assert.match(source,/data-policy-create/);
 assert.match(source,/data-policy-active/);
 assert.match(source,/\/api\/affairs\/behavior\/policy/);
 const factory=new Function(source.replace('export function createLabScorePolicy','function createLabScorePolicy')+
  '\nreturn createLabScorePolicy;')();
 assert.equal(typeof factory,'function');
 const calls=[];
 const o=factory({api:async route=>{calls.push(route);return {
  merit:[],adjustment:[],conduct:[],merit_available:true,adjustment_available:true
 }},mount:()=>{},safeRun:x=>x,toast:()=>{},getTab:()=>null});
 assert.equal(typeof o.load,'function');
 // Inactive tab makes DOM unnecessary while still proving the route.
 return o.load().then(()=>assert.deepEqual(calls,['/api/affairs/behavior/policy']));
});

test('policy page displays read-only disabled controls until authorized LAB flags are enabled',async()=>{
 const source=served('score-policy-lab.js');
 const vm=require('node:vm');
 const context={document:{querySelector:()=>null,querySelectorAll:()=>[]},window:{confirm:()=>true}};
 const factory=vm.runInNewContext(source.replace('export function createLabScorePolicy','function createLabScorePolicy')+
  '\ncreateLabScorePolicy',context);
 const base={
  merit:[{id:1,code:'G',title:'ความดี',points:5,active:1}],
  adjustment:[{id:2,code:'A',title:'ปรับพฤติกรรม',points:5,active:1}],
  conduct:[],merit_available:true,adjustment_available:true
 };
 async function display(merit,adjustment){
  let markup='';
  const component=factory({api:async()=>({...base,merit_write_enabled:merit,adjustment_write_enabled:adjustment}),
   mount:x=>{markup=x},safeRun:async x=>x(),toast:()=>{},getTab:()=> 'scorePolicyLab'});
  await component.load();return markup;
 }
 const off=await display(false,false);
 assert.match(off,/โหมดอ่านอย่างเดียว/);
 assert.doesNotMatch(off,/data-policy-create='merit'/);
 assert.doesNotMatch(off,/data-policy-create='adjustment'/);
 assert.match(off,/disabled>ระงับเกณฑ์/);
 const on=await display(true,true);
 assert.match(on,/data-policy-create='merit'/);
 assert.match(on,/data-policy-create='adjustment'/);
 assert.doesNotMatch(on,/โหมดอ่านอย่างเดียว/);
});

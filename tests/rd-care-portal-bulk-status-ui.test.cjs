'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const path=require('node:path'),vm=require('node:vm');
const Live=require('../src/legacy-live-ui.cjs');
const original=fs.readFileSync(path.join(__dirname,'../legacy-original-web/portal-admin.js'),'utf8');
const served=Live.cleanLiveUi('portal-admin.js',original);
const tableSource=Live.cleanLiveUi('portal-table.js',
 fs.readFileSync(path.join(__dirname,'../legacy-original-web/portal-table.js'),'utf8'));
const table=new Function(tableSource.replace(/^export /gm,'')+
 '\nreturn {fetchPortalRows,pageWindow,normalizePageSize,PORTAL_PAGE_SIZES};')();
const accounts=[
 {id:10,username:'guardian10',display_name:'ผู้ปกครอง ก',role:'guardian',active:1},
 {id:11,username:'guardian11',display_name:'ผู้ปกครอง ข',role:'guardian',active:1},
 {id:12,username:'guardian12',display_name:'ผู้ปกครอง ค',role:'guardian',active:0}
];
function harness(available=accounts){
 const events=new Map(),nodes=new Map(),calls=[],renders=[],toasts=[];
 const currentRows=new Map(available.map(x=>[x.id,x]));
 const document={
  querySelector(selector){
   if(!nodes.has(selector))nodes.set(selector,{
    value:'',isConnected:true,disabled:false,
    addEventListener(event,fn){events.set(selector+':'+event,fn)}
   });
   return nodes.get(selector);
  },
  querySelectorAll(selector){
   if(selector==='[data-portal-bulk-id]')return available.map(account=>({
    checked:true,dataset:{portalBulkId:String(account.id)},
    addEventListener(event,fn){events.set('selected:'+account.id+':'+event,fn)}
   }));
   return [];
  }
 };
 const formData=class {
  constructor(form){this.data=form?.values||{}}
  get(key){return this.data[key]}
 };
 const factory=new Function('planStudentAccounts','createPortalRosterImport',
  'fetchPortalRows','pageWindow','normalizePageSize','PORTAL_PAGE_SIZES',
  'document','sessionStorage','FormData','confirm','window',
  served.replace(/^import .*?;\s*$/gm,'').replace(/^export /gm,'')+
  '\nreturn createPortalAdmin;');
 const build=factory(()=>({items:[],ready:[],skipped:[]}),
  ()=>({render(){}}),table.fetchPortalRows,table.pageWindow,
  table.normalizePageSize,table.PORTAL_PAGE_SIZES,document,
  {getItem(){return null}},formData,()=>true,{});
 const api=async(uri,init)=>{
  calls.push({uri,init});
  if(uri==='/api/admin/portal/summary')return {student_accounts:0,
   guardian_accounts:available.length,links:0,students_without_guardian:0};
  if(uri.startsWith('/api/admin/portal/accounts?'))return {page:1,total:available.length,
   has_more:false,items:available};
  if(uri==='/api/admin/portal/accounts/bulk-status/preview'){
   const {role,action,ids}=init.body;
   const picked=ids.map(id=>currentRows.get(Number(id)));
   return {read_only:true,role,action,items:picked,count:picked.length,
    expires_at:Date.now()+300000,preview_token:'a'.repeat(64),
    confirmation:(action==='suspend'?'ระงับ ':'เปิดใช้ ')+picked.length};
  }
  if(uri==='/api/admin/portal/accounts/bulk-status/commit')
   return {ok:true,changed:init.body.items.length,role:init.body.role,action:init.body.action};
  throw Error('unexpected API '+uri);
 };
 const app=build({api,mount:html=>renders.push(html),toast:text=>toasts.push(text),
  rooms:[],safeRun:fn=>fn(),view:'guardian'});
 return {app,events,nodes,calls,renders,toasts,accounts:available};
}
test('immutable original portal Admin remains intact; bulk guard composes with existing reset and status controls',()=>{
 assert.match(served,/RD_CARE_PORTAL_BULK_STATUS_UI_V1/);
 assert.match(served,/RD_CARE_PORTAL_ACCOUNT_STATUS_UI_V1/);
 assert.match(served,/RD_CARE_PORTAL_RELATIONSHIP_GUARD_V1/);
 assert.doesNotMatch(original,/RD_CARE_PORTAL_BULK_STATUS_UI_V1/);
 assert.equal(Live.cleanLiveUi('portal-admin.js',served),served);
 assert.doesNotThrow(()=>new Function(served.replace(/^import .*?;\s*$/gm,'').replace(/^export /gm,'')));
 assert.match(served,/data-status-portal/);
 assert.match(served,/portalBulkReview/);
 const app=Live.cleanLiveUi('app.js',
  fs.readFileSync(path.join(__dirname,'../legacy-original-web/app.js'),'utf8'));
 assert.match(app,/portal-admin\.js\?rd_portal_bulk=20261112_v4/);
});
test('Admin selects only two visible accounts, checks preview identities and typed phrase, commits only those IDs',async()=>{
 const f=harness();
 await f.app.load();
 assert.match(f.renders.at(-1),/เลือกแล้ว 0 \/ 50 บัญชี/);
 assert.match(f.renders.at(-1),/data-portal-bulk-id="10"/);
 const pick=(id)=>{
  // The DOM change callback captures its own checkbox; dispatch it via a
  // synthetic adapter callback to exercise the real UI handler.
  const cb=f.events.get('selected:'+id+':change');
  assert.equal(typeof cb,'function');
  cb();
 };
 // Real selection handlers read element.checked; provide checked=true from
 // the mock element definition in this fixture below.
 f.events.get('selected:10:change')();
 f.events.get('selected:11:change')();
 assert.match(f.renders.at(-1),/เลือกแล้ว 2 \/ 50 บัญชี/);
 assert.equal(f.calls.filter(x=>x.uri.includes('bulk-status')).length,0);
 await f.events.get('#portalBulkPreviewSuspend:click')();
 const before=f.calls.at(-1);
 assert.equal(before.uri,'/api/admin/portal/accounts/bulk-status/preview');
 assert.deepEqual(before.init.body.ids,['10','11']);
 assert.match(f.renders.at(-1),/ผู้ปกครอง ก/);
 assert.match(f.renders.at(-1),/ผู้ปกครอง ข/);
 assert.match(f.renders.at(-1),/พิมพ์ <strong>ระงับ 2<\/strong>/);
 f.nodes.set('#portalBulkConfirmation',{value:'ระงับ 1',isConnected:true});
 await f.events.get('#portalBulkCommit:click')();
 assert.equal(f.calls.filter(x=>x.uri.endsWith('/commit')).length,0);
 f.nodes.get('#portalBulkConfirmation').value='ระงับ 2';
 await f.events.get('#portalBulkCommit:click')();
 const commit=f.calls.find(x=>x.uri.endsWith('/commit'));
 assert.equal(commit.init.body.confirmation,'ระงับ 2');
 assert.deepEqual(commit.init.body.items.map(x=>x.id),[10,11]);
 assert.equal(commit.init.body.preview_token,'a'.repeat(64));
 assert.match(f.renders.at(-1),/เลือกแล้ว 0 \/ 50 บัญชี/);
});
test('mixed-status selection is not eligible for either bulk operation',async()=>{
 const f=harness();await f.app.load();
 f.events.get('selected:10:change')();
 f.events.get('selected:12:change')();
 assert.match(f.renders.at(-1),/กรุณาเลือกบัญชีที่มีสถานะเดียวกัน/);
 await f.events.get('#portalBulkPreviewSuspend:click')();
 await f.events.get('#portalBulkPreviewActivate:click')();
 assert.equal(f.calls.filter(x=>x.uri.includes('bulk-status')).length,0);
});
test('on a reload or filter change, selected accounts are cleared; no carryover from older pages',async()=>{
 const f=harness();await f.app.load();
 f.events.get('selected:10:change')();
 assert.match(f.renders.at(-1),/เลือกแล้ว 1 \/ 50 บัญชี/);
 await f.events.get('#portalSearchClear:click')();
 assert.match(f.renders.at(-1),/เลือกแล้ว 0 \/ 50 บัญชี/);
});
test('route bridge maintains Admin role + CSRF for both preview and commit',async()=>{
 const source=fs.readFileSync(path.join(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 const base='/web/rd-connect-rebuild-lab/',csrf='d'.repeat(64),calls=[];
 const window={fetch:async(url,init={})=>{
  calls.push({url:String(url),init});
  const data=String(url).endsWith('/api/me')?
   {account:{id:1,username:'admin',role:'admin'},csrf}:{ok:true};
  return new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json'}});
 }};
 vm.runInNewContext(source,{window,document:{currentScript:{src:'https://ratsada.ac.th'+base+'compat-preview.js'}},
  location:{origin:'https://ratsada.ac.th',href:'https://ratsada.ac.th'+base},URL,Headers,Response,console});
 for(const verb of ['preview','commit']){
  const res=await window.fetch(base+'api/admin/portal/accounts/bulk-status/'+verb,
   {method:'POST',body:JSON.stringify({role:'student',action:'suspend'})});
  assert.equal(res.status,200);
  const forwarded=calls.at(-1);
  assert.ok(forwarded.url.endsWith('legacy-preview/admin/portal/accounts/bulk-status/'+verb));
  assert.equal(forwarded.init.headers.get('X-RD-CSRF'),csrf);
  assert.equal(forwarded.init.credentials,'same-origin');
 }
});


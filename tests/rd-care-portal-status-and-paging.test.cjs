'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const D=require('../src/database.cjs'),Portal=require('../src/legacy-portal-admin-live.cjs');
const Live=require('../src/legacy-live-ui.cjs');
const admin={id:1,role:'admin'},teacher={id:2,role:'teacher'};
const sourceTable=fs.readFileSync(path.join(__dirname,'../legacy-original-web/portal-table.js'),'utf8');
const servedTable=Live.cleanLiveUi('portal-table.js',sourceTable);
const exportToCommon=s=>s.replace(/^export /gm,'');
function table(){
 return new Function(exportToCommon(servedTable)+
  '\nreturn {PORTAL_PAGE_SIZES,normalizePageSize,pageWindow,portalListUrl,fetchPortalRows};')();
}
function stub(data){
 const previous={one:D.one,rows:D.rows},calls=[];
 D.one=async(_db,sql,args)=>{calls.push({kind:'count',sql,args});return {n:data.length}};
 D.rows=async(_db,sql,args)=>{calls.push({kind:'list',sql,args});
  return data.filter(row=>{
   const activeFilter=sql.includes('a.active=?')||sql.includes('g.active=?');
   if(!activeFilter)return true;
   const expected=args[1];
   return Number(row.active??row.guardian_active)===expected;
  });};
 return {calls,restore(){D.one=previous.one;D.rows=previous.rows}};
}
test('status filters are enforced by server SQL for school account and guardian link lists',async()=>{
 const mock=stub([{id:42,active:0,guardian_active:0,guardian_account_id:42,student_id:15}]);
 try{
  const suspended=await Portal.accounts({},admin,{role:'guardian',status:'suspended',q:'ผู้ปกครอง'});
  assert.equal(suspended.items.length,1);
  assert.equal(suspended.items[0].active,0);
  assert.match(mock.calls[0].sql,/a.active=\?/);
  assert.deepEqual(mock.calls[0].args.slice(0,2),['guardian',0]);
  assert.equal(mock.calls[0].args[2],'%ผู้ปกครอง%');
  const rel=await Portal.links({},admin,{status:'active',page:1,limit:25});
  assert.equal(rel.items.length,0);
  assert.match(mock.calls.at(-2).sql,/g.active=\?/);
  assert.deepEqual(mock.calls.at(-2).args,[1]);
  const all=await Portal.accounts({},admin,{role:'student'});
  assert.doesNotMatch(mock.calls.at(-2).sql,/a.active=\?/);
  assert.equal(all.total,1);
  for(const invalid of ['disabled','0','true',99]){
   await assert.rejects(()=>Portal.accounts({},admin,{role:'student',status:invalid}),
    {status:400,code:'invalid_portal_status_filter'});
  }
  await assert.rejects(()=>Portal.accounts({},teacher,{role:'student',status:'suspended'}),
   {status:403,code:'forbidden'});
 }finally{mock.restore()}
});
test('immutable portal table adapter sends the same status through every paginated request',async()=>{
 const f=table();
 assert.match(servedTable,/RD_CARE_PORTAL_FILTER_PAGING_V1/);
 assert.equal(Live.cleanLiveUi('portal-table.js',servedTable),servedTable);
 assert.doesNotMatch(sourceTable,/RD_CARE_PORTAL_FILTER_PAGING_V1/);
 assert.match(f.portalListUrl('accounts',{role:'guardian',status:'suspended',query:'ก'}),
  /role=guardian.*status=suspended.*q=/);
 assert.match(f.portalListUrl('links',{status:'active'}),/status=active/);
 assert.doesNotMatch(f.portalListUrl('links',{}),/status=/);
 const requested=[];
 const results=[
  {page:1,total:3,has_more:true,items:[{id:1},{id:2}]},
  {page:2,total:3,has_more:false,items:[{id:3}]}
 ];
 const all=await f.fetchPortalRows(async url=>{requested.push(url);return results[requested.length-1]},
  'accounts',{role:'student',status:'suspended',pageSize:'all'});
 assert.equal(all.complete,true);
 assert.deepEqual(all.items.map(x=>x.id),[1,2,3]);
 assert.deepEqual(requested.map(x=>new URLSearchParams(x.split('?')[1]).get('status')),
  ['suspended','suspended']);
 assert.match(requested[1],/page=2/);
});
test('all mode fails closed on incomplete, changing, repeated, or invalid server pages',async()=>{
 const f=table();
 const cases=[
  [{page:1,total:5,has_more:false,items:[{id:1}]}],
  [{page:1,total:4,has_more:true,items:[{id:1}]},
   {page:2,total:3,has_more:false,items:[{id:2},{id:3}]}],
  [{page:1,total:3,has_more:true,items:[{id:1},{id:2}]},
   {page:2,total:3,has_more:false,items:[{id:2}]}],
  [{page:1,total:1,has_more:true,items:[{id:1}]}],
  [{page:1,total:1,has_more:false,items:[{id:1},{id:2}]}],
  [{page:1,total:3,has_more:true,items:[]}]
 ];
 for(const pages of cases){
  let index=0;
  await assert.rejects(()=>f.fetchPortalRows(async()=>pages[index++], 'accounts',
   {role:'guardian',pageSize:'all'}),/portal_list_(?:incomplete|changed)_reload/);
 }
 // Cancelled queries do not return partially loaded lists from an older tab.
 let current=true;
 const cancelled=await f.fetchPortalRows(async()=>{
  current=false;return {page:1,total:1,has_more:false,items:[{id:1}]};
 },'accounts',{role:'guardian',pageSize:'all',isCurrent:()=>current});
 assert.equal(cancelled,null);
});
test('link identity is guardian+student composite so one guardian can have multiple children',async()=>{
 const f=table();
 const rows=[
  {guardian_account_id:7,student_id:10},
  {guardian_account_id:7,student_id:11}
 ];
 const complete=await f.fetchPortalRows(async()=>({
  page:1,total:2,items:rows,has_more:false
 }), 'links',{pageSize:'all',status:'active'});
 assert.equal(complete.items.length,2);
});
test('live Admin menu status dropdown controls server queries while retaining old reset/link UI',async()=>{
 const uiOriginal=fs.readFileSync(path.join(__dirname,'../legacy-original-web/portal-admin.js'),'utf8');
 const ui=Live.cleanLiveUi('portal-admin.js',uiOriginal);
 assert.match(ui,/RD_CARE_PORTAL_ACCOUNT_STATUS_UI_V1/);
 assert.match(ui,/RD_CARE_PORTAL_RELATIONSHIP_GUARD_V1/);
 assert.match(ui,/RD_RESET_SECRET_VISIBLE_V52/);
 assert.doesNotMatch(uiOriginal,/RD_CARE_PORTAL_ACCOUNT_STATUS_UI_V1/);
 assert.equal(Live.cleanLiveUi('portal-admin.js',ui),ui);
 const factory=new Function('planStudentAccounts','createPortalRosterImport',
  'fetchPortalRows','pageWindow','normalizePageSize','PORTAL_PAGE_SIZES',
  'document','sessionStorage','FormData','confirm',
  ui.replace(/^import .*?;\s*$/gm,'').replace(/^export /gm,'')+
  '\nreturn createPortalAdmin;');
 const events=new Map(),elements=new Map(),requests=[],views=[],writes=[];
 const document={
  querySelector(id){if(!elements.has(id))elements.set(id,{
   addEventListener(event,fn){events.set(id+':'+event,fn)},
   value:'',isConnected:true
  });return elements.get(id)},
  querySelectorAll(selector){
   if(selector==='[data-status-portal]'){
    return [{dataset:{statusPortal:'19',active:'1',expectedActive:'0'},
     isConnected:true,disabled:false,addEventListener(event,fn){
      events.set('status-button:'+event,fn);
     }}];
   }
   return [];
  }
 };
 const FormData=class{constructor(form){this.values=form.values||{}}get(k){return this.values[k]}};
 const create=factory(()=>({items:[],ready:[],skipped:[]}),
  ()=>({render(){}}),table().fetchPortalRows,table().pageWindow,
  table().normalizePageSize,table().PORTAL_PAGE_SIZES,
  document,{getItem(){return null}},FormData,()=>true);
 const app=create({api:async (url,init)=>{
  requests.push(url);
  if(url.includes('/status')&&init?.method==='POST'){
   writes.push(init.body);return {ok:true};
  }
  if(url==='/api/admin/portal/summary')return {
   student_accounts:1,guardian_accounts:1,links:0,students_without_guardian:0};
  if(url.startsWith('/api/admin/portal/accounts?')){
   return {page:1,total:1,has_more:false,items:[{
    id:19,username:'guardian19',display_name:'ผู้ปกครอง',role:'guardian',
    active:0,student_id:null
   }]};
  }
  throw Error('unexpected API '+url);
 },mount:html=>views.push(html),toast:()=>{},rooms:[],
  safeRun:fn=>fn(),view:'guardian'});
 await app.load();
 assert.match(views.at(-1),/id="portalStatusFilter"/);
 assert.match(views.at(-1),/บัญชีผู้ปกครอง/);
 assert.match(requests.at(-1),/role=guardian/);
 const filter=events.get('#portalStatusFilter:change');
 assert.equal(typeof filter,'function');
 await filter({target:{value:'suspended'}});
 assert.match(requests.at(-1),/status=suspended/);
 assert.match(views.at(-1),/option value="suspended" selected/);
 const search=events.get('#portalListSearch:submit');
 await search({preventDefault(){},currentTarget:{values:{q:'19',status:'active'}}});
 assert.match(requests.at(-1),/status=active/);
 assert.match(requests.at(-1),/q=19/);
 await events.get('#portalSearchClear:click')();
 assert.doesNotMatch(requests.at(-1),/status=|q=/);
 assert.match(ui,/data-expected-active="\$\{a.active\?1:0\}"/);
 const toggle=events.get('status-button:click');
 assert.equal(typeof toggle,'function');
 await toggle();
 assert.deepEqual(writes.at(-1),{active:1,expected_active:0});
 assert.ok(requests.some(url=>/admin\/portal\/accounts\/19\/status/.test(url)));
 assert.match(requests.at(-1),/role=guardian/);
 const rawApp=fs.readFileSync(path.join(__dirname,'../legacy-original-web/app.js'),'utf8');
 assert.match(Live.cleanLiveUi('app.js',rawApp),/portal-admin\.js\?rd_portal_status=20261112_v3/);
 assert.match(ui,/portal-table\.js\?rd_portal_filter=20261112_v1/);
});

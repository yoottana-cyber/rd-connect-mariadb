'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Audit=require('../src/rd-care-menu-api-live.cjs');
const bridge=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
const server=fs.readFileSync(path.resolve(__dirname,'../src/server.cjs'),'utf8');
const base='https://rd-audit.invalid/rd-audit/';
function browser(){
 const requests=[];
 const originalFetch=async(url,options={})=>{
  requests.push({url:String(url),method:options.method||'GET'});
  return new Response(JSON.stringify({ok:true,read_only:true,items:[]}),{status:200});
 };
 const window={fetch:originalFetch};
 const document={currentScript:{src:base+'original-ui/compat-preview.js'}};
 const location={href:base+'original-ui/',origin:'https://rd-audit.invalid'};
 vm.runInNewContext(bridge,{window,document,location,URL,Headers,Response,
  console:{warn(){},log(){},error(){}}},{filename:'rd-care-compat-integrity.js',timeout:1800});
 return {window,requests};
}
test('Admin integrity detail GET forwards only selected kind through original UI bridge',async()=>{
 for(const kind of ['truancy','ledger_orphans','ledger_mismatch','late','adjustment']){
  const {window,requests}=browser();
  const r=await window.fetch(base+'original-ui/api/admin/rd-care/integrity-details?kind='+
   encodeURIComponent(kind)+'&unrelated=not_forwarded');
  assert.equal(r.status,200);
  assert.equal(requests.length,1);
  assert.equal(requests[0].method,'GET');
  // Native fetch accepts root-relative same-origin URLs. Normalize them
  // before comparison, without weakening the exact API/kind assertion.
  assert.equal(new URL(requests[0].url,base).href,
   base+'api/admin/rd-care/integrity-details?kind='+kind);
  assert.equal((await r.json()).read_only,true);
 }
});
test('bridge does not forward integrity detail writes, near-match routes or foreign URLs',async()=>{
 const {window,requests}=browser();
 const refused=await window.fetch(base+'original-ui/api/admin/rd-care/integrity-details?kind=late',
  {method:'POST',body:'{}'});
 assert.equal(refused.status,501);
 assert.equal(requests.length,0);
 const wrong=await window.fetch(base+'original-ui/api/admin/rd-care/integrity-details/export?kind=late');
 assert.equal(wrong.status,501);
 assert.equal(requests.length,0);
 const foreign=await window.fetch('https://not-rd-care.invalid/api/admin/rd-care/integrity-details');
 assert.equal(foreign.status,200,'foreign requests pass through unchanged');
 assert.equal(requests.length,1);
 assert.equal(requests[0].url,'https://not-rd-care.invalid/api/admin/rd-care/integrity-details');
});
test('Admin details are a critical read-only API and simulation no longer reports HTTP 501',async()=>{
 assert.ok(Audit.CRITICAL.includes('/api/admin/rd-care/integrity-details'));
 assert.match(server,/uri\.pathname==='\/api\/admin\/rd-care\/integrity-details'&&req\.method==='GET'/);
 assert.match(server,/require\('\.\/rd-care-integrity-details-live\.cjs'\)\.details/);
 const result=await Audit.probe('/api/admin/rd-care/integrity-details',bridge,server);
 assert.equal(result.status,'FORWARDED_BACKEND_UNVERIFIED');
 assert.equal(result.backend,'literal_path_present_method_unverified');
 assert.doesNotMatch(bridge,/if\(method==='POST'&&route==='admin\/rd-care\/integrity-details'\)/);
});

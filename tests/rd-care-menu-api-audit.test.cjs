'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Audit=require('../src/rd-care-menu-api-live.cjs');
const D=require('../src/database.cjs');
const Server=require('../src/server.cjs');
const env={RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',RD_APP_SECRET:'a'.repeat(64),
 RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',RD_DB_NAME:'ratsadaa_rebuild_lab',
 RD_OPERATION_MODE:'live',RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1'};
test('scanner extracts literal menu APIs, method and dynamic fragments without executing them',()=>{
 const code=[
  "api('/api/attendance?kind=daily&date='+selected)",
  "call('/api/portal/children')",
  "api('/api/affairs/cases',{method:'POST',body:{}})",
  "api(\`/api/alerts/\${id}/review\`,{method:'POST',body:{}})",
  "api('/api/late/qr/auto-'+studentId+'/correct',{method:'POST',body:{}})",
  "api('/api/admin/import/preview',{\n method:'POST',body:{}})",
  "const example='/api/never-used';"
 ].join('\n');
 const got=Audit.callsIn(code,'fixture.js');
 assert.deepEqual(got.map(r=>[r.route,r.method]),[
  ['/api/attendance','GET'],['/api/portal/children','GET'],
  ['/api/affairs/cases','POST'],['/api/alerts/:param/review','POST'],
  ['/api/late/qr/auto-','POST'],['/api/admin/import/preview','POST']
 ]);
 assert.equal(got[3].dynamic,true);
 assert.equal(got[4].dynamic,true,'a concatenated path must not be called a missing literal route');
 assert.equal(got.some(x=>x.route.includes('never-used')),false);
});
test('real source audit is read-only and marks forwarded routes unverified rather than working',async()=>{
 const result=await Audit.audit();
 assert.equal(result.report,'RD_CARE_MENU_API_STATIC_AUDIT_V1');
 assert.equal(result.read_only,true);
 assert.equal(result.live_requests_sent,false);
 assert.equal(result.sql_writes,false);
 assert.equal(result.production_accepted,false);
 assert.ok(result.source_js_files>=40);
 assert.ok(result.request_sites>=50);
 assert.ok(result.total_routes>=50);
 assert.equal(result.routes.length,result.total_routes);
 assert.ok(result.routes.some(x=>x.status==='WRITE_NOT_EXECUTED'));
 assert.ok(result.routes.some(x=>x.status==='FORWARDED_BACKEND_UNVERIFIED'));
 console.info('RD_MENU_API_AUDIT_COUNTS='+JSON.stringify(result.summary));
 console.info('RD_MENU_API_POTENTIAL_501='+JSON.stringify(result.routes.filter(r=>r.status==='UNMAPPED_501').slice(0,35).map(r=>({route:r.route,files:r.files}))));
 console.info('RD_MENU_WRITE_ROUTES='+JSON.stringify(result.routes.filter(r=>r.status==='WRITE_NOT_EXECUTED').map(r=>({route:r.route,method:r.method,files:r.files,dynamic:r.dynamic}))));
 console.info('RD_WRITE_CONTRACT_SUMMARY='+JSON.stringify(result.write_contract_summary));
 console.info('RD_WRITE_CONTRACT_FINDINGS='+JSON.stringify(result.routes.filter(r=>r.write_contract&&r.write_contract.status!=='FORWARDED_METHOD_UNVERIFIED').map(r=>({route:r.route,status:r.write_contract.status,codes:r.write_contract.status_codes}))));
 assert.equal(result.simulated_only,true);
 assert.equal(result.live_requests_sent,false);
 assert.equal(result.sql_writes,false);
 assert.equal(Object.values(result.write_contract_summary).reduce((a,b)=>a+b,0),result.discovered_write_routes);
 assert.ok(result.discovered_write_routes>=40);
 assert.ok(result.routes.filter(r=>r.write_contract).every(r=>r.write_contract.role_observations.length===5));
 assert.ok(result.routes.filter(r=>r.write_contract).every(r=>r.write_contract.targets.every(x=>x.startsWith('api/'))));
 assert.ok(!JSON.stringify(result).includes('password_hash'));
 const counted=Object.values(result.summary).reduce((n,x)=>n+x,0);
 assert.equal(counted,result.total_routes);
 assert.equal(result.critical.length,Audit.CRITICAL.length);
 for(const c of result.critical){
  assert.notEqual(c.status,'NOT_FOUND',c.route);
  assert.notEqual(c.status,'UNMAPPED_501',c.route);
 }
 const retired=result.routes.find(x=>x.route==='/api/late'&&x.method==='GET');
 assert.equal(retired?.status,'OBSOLETE_OR_INACTIVE_UI');
 assert.equal(result.routes.some(x=>x.route==='/api/affairs/behavior/summary'),false,
  'the deployed affairs UI must be scanned after its live route rewrite');
 const period=result.routes.find(x=>x.route==='/api/my-timetable/report'&&x.method==='GET');
 assert.ok(period);
 assert.equal(period.status,'FORWARDED_BACKEND_UNVERIFIED');
 assert.ok(result.routes.every(x=>!Object.hasOwn(x,'username')&&!Object.hasOwn(x,'student_no')));
});
test('a deliberately unsupported GET is identified as 501, while the live report path is forwarded',async()=>{
 const fs=require('node:fs'),path=require('node:path');
 const bridge=fs.readFileSync(path.join(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 const server=fs.readFileSync(path.join(__dirname,'../src/server.cjs'),'utf8');
 const broken=await Audit.probe('/api/this-was-never-mapped',bridge,server);
 assert.equal(broken.status,'UNMAPPED_501');
 const mapped=await Audit.probe('/api/my-timetable/report',bridge,server);
 assert.equal(mapped.status,'FORWARDED_BACKEND_UNVERIFIED');
 assert.equal(mapped.backend,'literal_path_present_method_unverified');
});
test('Admin gate denies all other roles before starting source audit',async()=>{
 for(const role of ['teacher','affairs','student','guardian']){
  await assert.rejects(()=>Audit.adminAudit({id:5,role}),{status:403});
 }
});
async function request(role='admin',method='GET',cookie=true){
 const original=D.one,output={};
 D.one=async(_db,sql)=>{
  assert.match(sql,/FROM sessions/);
  return {id:2,username:'TEST',display_name:'TEST',role,
   csrf_hash:'a'.repeat(64)};
 };
 try{
  const req={url:env.RD_APP_MOUNT+'/api/admin/rd-care/menu-api-audit',method,
   headers:cookie?{cookie:'rd_session='+'a'.repeat(64)}:{}};
  const res={writeHead(status,headers){output.status=status;output.headers=headers},
   end(body){output.body=JSON.parse(String(body||'{}'))}};
  await Server.handle(req,res,{cfg:Server.config(env),p:{getConnection:async()=>({release(){}})}});
  return output;
 }finally{D.one=original}
}
test('native report API is Admin-only, no-store and refuses write methods',async()=>{
 const admin=await request();
 assert.equal(admin.status,200);
 assert.equal(admin.body.report,'RD_CARE_MENU_API_STATIC_AUDIT_V1');
 assert.equal(admin.headers['Cache-Control'],'no-store');
 assert.equal(admin.body.sql_writes,false);
 assert.equal((await request('teacher')).status,403);
 assert.equal((await request('guardian')).status,403);
 assert.equal((await request('student')).status,403);
 assert.equal((await request('admin','POST')).status,403);
 assert.equal((await request('admin','GET',false)).status,401);
});


test('all major school mutation families have a simulated five-role outcome, never a real write',async()=>{
 const result=await Audit.audit();
 const critical=[
  '/api/attendance','/api/my-timetable','/api/portal/late/qr',
  '/api/affairs/behavior/record/bulk','/api/affairs/behavior/adjust/bulk',
  '/api/affairs/behavior/adjust/preview','/api/affairs/cases',
  '/api/admin/advisors/commit','/api/admin/transfer-plans',
  '/api/admin/unified-import/commit','/api/admin/portal/import',
  '/api/affairs/remind','/api/push/subscribe'
 ];
 for(const route of critical){
  const item=result.routes.find(x=>x.route===route&&x.method==='POST');
  assert.ok(item,'missing audited write '+route);
  assert.equal(item.status,'WRITE_NOT_EXECUTED',route);
  assert.ok(item.write_contract,route);
  assert.notEqual(item.write_contract.status,'POTENTIAL_501',route);
  assert.equal(item.write_contract.role_observations.length,5,route);
  assert.ok(item.write_contract.status_codes.every(Number.isSafeInteger),route);
 }
 assert.equal(result.live_requests_sent,false);
 assert.equal(result.sql_writes,false);
 assert.equal(result.production_accepted,false);
});
test('simulated unsupported POST is identified as 501 without allowing network access',async()=>{
 const fs=require('node:fs'),path=require('node:path');
 const bridge=fs.readFileSync(path.join(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 const server=fs.readFileSync(path.join(__dirname,'../src/server.cjs'),'utf8');
 const finding=await Audit.probeWrite({route:'/api/not-a-real-school-write',method:'POST'},bridge,server);
 assert.equal(finding.status,'POTENTIAL_501');
 assert.equal(finding.targets.length,0);
 assert.equal(finding.role_observations.length,5);
 assert.ok(finding.role_observations.every(x=>x.forwarded===false));
});
test('retired score or criteria tools are not falsely flagged as active broken write actions',async()=>{
 const result=await Audit.audit();
 for(const route of [
  '/api/affairs/behavior/adjust',
  '/api/affairs/behavior/rules/import/preview',
  '/api/affairs/behavior/rules/import/commit'
 ]){
  const item=result.routes.find(x=>x.route===route&&x.method==='POST');
  assert.ok(item,route);
  assert.equal(item.status,'OBSOLETE_OR_INACTIVE_UI',route);
  assert.equal(item.write_contract,undefined);
 }
 assert.ok(result.write_contract_summary.RETIRED_UI>=3);
});


test('daily and period attendance are separately simulated with correct bodies and never write live data',async()=>{
 const result=await Audit.audit();
 const item=result.routes.find(x=>x.route==='/api/attendance'&&x.method==='POST');
 assert.ok(item);
 const variants=item.write_contract.scenarios;
 assert.deepEqual(variants.map(x=>x.kind),['daily','period']);
 assert.ok(variants.every(x=>x.status==='FORWARDED_METHOD_UNVERIFIED'));
 assert.ok(variants[0].targets.includes('api/legacy-preview/attendance/daily'));
 assert.ok(variants[1].targets.includes('api/legacy-preview/attendance/period'));
 const daily=Audit.syntheticWriteBody('/api/attendance','daily');
 const period=Audit.syntheticWriteBody('/api/attendance','period');
 assert.equal(daily.kind,'daily');assert.equal(period.kind,'period');
 assert.equal(daily.entries[0].status,'present');
 assert.equal(period.entries[0].status,'present');
 assert.equal(period.timetable_id,1);
 assert.equal(Object.hasOwn(daily,'timetable_id'),false);
 assert.equal(result.live_requests_sent,false);
});
test('the supported student QR late request is simulated only with gate token and student role',async()=>{
 assert.deepEqual(Audit.syntheticWriteBody('/api/portal/late/qr'),{token:'gate',reason:''});
 const result=await Audit.audit();
 const qr=result.routes.find(x=>x.route==='/api/portal/late/qr'&&x.method==='POST');
 assert.ok(qr);
 assert.equal(qr.write_contract.status,'FORWARDED_METHOD_UNVERIFIED');
 assert.ok(qr.write_contract.targets.includes('api/legacy-preview/late/qr'));
 const student=qr.write_contract.role_observations.find(x=>x.role==='student');
 const guardian=qr.write_contract.role_observations.find(x=>x.role==='guardian');
 assert.equal(student.forwarded,true);
 assert.equal(guardian.forwarded,false);
});

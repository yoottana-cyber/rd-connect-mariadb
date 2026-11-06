'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),
 fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Cases=require('../src/legacy-affairs-cases-live.cjs');
const {preview}=require('../src/legacy-preview.cjs');
const {config}=require('../src/server.cjs');
const D=require('../src/database.cjs');
const admin={id:1,role:'admin'},affairs={id:8,role:'affairs'},teacher={id:7,role:'teacher'};
const base={student_id:19460,measure:'reprimand',school_date:'2026-11-04',
 details:'ตรวจสอบเหตุการณ์ร่วมกับนักเรียนและครูที่ปรึกษา',conditions:'ติดตามผลในสัปดาห์หน้า',
 guardian_informed_date:'2026-11-04',guardian_ack_date:'2026-11-04',
 request_id:'00000000-0000-4000-8000-000000000123'};
function rig({tables=true,existingRequest=null,existingCase=null}={}){
 const calls=[],state={cases:[],reviews:[],commits:0,rollbacks:0};
 const db={
  async beginTransaction(){calls.push(['BEGIN'])},
  async commit(){state.commits++;calls.push(['COMMIT'])},
  async rollback(){state.rollbacks++;calls.push(['ROLLBACK'])},
  release(){calls.push(['RELEASE'])},
  async execute(sql,args=[]){
   calls.push([sql,args]);
   if(sql.includes('information_schema.tables'))
    return [tables? [{table_name:'affairs_cases'},{table_name:'affairs_case_reviews'}]:[]];
   if(sql.startsWith('SELECT id FROM students WHERE id='))
    return [[{id:Number(args[0])}]];
   if(sql.includes('FROM affairs_cases')&&sql.includes('recorded_by=? AND request_id=?'))
    return [existingRequest?[existingRequest]:[]];
   if(sql.includes('FROM affairs_cases WHERE id=? FOR UPDATE'))
    return [existingCase?[existingCase]:[]];
   if(sql.includes('FROM affairs_cases c JOIN accounts'))
    return [[{id:31,student_id:19460,measure:'reprimand',state:'resolved',
      details:'เหตุการณ์ที่บันทึกแล้ว',school_date:'2026-11-04',
      recorder_name:'ฝ่ายกิจการ'}]];
   if(sql.includes('FROM affairs_case_reviews r JOIN accounts'))
    return [[{id:1,case_id:31,previous_state:'active',new_state:'resolved',
     resolution:'ติดตามและปิดเคส',reviewer_name:'ครูฝ่ายกิจการ',
     created_at:'2026-11-05 07:00:00'}]];
   if(sql.startsWith('INSERT INTO affairs_cases')){
    state.cases.push(args);return [{insertId:31}];
   }
   if(sql.startsWith('INSERT INTO affairs_case_reviews')){
    state.reviews.push(args);return [{insertId:43}];
   }
   if(sql.startsWith('UPDATE affairs_cases'))return [{affectedRows:1}];
   if(sql.startsWith('INSERT INTO audit_logs'))return [{insertId:11}];
   throw Error('Unexpected SQL '+sql);
  }
 };
 return {pool:{getConnection:async()=>db},db,calls,state};
}
test('only admin and student affairs can read and write sensitive case data',async()=>{
 const p=rig();
 for(const account of [teacher,{id:17,role:'student'},{id:18,role:'guardian'}]){
  await assert.rejects(()=>Cases.list(p.db,account,19460),{code:'forbidden'});
  await assert.rejects(()=>Cases.create(p.pool,account,base),{code:'forbidden'});
  await assert.rejects(()=>Cases.review(p.pool,account,31,{state:'resolved',resolution:'เสร็จสิ้น'}),{code:'forbidden'});
 }
 assert.equal(p.calls.length,0);
});
test('case creation is separate from student scores and keeps an audit trail',async()=>{
 const p=rig(),result=await Cases.create(p.pool,affairs,base);
 assert.equal(result.created,true);assert.equal(result.id,31);
 assert.equal(p.state.cases.length,1);
 assert.equal(p.state.commits,1);
 const args=p.state.cases[0];
 assert.deepEqual(args.slice(0,4),['19460','reprimand','2026-11-04',base.details]);
 assert.match(args.at(-1),/^[0-9a-f]{64}$/);
 assert.ok(p.calls.some(([sql])=>sql.startsWith('INSERT INTO audit_logs')));
 assert.ok(p.calls.every(([sql])=>!/(INSERT|UPDATE|DELETE)\s+(score_entries|students|behavior_incidents|guardian_student_links|notification_outbox)/i.test(sql)));
});
test('a duplicate form submission with the same request ID is idempotent',async()=>{
 const hash=Cases.createInput(base).request_hash;
 const p=rig({existingRequest:{id:31,request_hash:hash}});
 const result=await Cases.create(p.pool,admin,base);
 assert.equal(result.duplicate,true);assert.equal(result.id,31);
 assert.equal(p.state.cases.length,0);assert.equal(p.state.commits,1);
 const collision=rig({existingRequest:{id:31,request_hash:'a'.repeat(64)}});
 await assert.rejects(()=>Cases.create(collision.pool,admin,base),{code:'case_request_id_conflict'});
 assert.equal(collision.state.rollbacks,1);
 assert.equal(collision.state.cases.length,0);
});
test('case report contains reviewer timeline and date-only values usable by original UI',async()=>{
 const p=rig();const result=await Cases.list(p.db,admin,19460);
 assert.equal(result.items.length,1);
 assert.equal(result.items[0].school_date,'2026-11-04');
 assert.equal(result.items[0].reviews[0].new_state,'resolved');
 assert.equal(result.items[0].reviews[0].reviewer_name,'ครูฝ่ายกิจการ');
 assert.match(p.calls.find(([sql])=>sql.includes('FROM affairs_case_reviews r'))[0],/ORDER BY r.id/);
});
test('review changes status transactionally and appends an immutable review record',async()=>{
 const p=rig({existingCase:{id:31,state:'active',resolution:null,
  guardian_informed_date:'2026-11-04',guardian_ack_date:null}});
 const result=await Cases.review(p.pool,affairs,31,{state:'resolved',
  resolution:'ติดตามและเสร็จสิ้น',guardian_informed_date:'2026-11-04',
  guardian_ack_date:'2026-11-05'});
 assert.equal(result.updated,true);assert.equal(p.state.reviews.length,1);
 assert.equal(p.state.reviews[0][1],'active');assert.equal(p.state.reviews[0][2],'resolved');
 assert.equal(p.state.commits,1);
 assert.ok(p.calls.some(([sql])=>sql.startsWith('UPDATE affairs_cases')));
 assert.ok(p.calls.some(([sql])=>sql.startsWith('INSERT INTO audit_logs')));
 const same=rig({existingCase:{id:31,state:'resolved',resolution:'ติดตามและเสร็จสิ้น',
  guardian_informed_date:'2026-11-04',guardian_ack_date:'2026-11-05'}});
 const repeated=await Cases.review(same.pool,admin,31,{state:'resolved',
  resolution:'ติดตามและเสร็จสิ้น',guardian_informed_date:'2026-11-04',
  guardian_ack_date:'2026-11-05'});
 assert.equal(repeated.unchanged,true);
 assert.equal(same.state.reviews.length,0);
});
test('case cancellation requires a reason and cannot be silently reopened',async()=>{
 const p=rig({existingCase:{id:31,state:'active',resolution:null,
  guardian_informed_date:null,guardian_ack_date:null}});
 await assert.rejects(()=>Cases.review(p.pool,admin,31,{state:'cancelled',resolution:''}),
  {code:'case_cancellation_reason_required'});
 assert.equal(p.state.reviews.length,0);
 const cancelled=rig({existingCase:{id:31,state:'cancelled',resolution:'ยกเลิกมาตรการ',
  guardian_informed_date:null,guardian_ack_date:null}});
 await assert.rejects(()=>Cases.review(cancelled.pool,affairs,31,{state:'active',resolution:'ขอเปิดใหม่'}),
  {code:'cancelled_case_closed'});
});
test('guardian acknowledgement dates are manual, validated, and never inferred from notification state',()=>{
 assert.throws(()=>Cases.createInput({...base,guardian_informed_date:null,guardian_ack_date:'2026-11-04'}),
  {code:'invalid_guardian_ack_date'});
 assert.throws(()=>Cases.createInput({...base,guardian_informed_date:'2026-11-05',guardian_ack_date:'2026-11-04'}),
  {code:'invalid_guardian_ack_date'});
 assert.throws(()=>Cases.createInput({...base,measure:'automatic_suspension'}),
  {code:'invalid_case_measure'});
 assert.throws(()=>Cases.createInput({...base,details:''}),{code:'invalid_case_text'});
 assert.throws(()=>Cases.createInput({...base,school_date:'2030-01-01'}),{code:'future_case_date'});
 assert.throws(()=>Cases.createInput({...base,request_id:'duplicate'}),{code:'invalid_case_request_id'});
});
test('missing one-time table migration reports an explicit error and does not write',async()=>{
 const p=rig({tables:false});
 await assert.rejects(()=>Cases.list(p.db,affairs,19460),{code:'affairs_case_schema_not_installed'});
 await assert.rejects(()=>Cases.create(p.pool,admin,base),{code:'affairs_case_schema_not_installed'});
 assert.equal(p.state.cases.length,0);
 assert.equal(p.state.rollbacks,1);
});
function served(name){
 const out={};
 preview({method:'GET'},{writeHead(code){out.status=code},end(buf){out.body=String(buf)}},
  {pathname:'/original-ui/'+name},
  config({RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',RD_DB_NAME:'ratsadaa_rebuild_lab',
   RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',RD_APP_SECRET:'x'.repeat(64),
   RD_OPERATION_MODE:'live',RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1'}),
  ()=>({'Content-Security-Policy':"script-src 'self'"}),()=>{throw Error('no fallthrough')});
 assert.equal(out.status,200);return out.body;
}
test('original UI shows case forms, review history and no broken adjustment form',()=>{
 const js=served('student-affairs.js'),app=served('app.js');
 assert.match(js,/RD_AFFAIRS_CASES_V23/);
 assert.match(js,/id="affairsNewCase"/);
 assert.match(js,/data-affairs-review/);
 assert.match(js,/request_id:requestId/);
 assert.match(js,/ประวัติการติดตาม \$\{c.reviews.length\} ครั้ง/);
 assert.doesNotMatch(js,/id="affairsAdjustment"/);
 assert.match(js,/id="affairsMonitorRoom"/);
 assert.match(js,/await showMonitorDetail\(\)/);
 assert.match(app,/student-affairs\.js\?rd_affairs_trends=20261105_v26/);
 assert.doesNotThrow(()=>new Function(js.replace(/^import .*;$/gm,'').replace(/^export /gm,'')));
 const old=fs.readFileSync(path.join(__dirname,'../legacy-original-web/student-affairs.js'),'utf8');
 assert.match(old,/id="affairsAdjustment"/,'original reference stays unchanged');
});
test('case bridge forwards only authenticated same-origin requests and CSRF',async()=>{
 const code=fs.readFileSync(path.join(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 const prefix='/web/rd-connect-rebuild-lab/',calls=[];
 const native=async(url,options={})=>{
  calls.push({url,options});
  if(url===prefix+'api/me')
   return new Response(JSON.stringify({account:{id:8,role:'affairs',display_name:'กิจการ'},csrf:'c'.repeat(64)}));
  return new Response(JSON.stringify({ok:true,items:[]}));
 };
 const window={fetch:native};
 vm.runInNewContext(code,{window,
  document:{currentScript:{src:'https://ratsada.ac.th'+prefix+'compat-preview.js'}},
  location:{href:'https://ratsada.ac.th'+prefix,origin:'https://ratsada.ac.th'},
  URL,Headers,Response,console});
 await window.fetch(prefix+'api/affairs/students?query=19460');
 assert.equal(calls.at(-1).url,prefix+'api/legacy-preview/student-search?query=19460');
 await window.fetch(prefix+'api/affairs/cases?student_id=19460');
 assert.equal(calls.at(-1).url,prefix+'api/legacy-preview/affairs/cases?student_id=19460');
 const payload={...base};
 await window.fetch(prefix+'api/affairs/cases',{method:'POST',
  body:JSON.stringify(payload)});
 assert.equal(calls.at(-1).url,prefix+'api/legacy-preview/affairs/cases');
 assert.equal(calls.at(-1).options.headers.get('X-RD-CSRF'),'c'.repeat(64));
 assert.equal(calls.at(-1).options.credentials,'same-origin');
 await window.fetch(prefix+'api/affairs/cases/31/review',{method:'POST',
  body:JSON.stringify({state:'resolved',resolution:'ติดตาม'})});
 assert.equal(calls.at(-1).url,prefix+'api/legacy-preview/affairs/cases/31/review');
 assert.equal(calls.at(-1).options.headers.has('authorization'),false);
});

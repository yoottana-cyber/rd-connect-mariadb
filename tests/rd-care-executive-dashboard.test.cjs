'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const C=require('../src/core.cjs');
const Exec=require('../src/rd-care-executive-dashboard.cjs');
const {preview}=require('../src/legacy-preview.cjs');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const admin={id:1,role:'admin'};
const principal={id:3,role:'teacher',position_code:'1'};
const deputy={id:4,role:'teacher',position_code:'2'};
const ordinary={id:5,role:'teacher',position_code:'3'};
const guardian={id:6,role:'guardian'};
function rig({granted=false,personnel=true,failedTransaction=false}={}){
 const calls=[],state={began:0,committed:0,rolledBack:0};
 const db={
  async execute(sql,args=[]){
   calls.push({sql,args});
   if(sql.includes('FROM personnel_profiles WHERE account_id=? LIMIT 1')){
    if(!personnel)throw Object.assign(Error('missing'),{code:'ER_NO_SUCH_TABLE'});
    const positions={
     3:{source_role:'5',position_code:'1'},
     4:{source_role:'5',position_code:'2'},
     5:{source_role:'3',position_code:'3'}
    };
    return [positions[Number(args[0])]?[positions[Number(args[0])]]:[]];
   }
   if(sql.includes('FROM app_settings WHERE setting_key=?'))
    return [[...(granted?[{setting_value:'1'}]:[])]];
   if(sql.includes('FROM personnel_profiles p')&&false)return [[]];
   if(sql.includes('LEFT JOIN personnel_profiles p')){
    if(!personnel)throw Object.assign(Error('missing'),{code:'ER_NO_SUCH_TABLE'});
    return [[
     {id:3,display_name:'ผู้อำนวยการ ก',username:'principal',role:'teacher',
      position_code:'1',source_role:'5',executive_access:0},
     {id:4,display_name:'รองผู้อำนวยการ ข',username:'deputy',role:'teacher',
      position_code:'2',source_role:'5',executive_access:1},
     {id:5,display_name:'ครู ค',username:'teacher',role:'teacher',
      position_code:'3',source_role:'3',executive_access:0}
    ]];
   }
   if(sql.includes("FROM accounts a LEFT JOIN app_settings s"))
    return [[{id:3,display_name:'ผู้อำนวยการ ก',username:'principal',
      role:'teacher',executive_access:0}]];
   if(sql.includes('FROM accounts WHERE id=?'))
    return [[{id:args[0],role:'teacher',active:1}]];
   if(sql.includes('FROM classrooms c LEFT JOIN student_enrollments e'))
    return [[
      {id:31,label:'ม.3/1',grade:3,enrolled:30,checked:25,present:20,late:2,absent:2,leave_count:1},
      {id:32,label:'ม.3/2',grade:3,enrolled:30,checked:30,present:28,late:1,absent:1,leave_count:0}
    ]];
   if(sql.includes('FROM daily_attendance d'))
    return [[{school_date:C.bkkNow().day,present:48,late:3,absent:3,leave_count:1}]];
   if(sql.includes('INSERT INTO audit_logs')&&failedTransaction)throw Error('audit_down');
   return [{affectedRows:1}];
  },
  async beginTransaction(){state.began++},
  async commit(){state.committed++},
  async rollback(){state.rolledBack++}
 };
 return {db,calls,state};
}
function served(name,mode='live'){
 const out={status:0,headers:{},body:''};
 const res={writeHead(code,headers){out.status=code;out.headers=headers},
  end(value){out.body=value?String(value):''}};
 const url='/web/rd-care/original-ui/'+name;
 const uri=new URL('/original-ui/'+name,'https://school.invalid');
 const cfg={mount:'/web/rd-care',env:{RD_OPERATION_MODE:mode,
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1'}};
 preview({method:'GET',url},res,uri,cfg,
  ()=>({'Content-Security-Policy':"default-src 'self'"}),
  (_r,code,data)=>{out.status=code;out.body=JSON.stringify(data)});
 return out;
}
test('Admin-set work level and principal/deputy duty determine report access',async()=>{
 const no=rig({personnel:false}),yes=rig();
 assert.equal((await Exec.access(no.db,principal)).allowed,false);
 assert.equal((await Exec.access(yes.db,principal)).allowed,true);
 assert.equal((await Exec.access(yes.db,deputy)).allowed,true);
 assert.equal((await Exec.access(yes.db,ordinary)).allowed,false);
 await assert.rejects(()=>Exec.overview(no.db,principal),{code:'executive_view_forbidden'});
 assert.equal((await Exec.access(yes.db,admin)).allowed,true);
 assert.equal((await Exec.access(yes.db,guardian)).allowed,false);
 assert.ok(!yes.calls.some(x=>x.sql.includes('FROM app_settings')));
});
test('principal/deputy are surfaced from existing personnel_profiles, without new account roles',async()=>{
 const r=rig();
 const v=await Exec.viewers(r.db,admin);
 assert.deepEqual(v.items.map(x=>x.position_label),[
  'ผู้อำนวยการ','รองผู้อำนวยการ',''
 ]);
 assert.deepEqual(v.items.map(x=>x.suggested),[true,true,false]);
 assert.deepEqual(v.items.map(x=>x.allowed),[false,true,false]);
 assert.equal(v.selection_requires_admin_grant,true);
 assert.match(r.calls[0].sql,/LEFT JOIN personnel_profiles p ON p\.account_id=a\.id/);
 assert.match(r.calls[0].sql,/source_role='5'/);
 assert.ok(!v.items.some(x=>'national_id' in x||'password_hash' in x));
 const fallback=await Exec.viewers(rig({personnel:false}).db,admin);
 assert.equal(fallback.items.length,1);
 assert.equal(fallback.items[0].position_label,'');
 await assert.rejects(()=>Exec.viewers(r.db,principal),{code:'forbidden'});
});
test('Admin grant/revoke is logged and fails atomically; teacher cannot issue grants',async()=>{
 const r=rig();
 await assert.rejects(()=>Exec.grant(r.db,principal,{account_id:4,enabled:true}),{code:'forbidden'});
 await assert.rejects(()=>Exec.grant(r.db,admin,{account_id:4,enabled:'yes'}),{code:'invalid_executive_grant'});
 assert.equal(r.calls.length,0);
 await Exec.grant(r.db,admin,{account_id:4,enabled:true});
 await Exec.grant(r.db,admin,{account_id:4,enabled:false});
 assert.equal(r.state.began,2);
 assert.equal(r.state.committed,2);
 assert.equal(r.calls.filter(x=>x.sql.includes('INSERT INTO audit_logs')).length,2);
 assert.ok(r.calls.some(x=>x.sql.includes('DELETE FROM app_settings')));
 const failed=rig({failedTransaction:true});
 await assert.rejects(()=>Exec.grant(failed.db,admin,{account_id:4,enabled:true}),/audit_down/);
 assert.equal(failed.state.rolledBack,1);
 assert.equal(failed.state.committed,0);
});
test('schoolwide metrics distinguish unchecked from absent using historical room enrollment',async()=>{
 const r=rig({granted:true});
 const day=C.bkkNow().day;
 const result=await Exec.overview(r.db,principal,{date:day,grade:'3'});
 assert.equal(result.read_only,true);
 assert.equal(result.summary.enrolled,60);
 assert.equal(result.summary.checked,55);
 assert.equal(result.summary.unchecked,5);
 assert.equal(result.summary.absent,3);
 assert.equal(result.summary.coverage_percent,91.67);
 assert.equal(result.room_incomplete_total,1);
 assert.equal(result.incomplete_rooms[0].label,'ม.3/1');
 assert.equal(result.incomplete_rooms[0].unchecked,5);
 assert.equal(result.trend.length,7);
 assert.equal(result.trend.at(-1).recorded,55);
 assert.equal(result.trend_basis,'recorded_daily_attendance_only_not_enrollment_rate');
 const select=r.calls.find(x=>x.sql.includes('FROM classrooms c LEFT JOIN student_enrollments e'));
 assert.ok(select);
 assert.match(select.sql,/ORDER BY x\.start_date DESC,x\.id DESC LIMIT 1/);
 assert.match(select.sql,/LEFT JOIN daily_attendance d ON d.student_id=e.student_id/);
 assert.ok(!r.calls.some(x=>/\b(UPDATE|INSERT|DELETE)\b/i.test(x.sql)));
 assert.equal('student_no' in result,false);
 assert.equal('full_name' in result,false);
});
test('rejects future dates and manipulated grade before any report SQL',()=>{
 assert.throws(()=>Exec.queryDate({date:'2099-01-01'}),{code:'executive_date_out_of_range'});
 assert.throws(()=>Exec.queryDate({grade:'7'}),{code:'invalid_executive_grade'});
 assert.throws(()=>Exec.queryDate({grade:'not-a-grade'}),{code:'invalid_executive_grade'});
 assert.throws(()=>Exec.queryDate({date:'2026-13-01'}),{code:'invalid_date'});
 assert.throws(()=>Exec.normalizeRoom({id:1,label:'test',grade:1,enrolled:20,checked:15,present:2,late:1,absent:2,leave_count:0}),{code:'invalid_executive_aggregate'});
});
test('LIVE mounts executive dashboard and sidebar; LAB cannot access feature JS or CSS',()=>{
 const app=served('app.js');
 assert.equal(app.status,200);
 assert.match(app.body,/RD_CARE_EXECUTIVE_NAV_V1/);
 assert.match(app.body,/createExecutiveDashboard/);
 assert.match(app.body,/state\.executiveAllowed/);
 assert.match(app.body,/Promise\.allSettled/);
 assert.match(app.body,/\/api\/personnel\/profile\/me/);
 assert.match(app.body,/state\.user\.work_level=String\(p\.role\)/);
 assert.match(app.body,/if\(state\.user\?\.work_level==='5'\)/);
 assert.match(app.body,/return 'ผู้อำนวยการ'/);
 assert.match(app.body,/return 'รองผู้อำนวยการ'/);
 assert.match(app.body,/return 'ผู้บริหาร'/);
 assert.match(app.body,/if\(!state\.executiveAllowed\)/);
 assert.match(app.body,/if\(!confirmAttendanceExit\(\)\)return/);
 const e=served('executive-dashboard.js');
 assert.equal(e.status,200);
 assert.equal(e.body,read('src/rd-care-executive-dashboard-ui.js'));
 const css=served('executive-dashboard.css');
 assert.equal(css.status,200);
 assert.equal(css.body,read('src/rd-care-executive-dashboard.css'));
 assert.equal(served('executive-dashboard.js','lab').status,404);
 assert.equal(served('executive-dashboard.css','lab').status,404);
 const html=served('index.html');
 assert.equal(html.status,200);
 assert.match(html.body,/executive-dashboard\.css\?rd_exec=20261117_v1/);
 assert.ok(html.body.indexOf('reference-layout.css?')<html.body.indexOf('executive-dashboard.css?'));
 const portal=(()=>{
  const src=read('src/legacy-preview.cjs');return src;
 })();
 assert.match(portal,/live&&!portalRoute&&!staffSafe/);
});
test('executive module only reads report data; HTML escapes names and has no scoring or attendance edits',()=>{
 const ui=read('src/rd-care-executive-dashboard-ui.js');
 const module=read('src/rd-care-executive-navigation.cjs');
 const compat=read('src/legacy-compat-preview.js');
 const server=read('src/server.cjs');
 assert.match(ui,/createExecutiveDashboard/);
 assert.match(ui,/position_label/);
 assert.match(read('src/rd-care-executive-dashboard.cjs'),/ผู้อำนวยการ/);
 assert.match(ui,/esc\(a\.display_name\)/);
 assert.match(ui,/read_only!==true/);
 assert.match(ui,/executive\/overview/);
 assert.doesNotMatch(ui,/\/api\/attendance\/daily|\/api\/behavior\/incident|student_no/);
 assert.match(module,/state\.executiveAllowed=false/);
 assert.match(compat,/executive\/access','executive\/overview','executive\/viewers/);
 assert.match(server,/Exec\.grant\(db,u,await reqBody\(req\)\)/);
 assert.match(server,/if\(req\.method==='POST'\)csrf\(req,u\)/);
 for(const file of ['src/rd-care-executive-dashboard-ui.js']){
  const code=read(file);
  const parse=cp.spawnSync(process.execPath,['--input-type=module','--check'],
   {input:code,encoding:'utf8'});
  assert.equal(parse.status,0,parse.stderr);
 }
 const style=read('src/rd-care-executive-dashboard.css');
 assert.match(style,/@media\(max-width:600px\)/);
 assert.match(style,/@media print/);
 assert.match(style,/data-theme="dark"/);
});

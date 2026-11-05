'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),
 fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {preview}=require('../src/legacy-preview.cjs');
const F=require('../src/legacy-read-features.cjs'),D=require('../src/database.cjs');
const original=path.join(__dirname,'../legacy-original-web/student-affairs.js');
function served(name){
 const out={};
 preview({method:'GET'},{
  writeHead(status){out.status=status},
  end(body){out.text=String(body)}
 },{pathname:'/original-ui/'+name},
  {mount:'/web/rd-connect-rebuild-lab',env:{
   RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:'live'
  }},
  ()=>({'Content-Security-Policy':"script-src 'self'"}),
  ()=>{throw Error('legacy page not served')});
 assert.equal(out.status,200);
 return out.text;
}
test('student affairs monitoring keeps original UI while providing room filter and correct endpoints',()=>{
 const old=fs.readFileSync(original,'utf8');
 const js=served('student-affairs.js');
 assert.match(old,/api\('\/api\/affairs\/behavior\/summary\?date=/);
 assert.match(old,/api\('\/api\/affairs\/cases\?student_id=/);
 assert.match(js,/id="affairsMonitorRoom"/);
 assert.match(js,/state\.monitorRoomId=Number\(el\.value\)/);
 assert.match(js,/state\.monitorRoomId=0/);
 assert.match(js,/roomOptions=\[\.\.\.new Map\(byGrade\.map/);
 assert.match(js,/byRoom=state\.monitorRoomId\?byGrade\.filter/);
 assert.match(js,/sum=key=>visible\.reduce/);
 assert.match(js,/api\('\/api\/affairs\/behavior\/monitor\/summary'\)/);
 const detail=js.slice(js.indexOf('async function loadMonitorStudentDetail'),
  js.indexOf('async function monitor(refresh=true)'));
 assert.match(detail,/api\('\/api\/behavior\?student_id=/);
 assert.doesNotMatch(detail,/affairs\/cases|Promise\.all/);
 assert.match(js,/scoreHistoryTables\(\{items:state\.monitorScore\.items\|\|\[],mode:'all',esc,readOnly:true\}\)/);
 assert.match(js,/กำลังโหลดประวัติคะแนนจากระบบ/);
 assert.match(js,/id="affairsMonitorRetry"/);
 assert.doesNotMatch(js,/<h4>มาตรการภาคทัณฑ์และทัณฑ์บน<\/h4>/);
 assert.match(js,/<th>รายการ<\/th>/);
 assert.match(js,/Number\(row\.events\)\|\|0/);
 assert.match(js,/colspan="8"/);
 // No source file was edited; this only alters what the live browser receives.
 assert.match(fs.readFileSync(original,'utf8'),/api\('\/api\/affairs\/cases\?student_id=/);
 assert.doesNotThrow(()=>new Function(js.replace(/^import .*;$/gm,'').replace(/^export /gm,'')));
});
test('read-only history shows zero-point warnings, negative deductions and positive merits without changing totals',async()=>{
 const oldRows=D.rows,oldOne=D.one,sqlCalls=[];
 D.one=async (_db,sql,args)=>{
  sqlCalls.push({sql,args});
  return {id:18};
 };
 D.rows=async (_db,sql,args=[])=>{
  sqlCalls.push({sql,args});
  if(sql.includes('TABLE_NAME IN'))return []; // optional merit extension not installed
  if(sql.includes('GROUP BY score_type'))return [
   {score_type:'conduct',points:7},
   {score_type:'adjustment',points:2},
   {score_type:'merit',points:9}
  ];
  if(sql.includes('UNION ALL'))return [
   {id:'55',score_type:'conduct',points:7,warning_number:3,warning_only:0,
    affairs_category:'minor',action_name:'ทำผิดระเบียบ',created_at:'2026-11-05'},
   {id:'warning-54',score_type:'conduct',points:0,warning_number:2,warning_only:1,
    affairs_category:'minor',action_name:'ตักเตือน',created_at:'2026-11-04'},
   {id:'53',score_type:'merit',points:9,warning_number:0,warning_only:0,
    action_name:'ความดี',created_at:'2026-11-03'}
  ];
  throw Error('Unexpected read-only SQL '+sql);
 };
 try{
  const result=await F.scoreHistory({}, {id:5,role:'affairs'},18,0);
  assert.equal(result.read_only,true);
  assert.deepEqual(result.items.map(row=>row.points),[-7,0,9]);
  assert.deepEqual(result.items.map(row=>row.score_type),['conduct','conduct','good']);
  assert.equal(result.items[1].warning_no,2);
  assert.equal(result.items[0].warning_no,3);
  assert.ok(result.items.every(row=>row.can_delete===0));
  assert.equal(result.behavior_deducted,7);
  assert.equal(result.behavior_adjusted,2);
  assert.equal(result.behavior_remaining,5);
  assert.equal(result.good_total,9);
  assert.ok(sqlCalls.find(x=>x.sql.includes('UNION ALL')).sql.includes('b.points_applied=0 AND b.is_void=0'));
  await assert.rejects(()=>F.scoreHistory({}, {id:8,role:'guardian'},18,0),{code:'forbidden'});
 }finally{D.rows=oldRows;D.one=oldOne}
});
test('legacy browser forwards score monitor and detail through same-origin cookie without bearer token',async()=>{
 const src=fs.readFileSync(path.join(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 const prefix='/web/rd-connect-rebuild-lab/',calls=[];
 const fetch=async(url,opts={})=>{
  calls.push({url:String(url),opts});
  return new Response(JSON.stringify({items:[],read_only:true}),{headers:{'Content-Type':'application/json'}});
 };
 const window={fetch};
 vm.runInNewContext(src,{window,document:{currentScript:{src:'https://ratsada.ac.th'+prefix+'compat-preview.js'}},
  location:{href:'https://ratsada.ac.th'+prefix,origin:'https://ratsada.ac.th'},
  URL,Headers,Response,console});
 const from=prefix+'api/';
 for(const [route,target] of [
  ['affairs/behavior/monitor/summary','legacy-preview/score-monitor'],
  ['behavior?student_id=18&offset=40','legacy-preview/score-history?student_id=18&offset=40'],
  ['affairs/behavior/monitor/history?student_id=18&offset=40','legacy-preview/score-history?student_id=18&offset=40']
 ]){
  const res=await window.fetch(from+route,{headers:{Authorization:'Bearer should-not-forward'}});
  assert.equal(res.status,200);
  const call=calls.at(-1);
  assert.equal(call.url,from+target);
  assert.equal(call.opts.credentials,'same-origin');
  assert.equal(new Headers(call.opts.headers).has('authorization'),false);
 }
 assert.equal(calls.length,3);
});
test('score monitor is read-only and served code cannot silently delete historical scores',()=>{
 const ui=served('student-affairs.js');
 const detail=ui.slice(ui.indexOf('const monitorDetailModal='),ui.indexOf('async function redrawScorePage()'));
 assert.doesNotMatch(detail,/data-score-delete/);
 assert.match(detail,/readOnly:true/);
 const server=fs.readFileSync(path.join(__dirname,'../src/server.cjs'),'utf8');
 assert.match(server,/LegacyRead\.monitoringSummary\(db,u\)/);
 assert.match(server,/LegacyRead\.scoreHistory\(db,u/);
 assert.doesNotMatch(server,/\/api\/legacy-preview\/score-monitor.*POST/);
});

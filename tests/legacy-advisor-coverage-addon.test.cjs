'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),
 fs=require('node:fs'),path=require('node:path');
const {preview}=require('../src/legacy-preview.cjs');
const addon=fs.readFileSync(path.resolve(__dirname,
 '../src/legacy-advisor-coverage-addon.js'),'utf8');
function request(name,mode='live'){
 const result={status:null,body:'',headers:{}};
 const did=preview({method:'GET'},{
  writeHead(code,headers){result.status=code;result.headers=headers},
  end(data){result.body=String(data||'')}
 },{pathname:'/original-ui/'+name},{
  mount:'/web/rd-connect-rebuild-lab',
  env:{RD_OPERATION_MODE:mode,RD_LEGACY_UI_PREVIEW:'1',
   RD_LEGACY_AUTH_PREVIEW:'1'}
 },()=>({'Content-Security-Policy':"script-src 'self'"}),
 (_res,status,payload)=>{result.status=status;result.body=JSON.stringify(payload);return true});
 assert.equal(did,true);
 return result;
}
function core(){
 const a=addon.indexOf(' function rowsCsv(text){');
 const b=addon.indexOf(' function checkRows(raw,roster,overwrite){',a);
 const c=addon.indexOf(' function element(tag,textValue,className){',b);
 assert.ok(a>=0&&b>a&&c>b);
 return new Function(addon.slice(a,c)+';return {rowsCsv,checkRows};')();
}
const data={
 rooms:[
  {id:1,label:'ม.1/1',advisor_user_id:null,advisor2_user_id:null},
  {id:2,label:'ม.1/2',advisor_user_id:7,advisor2_user_id:8,
   advisor_name:'ครู ก',advisor2_name:'ครู ข'},
  {id:3,label:'ม.1/3',advisor_user_id:7,advisor2_user_id:null,
   advisor_name:'ครู ก'},
  {id:4,label:'ม.1/4',advisor_user_id:7,advisor2_user_id:8,
   extra_advisors:1}
 ],
 teachers:[
  {id:7,username:'t007',display_name:'ครู ก',role:'teacher',active:1},
  {id:8,username:'a008',display_name:'ครู ข',role:'staff',active:1},
  {id:9,username:'t009',display_name:'ครู ค',role:'teacher',active:0},
  {id:10,username:'p010',display_name:'ผู้ปกครอง',role:'guardian',active:1}
 ]
};
test('optional adviser coverage script is served LIVE-only and never imported by Login',()=>{
 const html=request('index.html');
 assert.equal(html.status,200);
 assert.match(html.body,/account-password-addon\.js/);
 assert.match(html.body,/account-push-recovery\.js/);
 assert.match(html.body,/advisor-coverage-addon\.js\?rd_advisors=20261107_v63/);
 const js=request('advisor-coverage-addon.js');
 assert.equal(js.status,200);
 assert.equal(js.headers['Cache-Control'],'no-store');
 assert.equal(js.headers['Content-Type'],'application/javascript; charset=utf-8');
 assert.match(js.body,/MutationObserver/);
 assert.match(js.body,/affairs\/people/);
 assert.match(js.body,/affairs\/advisor/);
 assert.match(js.body,/expected_teacher_user_id/);
 assert.doesNotThrow(()=>new Function(js.body));
 const lab=request('advisor-coverage-addon.js','lab');
 assert.equal(lab.status,404);
 const original=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/student-affairs.js'),'utf8');
 assert.doesNotMatch(original,/advisor-coverage-addon\.js/);
 const app=request('app.js');
 assert.equal(app.status,200);
 assert.doesNotMatch(app.body,/advisor-coverage-addon\.js/);
});
test('CSV parser accepts UTF-8 BOM, quotes, CRLF, and rejects malformed quotes',()=>{
 const {rowsCsv}=core();
 const rows=rowsCsv('\uFEFFclassroom,teacher1_username,teacher2_username\r\n'+
  '"ม.1/1",t007,"a008"\r\n"ม.1/2","t007",""\r\n');
 assert.deepEqual(rows,[['classroom','teacher1_username','teacher2_username'],
  ['ม.1/1','t007','a008'],['ม.1/2','t007','']]);
 assert.throws(()=>rowsCsv('classroom,teacher1_username,teacher2_username\n"ม.1/1,t007,a008'),/เครื่องหมายคำพูด/);
});
test('bulk preview matches existing accounts and supports teacher plus affairs in one room',()=>{
 const {rowsCsv,checkRows}=core();
 const input=rowsCsv('classroom,teacher1_username,teacher2_username\n'+
  'ม.1/1,t007,a008\nม.1/2,t007,a008\nม.1/3,a008,\n');
 const result=checkRows(input,data,false);
 assert.equal(result[0].state,'ready');
 assert.deepEqual([result[0].teacher1,result[0].teacher2],[7,8]);
 assert.deepEqual(result[0].old,[0,0]);
 assert.equal(result[1].state,'unchanged');
 assert.equal(result[2].state,'protected','cannot replace an occupied classroom without opt-in');
 const overwrite=checkRows(input,data,true);
 assert.equal(overwrite[2].state,'ready');
 assert.deepEqual(overwrite[2].old,[7,0]);
 assert.deepEqual(overwrite[2].next,[8,0]);
});
test('bulk import refuses unknown, inactive, duplicate and third-adviser modifications',()=>{
 const {rowsCsv,checkRows}=core();
 const checks=[
  'ม.1/1,t009,', // inactive
  'ม.1/1,p010,', // not a teacher
  'ม.1/1,t007,t007', // duplicate same person
  'ม.9/1,t007,', // unknown classroom
  'ม.1/4,t007,a008', // >=3 existing
  'ม.1/1,t007,\nม.1/1,a008,' // duplicated room
 ];
 for(const item of checks){
  const input=rowsCsv('classroom,teacher1_username,teacher2_username\n'+item);
  assert.ok(checkRows(input,data,true).some(x=>x.state==='error'),item);
 }
 assert.throws(()=>checkRows([['classroom','full_name'],['ม.1/1','ครู ก']],data,false),/หัวตาราง/);
 assert.ok(!/password|localStorage|sessionStorage|account\/create/i.test(
  addon.replace(/\/\/[^\n]*/g,'')),'no passwords or browser storage are used');
});
test('every bulk commit supplies server side compare-and-swap values',()=>{
 assert.match(addon,/expected_teacher_user_id:job\.old\[0\]\|\|null/);
 assert.match(addon,/expected_teacher2_user_id:job\.old\[1\]\|\|null/);
 assert.match(addon,/csrf|affairs\/advisor/);
 const server=fs.readFileSync(path.resolve(__dirname,'../src/server.cjs'),'utf8');
 assert.match(server,/LegacyAffairs\.setAdvisor\(p,u,b\)/);
});

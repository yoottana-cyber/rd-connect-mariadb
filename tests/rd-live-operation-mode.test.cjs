'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {operationMode,writeEnabled,config}=require('../src/server.cjs');
const {preview,patchScorePolicyApp}=require('../src/legacy-preview.cjs');
const fs=require('node:fs'),path=require('node:path');
const original=fs.readFileSync(path.join(__dirname,'../legacy-original-web/app.js'),'utf8');
const environment=(mode='lab')=>({
 RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',
 RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',
 RD_APP_SECRET:'x'.repeat(64),RD_DB_NAME:'ratsadaa_rebuild_lab',
 RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',
 RD_OPERATION_MODE:mode
});
function serve(name,env){
 const out={};
 preview({method:'GET'},{
  writeHead(status,headers){out.status=status;out.headers=headers},
  end(bytes){out.body=String(bytes)}
 },{pathname:'/original-ui/'+name},config(env),
 ()=>({'Content-Security-Policy':"script-src 'self'"}),
 ()=>{throw Error('not found')});
 return out;
}
test('live workspace persists on the current dedicated MariaDB name, without switching to legacy 63-table schema',()=>{
 const cfg=config(environment('live'));
 assert.equal(operationMode(cfg.env),'live');
 assert.equal(cfg.env.RD_DB_NAME,'ratsadaa_rebuild_lab');
 const blocked=config({...environment('lab'),RD_OPERATION_MODE:undefined});
 assert.equal(operationMode(blocked.env),'lab');
 assert.throws(()=>config({...environment('live'),RD_DB_NAME:'ratsadaa_connect_lab'}),/new_lab_database_required/);
 assert.throws(()=>config({...environment('live'),RD_OPERATION_MODE:'unknown'}),/invalid_operation_mode/);
});
test('live mode enables only implemented write routes; old lab mode keeps per-feature flags default off',()=>{
 const groups=['daily','period','timetable','admin','score','adjust'];
 for(const name of groups){
  assert.equal(writeEnabled(config(environment('live')),name),true,name);
  assert.equal(writeEnabled(config(environment('lab')),name),false,name);
 }
 assert.equal(writeEnabled(config({...environment('lab'),RD_LEGACY_PERIOD_WRITE_LAB:'1'}),'period'),true);
 assert.equal(writeEnabled(config({...environment('lab'),RD_LEGACY_PERIOD_WRITE_LAB:'1'}),'score'),false);
 assert.throws(()=>writeEnabled(config(environment('lab')),'unknown'),/unknown_write_feature/);
});
test('live UI declares actual MariaDB saving and exposes period attendance save without a LAB flag',()=>{
 const html=serve('index.html',environment('live'));
 assert.equal(html.status,200);
 assert.doesNotMatch(html.body,/rd-compat-banner|LAB •|จัดเก็บข้อมูลจริงใน MariaDB/);
 assert.doesNotMatch(html.body,/LAB • รายวัน\/รายคาบ/);
 const js=serve('app.js',environment('live'));
 assert.equal(js.status,200);
 assert.match(js.body,/addEventListener\('click',\(\)=>safeRun\(saveAttendance\)\)/);
 assert.doesNotMatch(js.body,/LAB • รายคาบดูข้อมูลอย่างเดียว/);
 assert.equal(fs.readFileSync(path.join(__dirname,'../legacy-original-web/app.js'),'utf8'),original);
});
test('policy menu only removes LAB label in live mode, preserves original patch in lab mode',()=>{
 const lab=patchScorePolicyApp(original,true,false);
 const live=patchScorePolicyApp(original,true,true);
 assert.equal(lab.enabled,true);
 assert.equal(live.enabled,true);
 assert.match(lab.text,/จัดการเกณฑ์คะแนน \(LAB\)/);
 assert.match(live.text,/จัดการเกณฑ์คะแนน'/);
 assert.doesNotMatch(live.text,/\['scorePolicyLab','จัดการเกณฑ์คะแนน \(LAB\)'/);
});

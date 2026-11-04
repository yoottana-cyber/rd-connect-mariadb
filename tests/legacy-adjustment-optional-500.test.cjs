'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),
 fs=require('node:fs'),path=require('node:path'),
 {preview,patchAdjustmentUi}=require('../src/legacy-preview.cjs');
const src=path.resolve(__dirname,'../legacy-original-web/behavior-adjustment.js');
const original=fs.readFileSync(src,'utf8');
const missingToken="    const result=await api('/api/affairs/behavior/adjust/bulk',{method:'POST',\n     body:{student_ids:ids,adjustment_rule_id:ruleId,reason:state.reason},timeoutMs:30000});";
function serve(){
 const result={};
 preview({method:'GET'},{
  writeHead(status,headers){result.status=status;result.headers=headers},
  end(data){result.body=String(data)}
 },{pathname:'/original-ui/behavior-adjustment.js'},{
  mount:'/web/rd-connect-rebuild-lab',
  env:{RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_LEGACY_ADJUST_WRITE_LAB:'1'}
 },()=>({'Content-Security-Policy':"default-src 'self'; script-src 'self'"}),
 ()=>{throw Error('unreachable')});
 return result;
}
test('original adjustment script is patched fully with stable UUID, no changes on disk',()=>{
 const result=patchAdjustmentUi(original);
 assert.equal(result.enabled,true);
 assert.equal(result.reason,'installed');
 assert.match(result.text,/pendingRequestId:null/);
 assert.match(result.text,/crypto\.randomUUID\(\)/);
 assert.match(result.text,/request_id:state\.pendingRequestId/);
 assert.match(result.text,/state\.pendingFingerprint='';state\.pendingRequestId=null/);
 assert.doesNotMatch(result.text,/\bbody:\{student_ids:ids,adjustment_rule_id:ruleId,reason:state\.reason\}/);
 assert.equal(fs.readFileSync(src,'utf8'),original);
 const served=serve();
 assert.equal(served.status,200);
 assert.equal(served.headers['X-RD-Adjustment-Compat'],'installed');
 assert.equal(served.body,result.text);
});
test('unknown variant of the original JS never throws and cannot half-patch a module',()=>{
 for(const changed of [
  original.replace("rules:[],picked:new Map(),reason:'',ruleId:'',preview:null",
   "rules:[],picked:new Map(),reason:'',ruleId:'',preview:null,chosen:[]"),
  original.replace(missingToken,missingToken.replace('timeoutMs:30000','timeoutMs:20000')),
  original.replace(missingToken,missingToken.replace('    const result','    let result')),
 ]){
  assert.notEqual(changed,original,'variant fixture must differ');
  const out=patchAdjustmentUi(changed);
  assert.equal(out.enabled,false);
  assert.equal(out.reason,'original_ui_variant');
  assert.equal(out.text,changed,'neither anchor may be modified on failure');
  assert.doesNotMatch(out.text,/pendingRequestId:null/);
  assert.doesNotMatch(out.text,/request_id:state\.pendingRequestId/);
 }
});
test('Windows line endings normalize and still allow a complete adjustment patch',()=>{
 const result=patchAdjustmentUi(original.replace(/\n/g,'\r\n'));
 assert.equal(result.enabled,true);
 assert.match(result.text,/request_id:state\.pendingRequestId/);
 assert.doesNotMatch(result.text,/\r\n/);
});
test('served original adjustment JS remains syntactically valid in LAB',()=>{
 const source=serve().body.replace(/^export function createBehaviorAdjustment/,'function createBehaviorAdjustment');
 assert.doesNotThrow(()=>new Function(source));
});

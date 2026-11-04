'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),
 fs=require('node:fs'),path=require('node:path'),
 P=require('../src/legacy-preview.cjs');
const root=path.resolve(__dirname,'../legacy-original-web');
function served(name){
 const output={};
 P.preview({method:'GET'},{
  writeHead(status,headers){output.status=status;output.headers=headers},
  end(bytes){output.js=String(bytes)}
 },{pathname:'/original-ui/'+name},{mount:'/web/rd-connect-rebuild-lab',
  env:{RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1'}},
  ()=>({'Content-Security-Policy':"script-src 'self'"}),
  ()=>{throw Error('unexpected')});
 return output;
}
test('original school conduct and history modules keep working with optional LAB patches',()=>{
 for(const [name,fn,check] of [
  ['score-recording.js',P.patchScoreRecordingUi,/getUser\(\)\?\.role/],
  ['score-history.js',P.patchScoreHistoryUi,/row\.record_date\?scoreSchoolDate/]
 ]){
  const src=path.join(root,name),original=fs.readFileSync(src,'utf8');
  const result=fn(original);
  assert.equal(result.enabled,true,name);
  assert.equal(result.reason,'installed');
  assert.match(result.text,check);
  const output=served(name);
  assert.equal(output.status,200,name);
  assert.equal(output.headers['X-RD-Score-Compat'],'installed');
  assert.equal(output.js,result.text);
  assert.equal(fs.readFileSync(src,'utf8'),original,'bundled original remains immutable');
  const source=result.text.replace(/^export function /,'function ');
  assert.doesNotThrow(()=>new Function(source),'served script must parse');
 }
});
test('unknown variants of scoring modules fail open for reads, never HTTP 500 or half-transform',()=>{
 const tests=[
  [P.patchScoreRecordingUi,"const example='unchanged';"],
  [P.patchScoreHistoryUi,"const example='unchanged';"]
 ];
 for(const [patch,src] of tests){
  const result=patch(src);
  assert.equal(result.enabled,false);
  assert.equal(result.reason,'original_ui_variant');
  assert.equal(result.text,src);
 }
 const original=fs.readFileSync(path.join(root,'score-history.js'),'utf8');
 const variant=original.replace('Number(row.warning_no)>0','Number(row.warning_no) > 0');
 const result=P.patchScoreHistoryUi(variant);
 assert.equal(result.enabled,false);
 assert.equal(result.text,variant);
});
test('history date formatter renders a valid date regex and preserves Thai year',()=>{
 const js=P.patchScoreHistoryUi(fs.readFileSync(path.join(root,'score-history.js'),'utf8')).text;
 assert.match(js,/if\(!\/\^\\d\{4\}-\\d\{2\}-\\d\{2\}\$\/\.test\(d\)\)/);
 assert.match(js,/timeZone:'UTC'/);
});

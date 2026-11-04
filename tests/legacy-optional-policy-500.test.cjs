'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),
 fs=require('node:fs'),path=require('node:path'),
 {preview,patchScorePolicyApp}=require('../src/legacy-preview.cjs');
const original=fs.readFileSync(path.join(__dirname,'../legacy-original-web/app.js'),'utf8');
function serve(){
 const output={};
 preview({method:'GET'},{
  writeHead(status,headers){output.status=status;output.headers=headers},
  end(data){output.body=String(data)}
 },{pathname:'/original-ui/app.js'},
 {mount:'/web/rd-connect-rebuild-lab',env:{
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',
  RD_LEGACY_PERIOD_WRITE_LAB:'1'
 }},
 ()=>({'Content-Security-Policy':"script-src 'self'; img-src 'self' data:"}),
 ()=>{throw Error('not found')});
 return output;
}
test('optional score menu installs atomically on exact original UI and preserves critical attendance/logout patches',()=>{
 const p=patchScorePolicyApp(original,true);
 assert.equal(p.enabled,true);
 assert.equal(p.reason,'installed');
 assert.doesNotMatch(p.text,/^import \{createLabScorePolicy\}/m);
 assert.match(p.text,/await import\('\.\/score-policy-lab\.js'\)/);
 assert.match(p.text,/async function loadScorePolicyLab/);
 assert.match(p.text,/scorePolicyLab=module\.createLabScorePolicy/);
 assert.match(p.text,/if\(tab==='scorePolicyLab'\)/);
 const r=serve();
 assert.equal(r.status,200);
 assert.equal(r.headers['X-RD-App-Policy'],'installed');
 assert.match(r.body,/const controls=\$\$\('#room,#day,#periodDay/);
 assert.match(r.body,/ยังออกจากระบบไม่สำเร็จ/);
 assert.equal(fs.readFileSync(path.join(__dirname,'../legacy-original-web/app.js'),'utf8'),original,
  'original UI assets never modified');
});
test('partially upgraded or changed original UI must never produce 500 for optional score-menu mismatch',()=>{
 const variant=original.replace(
  "['adjustment','บันทึกการปรับพฤติกรรม','🌱'],['good','คะแนนความดี','⭐']",
  "['adjustment','บันทึกการปรับพฤติกรรม','🌱'],['other','เพิ่มเมนูจากต้นฉบับ','⭐']");
 assert.notEqual(variant,original);
 const result=patchScorePolicyApp(variant,true);
 assert.equal(result.enabled,false);
 assert.equal(result.reason,'original_ui_variant');
 assert.equal(result.text,variant);
 assert.doesNotMatch(result.text,/import \{createLabScorePolicy\}/);
});
test('if new policy UI file was not uploaded, app.js stays usable and avoids broken import',()=>{
 const result=patchScorePolicyApp(original,false);
 assert.equal(result.enabled,false);
 assert.equal(result.reason,'module_missing');
 assert.doesNotMatch(result.text,/loadScorePolicyLab/);
});
test('Windows CRLF original UI variant still patches all three menu anchors without a server error',()=>{
 const variant=original.replace(/\n/g,'\r\n');
 const result=patchScorePolicyApp(variant,true);
 assert.equal(result.enabled,true);
 assert.match(result.text,/scorePolicyLab=module\.createLabScorePolicy/);
 assert.doesNotMatch(result.text,/\r\n/);
});

test('optional score policy is never a startup import; served app remains syntactically valid',()=>{
 const r=serve();
 assert.equal(r.status,200);
 assert.doesNotMatch(r.body,/^import \{createLabScorePolicy\}/m);
 assert.match(r.body,/await import\('\.\/score-policy-lab\.js'\)/);
 assert.match(r.body,/return loadScorePolicyLab\(\)/);
 assert.match(r.body,/ยังไม่สามารถเปิดจัดการเกณฑ์คะแนน/);
 const withoutImports=r.body.replace(/^import .*?;\s*$/gm,'');
 assert.doesNotThrow(()=>new Function(withoutImports),'served app.js must parse without external module');
});

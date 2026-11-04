'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const P=require('../src/legacy-preview.cjs');
const root=path.join(__dirname,'../legacy-original-web');
const app=fs.readFileSync(path.join(root,'app.js'),'utf8');
function served(name){
 const out={};
 P.preview({method:'GET'},{
  writeHead(status,headers){out.status=status;out.headers=headers},
  end(buffer){out.body=String(buffer)}
 },{pathname:'/original-ui/'+name},{mount:'/web/rd-connect-rebuild-lab',env:{
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',
  RD_LEGACY_PERIOD_WRITE_LAB:'1'
 }},()=>({'Content-Security-Policy':"default-src 'self'; script-src 'self'"}),
 ()=>{throw Error('unexpected response')});
 return out;
}
test('the exact original shell never statically imports adjustment after LAB adaptation',()=>{
 const patched=P.patchAdjustmentLoaderApp(app);
 assert.equal(patched.enabled,true);
 assert.equal(patched.reason,'lazy');
 assert.doesNotMatch(patched.text,/^import \{createBehaviorAdjustment\} from '\.\/behavior-adjustment\.js'/m);
 assert.match(patched.text,/await import\('\.\/behavior-adjustment\.js'\)/);
 assert.match(patched.text,/async load\(\)/);
 assert.match(patched.text,/modulo inexistente|ยังไม่สามารถเปิดเมนูปรับพฤติกรรม/);
 assert.match(patched.text,/if\(tab==='adjustment'\)return behaviorAdjustment\.load\(\)/);
 const out=served('app.js');
 assert.equal(out.status,200);
 assert.equal(out.headers['X-RD-Adjustment-Loader'],'lazy');
 assert.equal(out.headers['X-RD-Legacy-Recovery'],P.LEGACY_RECOVERY_VERSION);
 assert.doesNotMatch(out.body,/^import \{createBehaviorAdjustment\} from '\.\/behavior-adjustment\.js'/m);
 assert.match(out.body,/await import\('\.\/behavior-adjustment\.js'\)/);
 assert.doesNotThrow(()=>new Function(out.body.replace(/^import .*?;\s*$/gm,'')));
 assert.equal(fs.readFileSync(path.join(root,'app.js'),'utf8'),app);
});
test('startup fix tolerates a different original shell without incomplete patching',()=>{
 const altered=app.replace("import {createBehaviorAdjustment} from './behavior-adjustment.js';",
 "import {createBehaviorAdjustment} from './other-behavior-module.js';");
 assert.notEqual(altered,app);
 const patched=P.patchAdjustmentLoaderApp(altered);
 assert.equal(patched.enabled,false);
 assert.equal(patched.reason,'original_ui_variant');
 assert.equal(patched.text,altered);
});
test('LAB public release probe has a fixed version and no credentials or database identifiers',()=>{
 const out=served('compat-status.json');
 assert.equal(out.status,200);
 assert.equal(out.headers['X-RD-Legacy-Recovery'],P.LEGACY_RECOVERY_VERSION);
 const status=JSON.parse(out.body);
 assert.deepEqual(Object.keys(status).sort(),[
  'adjustment_adapter','adjustment_app_dependency','adjustment_source','ok','version'].sort());
 assert.equal(status.ok,true);
 assert.equal(status.version,P.LEGACY_RECOVERY_VERSION);
 assert.equal(status.adjustment_source,'present');
 assert.equal(status.adjustment_app_dependency,'lazy');
 assert.ok(['installed','original_ui_variant'].includes(status.adjustment_adapter));
 assert.doesNotMatch(out.body,/password|token|secret|mysql|ratsadaa|\/home\//i);
});

'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const Server=require('../src/server.cjs');
const Root=path.resolve(__dirname,'..');
const cfg=Server.config({RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',
 RD_DB_NAME:'ratsadaa_rebuild_lab',RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',
 RD_APP_SECRET:'x'.repeat(64),RD_LEGACY_UI_PREVIEW:'1',
 RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:'live'});
function get(route){
 return new Promise((resolve,reject)=>{
  const req={method:'GET',url:'/web/rd-connect-rebuild-lab'+route,headers:{}};
  const res={writeHead(status,headers){this.status=status;this.headers=headers},
   end(data){resolve({status:this.status,headers:this.headers,body:String(data||'')})}};
  Server.handle(req,res,{cfg,p:{getConnection(){throw Error('static request must not touch DB')}}}).catch(reject);
 });
}
test('real LIVE HTML and scanner responses allow only required blob Web Workers',async()=>{
 for(const route of ['/','/vendor/qr-scanner.min.js','/vendor/qr-scanner-worker.min.js']){
  const result=await get(route);
  assert.equal(result.status,200,route);
  const csp=result.headers['Content-Security-Policy'];
  assert.match(csp,/worker-src 'self' blob:/,route);
  assert.match(csp,/script-src 'self';/,route);
  assert.doesNotMatch(csp,/script-src[^;]*blob:/,route);
  assert.match(csp,/object-src 'none'/,route);
 }
});
test('bundled QR engine really uses a blob Worker and needs the CSP exception',()=>{
 const worker=fs.readFileSync(path.join(Root,'legacy-original-web/vendor/qr-scanner-worker.min.js'),'utf8');
 const library=fs.readFileSync(path.join(Root,'legacy-original-web/vendor/qr-scanner.min.js'),'utf8');
 assert.match(worker,/new Worker\(URL\.createObjectURL\(new Blob\(/);
 assert.match(library,/qr-scanner-worker\.min\.js/);
 const html=fs.readFileSync(path.join(Root,'legacy-original-web/index.html'),'utf8');
 assert.match(html,/worker-src 'self' blob:/);
});

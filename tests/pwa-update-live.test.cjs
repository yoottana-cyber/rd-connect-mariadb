'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Server=require('../src/server.cjs');
const Preview=require('../src/legacy-preview.cjs');
const Release=require('../src/web-release.cjs');
const base='/web/rd-connect-rebuild-lab';
const env={RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',
 RD_APP_SECRET:'x'.repeat(64),RD_DB_NAME:'ratsadaa_rebuild_lab',
 RD_APP_MOUNT:base,RD_OPERATION_MODE:'live',RD_LEGACY_UI_PREVIEW:'1',
 RD_LEGACY_AUTH_PREVIEW:'1'};
function response(){const r={};return {r,res:{
 writeHead(code,headers){r.status=code;r.headers=headers},
 end(bytes){r.body=Buffer.isBuffer(bytes)?bytes.toString('utf8'):String(bytes||'')}
}}}
test('no-login version API returns opaque code fingerprint and never touches MariaDB',async()=>{
 const {r,res}=response();
 await Server.handle({url:base+'/api/app-version',method:'GET',headers:{}},res,{
  cfg:Server.config(env),p:{getConnection(){throw Error('database must not be accessed')}}
 });
 assert.equal(r.status,200);
 assert.equal(r.headers['Cache-Control'],'no-store');
 assert.deepEqual(JSON.parse(r.body),{version:Release.version});
 assert.match(Release.version,/^[a-f0-9]{20}$/);
 assert.doesNotMatch(r.body,/password|account|student|cookie|vapid/i);
});
test('original live HTML pins release while preserving exact school UI, LAB remains unchanged',()=>{
 function view(mode){
  const {r,res}=response();
  Preview.preview({method:'GET'},res,{pathname:'/original-ui/index.html'},{
   ...Server.config({...env,RD_OPERATION_MODE:mode})
  },()=>({'Content-Security-Policy':"script-src 'self'; img-src 'self' data:"}),
  ()=>{throw Error('no response expected')});
  assert.equal(r.status,200);
  return r.body;
 }
 const live=view('live');
 assert.ok(live.includes('<meta name="rd-connect-release" content="'+Release.version+'">'));
 assert.match(live,/RD CONNECT/);
 const lab=view('lab');
 assert.doesNotMatch(lab,/rd-connect-release/);
});
function runUpdate({loaded='a'.repeat(20),served='b'.repeat(20),controller=true}={}){
 const original=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/pwa-updates.js'),'utf8');
 const src=require('../src/legacy-live-ui.cjs').cleanLiveUi('pwa-updates.js',original);
 assert.match(src,/RD_PWA_RELEASE_V50/);
 assert.doesNotThrow(()=>new Function(src.replace(/^export /gm,'')));
 const events={listeners:{},updates:0,fetches:[],notices:0,reloads:0};
 const baseUrl='https://ratsada.ac.th'+base+'/';
 const registration={scope:baseUrl,waiting:null,installing:null,
  async update(){events.updates++},addEventListener(){}};
 const worker={controller:controller?{}:null,
  async register(script,options){
   assert.equal(script,'./sw.js');assert.equal(options.updateViaCache,'none');
   return registration;
  },
  addEventListener(event,callback){events.listeners[event]=callback},
  removeEventListener(){}};
 const doc={visibilityState:'visible',querySelector:()=>({content:loaded}),
  addEventListener(){}};
 const win={location:{protocol:'https:',hostname:'ratsada.ac.th',href:baseUrl},
  async fetch(url,opts){
   events.fetches.push({url,opts});
   return {ok:true,json:async()=>({version:served})};
  },
  addEventListener(){},setInterval(){return 1},clearInterval(){}};
 const ctx={URL,Promise,Date,console};
 vm.runInNewContext(src.replace(/^export /gm,''),ctx,{filename:'pwa-updates.js'});
 return {events,registered:ctx.registerPwaUpdates({navigatorRef:{serviceWorker:worker},
  windowRef:win,documentRef:doc,onUpdate:()=>events.notices++})};
}
test('new UI files prompt once without a worker change, never reload automatically',async()=>{
 const x=runUpdate();await x.registered;
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(x.events.notices,1);
 assert.equal(x.events.updates,1);
 assert.equal(x.events.fetches.length,1);
 assert.equal(x.events.fetches[0].url,'https://ratsada.ac.th'+base+'/api/app-version');
 assert.equal(x.events.fetches[0].opts.cache,'no-store');
 assert.equal(x.events.fetches[0].opts.credentials,'same-origin');
 assert.equal(x.events.reloads,0);
 x.events.listeners.controllerchange();
 assert.equal(x.events.notices,1,'no duplicate prompts');
});
test('same-version or first worker installation does not produce a false update alert',async()=>{
 const same=runUpdate({served:'a'.repeat(20)});await same.registered;
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(same.events.notices,0);
 const first=runUpdate({loaded:'a'.repeat(20),served:'a'.repeat(20),controller:false});
 await first.registered;first.events.listeners.controllerchange();
 assert.equal(first.events.notices,0);
});
test('non-caching worker claims new version, not student data',()=>{
 const src=fs.readFileSync(path.resolve(__dirname,'../public/sw.js'),'utf8');
 assert.match(src,/self\.skipWaiting\(\)/);
 assert.match(src,/self\.clients\.claim\(\)/);
 assert.match(src,/Deliberately no offline caching/);
 assert.doesNotMatch(src,/caches\.open\(/);
 assert.match(src,/addEventListener\('push'/);
});

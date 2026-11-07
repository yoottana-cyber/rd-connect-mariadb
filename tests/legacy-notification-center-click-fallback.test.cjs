'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),
 fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Live=require('../src/legacy-live-ui.cjs');
const raw=name=>fs.readFileSync(path.resolve(__dirname,'../legacy-original-web',name),'utf8');
function showTabHarness({load=()=>new Promise(()=>{})}={}){
 const app=Live.cleanLiveUi('app.js',raw('app.js'));
 const from=app.indexOf('async function showTab(');
 const to=app.indexOf('\nasync function loadDashboard(',from);
 assert.ok(from>=0&&to>from,'original showTab exists');
 const mounted=[],timers=[],callbacks=[],state={tab:'dashboard',date:'2026-11-06'};
 const ctx={
  state,confirmAttendanceExit:()=>true,dateOnAttendanceEntry:()=>state.date,
  dateToday:()=>state.date,scorePopup:{close(){}},lateGate:{destroy(){}},
  portalAdminUI:null,unifiedImport:{clear(){}},advisorImporter:{clear(){}},
  mount:html=>mounted.push(html),notificationSettings:{load},
  setTimeout:(callback,delay)=>{timers.push({callback,delay});return timers.length},
  clearTimeout:()=>{},
  esc:s=>String(s).replace(/</g,'&lt;').replace(/>/g,'&gt;'),
  $:selector=>selector==='#rdNotificationRetry'?{addEventListener:(name,fn)=>callbacks.push({name,fn})}:null,
  safeRun:cb=>cb(),console,
 };
 vm.runInNewContext(app.slice(from,to)+'\nthis.navigate=showTab;',ctx);
 return {ctx,mounted,timers,callbacks,app};
}
test('existing sidebar notification click switches page before any asynchronous Push result',async()=>{
 const {ctx,mounted,timers,app}=showTabHarness();
 const pending=ctx.navigate('notifications');
 assert.equal(ctx.state.tab,'notifications');
 assert.equal(mounted.length,1);
 assert.match(mounted[0],/กำลังเปิดศูนย์แจ้งเตือน/);
 assert.equal(timers.length,1);
 assert.equal(timers[0].delay,6500);
 assert.match(app,/notification-settings\.js\?rd_notify_pushstate=20261107_v54/);
 assert.match(app,/pwa-client\.js\?rd_notify_open=20261106_v42/);
 assert.doesNotMatch(raw('app.js'),/RD_NOTIFY_OPEN_V42/);
 timers[0].callback();
 assert.equal(mounted.length,2);
 assert.match(mounted[1],/ลองเปิดอีกครั้ง/);
 assert.match(mounted[1],/ตรวจสอบสถานะการแจ้งเตือนนานเกินไป/);
 // The load promise intentionally stays pending; it must not prevent nav handling.
 assert.equal(typeof pending.then,'function');
});
test('exceptions in the original notification module become visible error panels, not a silent click',async()=>{
 const {ctx,mounted,callbacks}=showTabHarness({load:async()=>{throw new Error('push api unavailable <script>')}});
 await ctx.navigate('notifications');
 assert.equal(mounted.length,2);
 assert.match(mounted[1],/เปิดศูนย์แจ้งเตือนไม่สำเร็จ/);
 assert.match(mounted[1],/&lt;script&gt;/);
 assert.ok(callbacks.some(x=>x.name==='click'),'retry event attached');
});
test('stale notification timer does not overwrite another active page',()=>{
 const {ctx,mounted,timers}=showTabHarness();
 ctx.navigate('notifications');
 assert.equal(mounted.length,1);
 ctx.state.tab='attendance';
 timers[0].callback();
 assert.equal(mounted.length,1);
});
test('notification device readiness timeout renders full original page even if Push promise never settles',async()=>{
 const script=Live.cleanLiveUi('notification-settings.js',raw('notification-settings.js'));
 assert.match(script,/RD_NOTIFY_SETTINGS_TIMEOUT_V42/);
 assert.match(script,/checkUnavailable/);
 const delays=[],mounted=[],ctx={
  Intl,console,document:{querySelector:()=>null},
  setTimeout:(fn,ms)=>{delays.push({fn,ms});return 1}
 };
 vm.runInNewContext(script.replace(/\bexport /g,'')+'\nthis.create=createNotificationSettings;',ctx);
 const module=ctx.create({
  api:async()=>({alerts:0,items:[],vapid:{ready:false,code:'missing_settings',missing:[]},
   recent:null,registeredDevices:0,dispatcher:{ready:false}}),
  pwaTools:{check:()=>new Promise(()=>{})},
  mount:html=>mounted.push(html),toast(){},safeRun:fn=>fn(),
  showTab(){},getAlerts:()=>0,getTab:()=> 'notifications'
 });
 const result=module.load();
 assert.equal(mounted.length,1);
 assert.ok(delays.some(x=>x.ms===2200));
 delays.find(x=>x.ms===2200).fn();
 await result;
 assert.equal(mounted.length,2);
 assert.match(mounted[1],/ตรวจสอบสถานะ Push ไม่สำเร็จ/);
 assert.match(mounted[1],/id="rdPushDiagnostics"/);
});
test('live static server returns a versioned staff app and notification modules without altering RAR files',async()=>{
 const S=require('../src/server.cjs');
 const base='/web/rd-connect-rebuild-lab';
 const cfg=S.config({
  RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',
  RD_APP_SECRET:'x'.repeat(64),RD_DB_NAME:'ratsadaa_rebuild_lab',
  RD_APP_MOUNT:base,RD_OPERATION_MODE:'live',
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1'
 });
 async function get(path){
  const out={},req={url:base+'/'+path,method:'GET',headers:{}};
  const res={writeHead(code,headers){out.status=code;out.headers=headers},
   end(bytes){out.body=Buffer.isBuffer(bytes)?bytes.toString('utf8'):String(bytes||'')}};
  await S.handle(req,res,{p:{getConnection(){throw Error('static request must not query MariaDB')}},cfg});
  return out;
 }
 const app=await get('app.js');
 assert.equal(app.status,200);
 assert.match(app.body,/RD_NOTIFY_OPEN_V42/);
 assert.match(app.body,/notification-settings\.js\?rd_notify_pushstate=20261107_v54/);
 const settings=await get('notification-settings.js?rd_notify_pushstate=20261107_v54');
 assert.equal(settings.status,200);
 assert.match(settings.body,/RD_NOTIFY_SETTINGS_TIMEOUT_V42/);
 const pwa=await get('pwa-client.js?rd_notify_open=20261106_v42');
 assert.equal(pwa.status,200);
 assert.match(pwa.body,/navigator\.serviceWorker\.getRegistration/);
});

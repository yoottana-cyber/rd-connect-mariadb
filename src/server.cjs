'use strict';
// Clean-room RD CONNECT Node.js + MariaDB, independent of legacy Worker/SQLite.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs'),A=require('./admin.cjs'),O=require('./operations.cjs');
const V=require('./advisor-center.cjs'),R=require('./staff-duties.cjs'),M=require('./attendance-monitor.cjs'),Week=require('./weekly-timetable.cjs'),Push=require('./push-delivery.cjs'),PushLab=require('./push-test-lab.cjs'),PushAuto=require('./push-auto-pilot.cjs'),PushImmediate=require('./push-immediate.cjs');
const ROOT=path.resolve(__dirname,'../public');
const MIMES={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.png':'image/png'};
function config(env=process.env){
 const url=new URL(env.RD_PUBLIC_ORIGIN||'');if(url.protocol!=='https:'||url.pathname!=='/'||url.username||url.password||url.search||url.hash)throw Error('https_origin_required');
 if(!env.RD_APP_SECRET||env.RD_APP_SECRET.length<48)throw Error('long_app_secret_required');
 if(!env.RD_DB_NAME?.endsWith('_lab')||env.RD_DB_NAME==='ratsadaa_connect_lab')throw Error('new_lab_database_required');
 const mount=env.RD_APP_MOUNT||'/';if(!/^\/[a-z0-9/-]*$/.test(mount)||mount.includes('..')||mount.includes('//')||(mount!=='/'&&mount.endsWith('/')))throw Error('invalid_app_mount');
 return {origin:url.origin,mount,publicUrl:url.origin+(mount==='/'?'':mount),env};
}
const answer=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'none'"});res.end(JSON.stringify(value))};
const reqBody=async req=>{if(!/^application\/json(?:;|$)/i.test(String(req.headers['content-type']||'')))throw C.err(415,'json_required');const n=Number(req.headers['content-length']||0);if(n>512000)throw C.err(413,'request_too_large');let size=0,data='';for await(const chunk of req){size+=chunk.length;if(size>512000)throw C.err(413,'request_too_large');data+=chunk.toString('utf8')}try{const v=JSON.parse(data);if(!v||Array.isArray(v)||typeof v!=='object')throw Error();return v}catch{throw C.err(400,'invalid_json')}};
const cookie=(req)=>String(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('rd_session='))?.slice(11)||null;
const cookiePath=cfg=>cfg.mount==='/'?'/':cfg.mount;
const baseHeaders=()=>({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https://www.ratsada.ac.th; connect-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"});
const normalized=(url,mount)=>{const u=new URL(url,'https://internal.invalid');if(!u.pathname.startsWith('/')||u.pathname.includes('\\')||/%2f|%5c|%00|%2e/i.test(u.pathname)||u.pathname.split('/').some(x=>x==='..'||x==='.')||u.username||u.password)throw C.err(400,'invalid_path');if(mount==='/')return u;const p=u.pathname===mount?'/':u.pathname.startsWith(mount+'/')?u.pathname.slice(mount.length):null;if(p===null)throw C.err(404,'not_found');return new URL(p+u.search,'https://internal.invalid')};
async function staticFile(req,res,uri,cfg){
 if(!['GET','HEAD'].includes(req.method))return answer(res,405,{ok:false,error:'method_not_allowed'});
 const names={'/':'index.html','/index.html':'index.html','/app.js':'app.js','/style.css':'style.css','/font.css':'font.css','/parity.js':'parity.js','/advisor-center.js':'advisor-center.js','/school-operations.js':'school-operations.js','/manifest.webmanifest':'manifest.webmanifest','/sw.js':'sw.js','/brand.png':'brand.png','/rd-connect.svg':'rd-connect.svg','/rd-original-reference-ui.css':'rd-original-reference-ui.css','/rd-original-smart-school-ui.css':'rd-original-smart-school-ui.css','/rd-original-mobile-app.css':'rd-original-mobile-app.css','/rd-original-login.css':'rd-original-login.css','/rd-original-portal-mobile.css':'rd-original-portal-mobile.css','/rd-original-rd-design-system.css':'rd-original-rd-design-system.css','/rd-original-admin-settings.css':'rd-original-admin-settings.css','/rd-original-app.css':'rd-original-app.css','/rd-original-charts.css':'rd-original-charts.css','/rd-original-late-gate.css':'rd-original-late-gate.css','/rd-original-period-center.css':'rd-original-period-center.css','/rd-original-school-settings.css':'rd-original-school-settings.css','/rd-original-score-recording.css':'rd-original-score-recording.css','/rd-original-student-affairs.css':'rd-original-student-affairs.css','/rd-original-student-statistics.css':'rd-original-student-statistics.css','/rd-original-teacher-daily-work.css':'rd-original-teacher-daily-work.css','/rd-original-teacher-score-monitor.css':'rd-original-teacher-score-monitor.css','/rd-original-thai-date-picker.css':'rd-original-thai-date-picker.css','/rd-original-theme.css':'rd-original-theme.css','/rd-original-adapter.css':'rd-original-adapter.css','/rd-original-menus.js':'rd-original-menus.js','/rd-original-weekly.js':'rd-original-weekly.js'};
 const name=names[uri.pathname];if(!name)return answer(res,404,{ok:false,error:'not_found'});
 const filename=path.join(ROOT,name);const data=fs.readFileSync(filename);res.writeHead(200,{...baseHeaders(),'Content-Type':MIMES[path.extname(filename)],'Content-Length':data.length});res.end(req.method==='HEAD'?undefined:data);
}
async function activeAccount(db,req){const raw=cookie(req);if(!raw||!/^[0-9a-f]{64}$/.test(raw))throw C.err(401,'login_required');const current=await D.one(db,`SELECT a.id,a.username,a.display_name,a.role,s.csrf_hash FROM sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires_at>UTC_TIMESTAMP() AND a.active=1`,[C.sha(raw)]);if(!current)throw C.err(401,'session_expired');return {...current,...await R.ownDuties(db,current)}}
async function signIn(p,req,res,cfg,body){
 const uname=String(body.username||'').trim().toLowerCase();if(!/^[a-z0-9._-]{3,80}$/.test(uname)||typeof body.password!=='string'||body.password.length>128)throw C.err(400,'invalid_login');
 const db=await p.getConnection();try{
 const attempt=await D.one(db,'SELECT failures,locked_until FROM login_attempts WHERE username=?',[uname]);if(attempt?.locked_until&&new Date(attempt.locked_until).getTime()>Date.now())throw C.err(429,'login_temporarily_locked');
 const a=await D.one(db,'SELECT id,username,display_name,role,password_salt,password_hash FROM accounts WHERE username=? AND active=1',[uname]);
 // Timing equalization for absent accounts; no difference visible to requester.
 const scrypt=crypto.scrypt;const salt=a?.password_salt||crypto.randomBytes(16).toString('hex');const computed=await new Promise((resolve,reject)=>scrypt(body.password,Buffer.from(salt,'hex'),64,{N:16384,r:8,p:1},(e,x)=>e?reject(e):resolve(x)));
 const expected=a?Buffer.from(a.password_hash,'hex'):Buffer.alloc(64);const valid=!!a&&expected.length===computed.length&&crypto.timingSafeEqual(computed,expected);
 if(!valid){await db.execute('INSERT INTO login_attempts(username,failures,locked_until) VALUES(?,1,NULL) ON DUPLICATE KEY UPDATE failures=failures+1,locked_until=IF(failures>=4,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 15 MINUTE),locked_until)',[uname]);throw C.err(401,'invalid_credentials')}
 await db.execute('DELETE FROM login_attempts WHERE username=?',[uname]);const raw=C.token(),csrf=crypto.createHmac('sha256',cfg.env.RD_APP_SECRET).update(raw).digest('hex');const remember=body.remember===true;const duration=remember?30*86400:8*3600;
 await db.execute('INSERT INTO sessions(token_hash,account_id,csrf_hash,expires_at) VALUES(?,?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL ? SECOND))',[C.sha(raw),a.id,C.sha(csrf),duration]);
 res.setHeader('Set-Cookie',`rd_session=${raw}; HttpOnly; Secure; SameSite=Lax; Path=${cookiePath(cfg)}; Max-Age=${duration}`);
 return {ok:true,account:{id:a.id,username:a.username,display_name:a.display_name,role:a.role,...await R.ownDuties(db,a)},csrf};
 }finally{db.release()}}
function csrf(req,u){const provided=req.headers['x-rd-csrf'];if(typeof provided!=='string'||!(/^[0-9a-f]{64}$/.test(provided))||C.sha(provided)!==u.csrf_hash)throw C.err(403,'csrf_required')}
async function api(req,uri,p,res,cfg){
 if(uri.pathname==='/api/health'&&req.method==='GET')return {ok:true,service:'RD CONNECT REBUILD',production_ready:false};
 if(uri.pathname==='/api/auth/login'&&req.method==='POST')return signIn(p,req,res,cfg,await reqBody(req));
 const db=await p.getConnection();try{
 const u=await activeAccount(db,req);if(req.method==='POST')csrf(req,u);
 if(uri.pathname==='/api/me'&&req.method==='GET')return {ok:true,account:{id:u.id,username:u.username,display_name:u.display_name,role:u.role,affairs_duty:u.affairs_duty,head_grades:u.head_grades},csrf:crypto.createHmac('sha256',cfg.env.RD_APP_SECRET).update(cookie(req)).digest('hex')};
 if(uri.pathname==='/api/auth/logout'&&req.method==='POST'){await db.execute('DELETE FROM sessions WHERE token_hash=?',[C.sha(cookie(req))]);res.setHeader('Set-Cookie',`rd_session=; HttpOnly; Secure; SameSite=Lax; Path=${cookiePath(cfg)}; Max-Age=0`);return {ok:true}}
 if(uri.pathname==='/api/auth/change-password'&&req.method==='POST'){const b=await reqBody(req);if(typeof b.new_password!=='string'||b.new_password.length<8||b.new_password.length>128)throw C.err(400,'password_minimum_8');const a=await D.one(db,'SELECT password_salt,password_hash FROM accounts WHERE id=?',[u.id]);if(!C.verifyPassword(b.current_password,a.password_salt,a.password_hash))throw C.err(403,'incorrect_password');const h=C.freshPassword(b.new_password);await db.execute('UPDATE accounts SET password_salt=?,password_hash=? WHERE id=?',[h.salt,h.hash,u.id]);await db.execute('DELETE FROM sessions WHERE account_id=?',[u.id]);res.setHeader('Set-Cookie',`rd_session=; HttpOnly; Secure; SameSite=Lax; Path=${cookiePath(cfg)}; Max-Age=0`);return {ok:true}}
 if(uri.pathname==='/api/dashboard'&&req.method==='GET')return S.dashboard(db,u);
 if(uri.pathname==='/api/attendance/overview'&&req.method==='GET')return O.attendanceOverview(db,u,uri.searchParams.get('date'));
 if(uri.pathname==='/api/advisor/period-cases'&&req.method==='GET')return V.periodCases(db,u,Object.fromEntries(uri.searchParams));
 if(uri.pathname==='/api/grade-head/attendance'&&req.method==='GET')return R.gradeReport(db,u,Object.fromEntries(uri.searchParams));
 if(uri.pathname==='/api/affairs/attendance-monitor'&&req.method==='GET')return M.roomSummary(db,u,Object.fromEntries(uri.searchParams));
 if(uri.pathname==='/api/affairs/attendance-remind'&&req.method==='POST')return M.manualReminder(p,u,await reqBody(req));
 if(uri.pathname==='/api/affairs/reminder-settings'&&req.method==='GET')return M.settings(db,u);
 if(uri.pathname==='/api/affairs/reminder-settings'&&req.method==='POST')return M.putSettings(p,u,await reqBody(req));
 if(uri.pathname==='/api/affairs/non-attendance-days'&&req.method==='GET')return M.dayoffs(db,u);
 if(uri.pathname==='/api/affairs/non-attendance-days'&&req.method==='POST')return M.setDayoff(p,u,await reqBody(req));
 if(uri.pathname==='/api/classrooms'&&req.method==='GET')return {items:await S.rooms(db,u)};
 if(uri.pathname==='/api/students'&&req.method==='GET')return {items:await S.students(db,u,uri.searchParams.get('classroom_id'))};
 if(uri.pathname==='/api/timetable/week-status'&&req.method==='GET')return Week.summary(db,u,uri.searchParams.get('start')||C.bkkNow().day);
 if(uri.pathname==='/api/timetable'&&req.method==='GET')return {items:await S.timetableList(db,u)};
 if(uri.pathname==='/api/timetable'&&req.method==='POST')return S.scheduleWrite(p,u,await reqBody(req));
 let m=uri.pathname.match(/^\/api\/timetable\/(\d+)\/(update|archive)$/);
 if(m&&req.method==='POST')return S.scheduleWrite(p,u,m[2]==='archive'?{}:await reqBody(req),m[1],m[2]==='archive');
 if(uri.pathname==='/api/attendance/daily'&&req.method==='GET')return {items:await S.dailyRead(db,u,uri.searchParams.get('classroom_id'),uri.searchParams.get('date'))};
 if(uri.pathname==='/api/attendance/daily'&&req.method==='POST')return S.dailyWrite(p,u,await reqBody(req));
 if(uri.pathname==='/api/attendance/period'&&req.method==='GET')return {items:await S.periodRead(db,u,uri.searchParams.get('timetable_id'),uri.searchParams.get('date'))};
 if(uri.pathname==='/api/attendance/period'&&req.method==='POST')return S.periodWrite(p,u,await reqBody(req));
 if(uri.pathname==='/api/behavior/rules'&&req.method==='GET')return {items:await A.rules(db,u)};
 if(uri.pathname==='/api/behavior/rules'&&req.method==='POST')return A.ruleWrite(p,u,await reqBody(req));
 if(uri.pathname==='/api/behavior/incident'&&req.method==='POST')return S.addIncident(p,u,await reqBody(req));
 if(uri.pathname==='/api/behavior/score'&&req.method==='POST')return S.scoreAdd(p,u,await reqBody(req));
 m=uri.pathname.match(/^\/api\/behavior\/incident\/(\d+)\/void$/);if(m&&req.method==='POST')return S.voidIncident(p,u,m[1]);
 if(uri.pathname==='/api/behavior/monitor'&&req.method==='GET')return {items:await A.monitor(db,u,uri.searchParams.get('classroom_id'))};
 if(uri.pathname==='/api/late/self'&&req.method==='POST')return S.lateSelf(p,u);
 if(uri.pathname==='/api/late/queue'&&req.method==='GET')return {items:await S.lateQueue(db,u,uri.searchParams.get('date'))};
 m=uri.pathname.match(/^\/api\/students\/(\d+)\/records$/);if(m&&req.method==='GET')return S.records(db,u,m[1]);
 if(uri.pathname==='/api/admin/accounts'&&req.method==='GET')return {items:await A.accounts(db,u)};
 if(uri.pathname==='/api/admin/roster'&&req.method==='GET')return O.roster(db,u,Object.fromEntries(uri.searchParams));
 if(uri.pathname==='/api/admin/staff-duties'&&req.method==='GET')return R.inventory(db,u);
 if(uri.pathname==='/api/admin/staff-duties/affairs'&&req.method==='POST')return R.grantAffairs(p,u,await reqBody(req));
 if(uri.pathname==='/api/admin/staff-duties/grade-head'&&req.method==='POST')return R.assignHead(p,u,await reqBody(req));
 if(uri.pathname==='/api/admin/advisor-overview'&&req.method==='GET')return O.advisorOverview(db,u);
 if(uri.pathname==='/api/admin/portal-links'&&req.method==='GET')return O.portalLinks(db,u,uri.searchParams.get('student_no'));
 if(uri.pathname==='/api/admin/accounts'&&req.method==='POST')return A.accountWrite(p,u,await reqBody(req));
 m=uri.pathname.match(/^\/api\/admin\/accounts\/(\d+)\/status$/);
 if(m&&req.method==='POST')return O.accountStatus(p,u,m[1],(await reqBody(req)).active);
 if(uri.pathname==='/api/admin/portal-links'&&req.method==='POST')return O.portalLinkByKey(p,u,await reqBody(req));
 if(uri.pathname==='/api/admin/students'&&req.method==='POST')return A.studentWrite(p,u,await reqBody(req));
 if(uri.pathname==='/api/admin/links'&&req.method==='POST')return A.accountStudentLink(p,u,await reqBody(req));
 if(uri.pathname==='/api/admin/import'&&req.method==='POST')return A.importBatch(p,u,await reqBody(req));
 if(uri.pathname==='/api/admin/import-unified'&&req.method==='POST')return A.unifiedImport(p,u,await reqBody(req));
 m=uri.pathname.match(/^\/api\/admin\/classrooms\/(\d+)\/advisors$/);
 if(m&&req.method==='GET')return {items:await S.advisers(db,u,m[1])};
 if(m&&req.method==='POST')return S.setAdvisors(p,u,m[1],(await reqBody(req)).teacher_ids);
 if(uri.pathname==='/api/admin/settings'&&req.method==='GET'){S.admin(u);return {items:await D.rows(db,"SELECT setting_key,setting_value FROM app_settings WHERE setting_key<>'schema_sha256'")}}
 if(uri.pathname==='/api/admin/settings'&&req.method==='POST'){S.admin(u);const b=await reqBody(req);if(!/^school_[a-z0-9_]{1,40}$/.test(b.key||'')||/^school_reminder_/.test(b.key))throw C.err(400,'invalid_setting');await db.execute('INSERT INTO app_settings(setting_key,setting_value) VALUES(?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)',[b.key,C.saneString(b.value,400)]);return {ok:true}}
 if(uri.pathname==='/api/push/key'&&req.method==='GET')return {key:cfg.env.RD_VAPID_PUBLIC||null};
 if(uri.pathname==='/api/push/lab-test/status'&&req.method==='GET')return PushLab.status(db,u,cfg.env);
 if(uri.pathname==='/api/push/lab-test/queue'&&req.method==='POST'){
  const body=await reqBody(req);if(Object.keys(body).length)throw C.err(400,'test_push_does_not_accept_recipient');
  return PushLab.queue(p,u,cfg.env);
 }
 if(uri.pathname==='/api/push/devices'&&req.method==='GET')return Push.devices(db,u);
 if(uri.pathname==='/api/admin/push/overview'&&req.method==='GET')return Push.pushOverview(db,u);
 if(uri.pathname==='/api/admin/push/auto-pilot'&&req.method==='GET')return PushAuto.preview(db,u,cfg.env);
 m=uri.pathname.match(/^\/api\/push\/devices\/(\d+)\/disable$/);
 if(m&&req.method==='POST')return Push.disableDevice(db,u,m[1]);
 if(uri.pathname==='/api/push/subscribe'&&req.method==='POST')return Push.subscribe(p,u,await reqBody(req));
 if(uri.pathname==='/api/push/unsubscribe'&&req.method==='POST')return Push.unsubscribe(db,u,await reqBody(req));
 if(uri.pathname==='/api/notification-preferences'&&req.method==='GET')return {items:await D.rows(db,'SELECT event_key,enabled FROM notification_preferences WHERE account_id=?',[u.id])};
 if(uri.pathname==='/api/notification-preferences'&&req.method==='POST'){const b=await reqBody(req);if(!['attendance_daily','attendance_reminder','truancy','late','behavior','score'].includes(b.event_key)||typeof b.enabled!=='boolean')throw C.err(400,'invalid_notification_preference');await db.execute('INSERT INTO notification_preferences(account_id,event_key,enabled) VALUES(?,?,?) ON DUPLICATE KEY UPDATE enabled=VALUES(enabled)',[u.id,b.event_key,b.enabled?1:0]);return {ok:true}}
 if(uri.pathname==='/api/notifications'&&req.method==='GET')return Push.inbox(db,u);
 throw C.err(404,'unknown_api');
 }finally{db.release()}}
async function handle(req,res,{p,cfg,immediate=PushImmediate.scheduler}){
 let uri;try{uri=normalized(req.url,cfg.mount)}catch(e){return answer(res,e.status||400,{ok:false,error:e.code||'bad_request'})}
 const origin=req.headers.origin;if(origin&&origin!==cfg.origin)return answer(res,403,{ok:false,error:'origin_denied'});
 try{
 if(uri.pathname==='/api/late/qr.svg'&&req.method==='GET'){const qr=require('qrcode');const svg=await qr.toString(cfg.publicUrl+'/?late=1',{type:'svg',errorCorrectionLevel:'M',margin:3,width:400});res.writeHead(200,{...baseHeaders(),'Content-Type':'image/svg+xml; charset=utf-8','Content-Security-Policy':"default-src 'none'; img-src 'self'"});return res.end(svg)}
  if(uri.pathname.startsWith('/api/')){if(!['GET','POST'].includes(req.method))throw C.err(405,'method_not_allowed');const result=await api(req,uri,p,res,cfg);
   answer(res,200,result);
   // Transaction completed before api() returns. Send asynchronously only after 200 response.
   // Invalid/unauthorized writes never trigger. Never fail the committed save for a Push outage.
   if(PushImmediate.isMutation(req.method,uri.pathname))try{immediate.trigger(uri.pathname,cfg.env)}catch{}
   return;
  }
 return await staticFile(req,res,uri,cfg);
 }catch(e){const x=D.sqlError(e);if(x.status===500)console.error('RD_REBUILD_ERROR_CATEGORY',e.code&&/^[A-Z_]+$/.test(e.code)?e.code:'internal_error');return answer(res,x.status||500,{ok:false,error:x.code||'server_error'})}
}
async function start(env=process.env){const cfg=config(env);const p=D.pool(env);try{
 const {SHA}=require('../scripts/schema.cjs');
 const state=await D.one(p,"SELECT setting_value FROM app_settings WHERE setting_key='schema_sha256'");
 if(state?.setting_value!==SHA)throw Error('schema_not_verified');
 const state2=await D.one(p,"SELECT setting_value FROM app_settings WHERE setting_key='phase2_staff_monitor_v1'");
 if(state2?.setting_value!=='complete')throw Error('phase2_migration_required');
 const schema=await require('../scripts/schema.cjs').verify(p);
 if(!schema.phase2_migration)throw Error('phase2_schema_not_verified');
 if(!schema.phase2d_migration)throw Error('phase2d_push_receipts_required');
 const room=await D.one(p,'SELECT COUNT(*) AS n FROM classrooms');
 if(Number(room?.n)!==48)throw Error('school_catalog_incomplete');
 const server=http.createServer((req,res)=>void handle(req,res,{p,cfg}));const port=Number(env.PORT||3000);if(!Number.isInteger(port)||port<1||port>65535)throw Error('invalid_port');server.listen(port,()=>console.log('RD CONNECT REBUILD LAB SERVER — NOT PRODUCTION RELEASE'));server.on('close',()=>void p.end());return server}catch(e){await p.end();throw e}}
if(require.main===module)start().catch(e=>{console.error('RD_REBUILD_START_STOPPED',/^[a-z_]+$/.test(e.message)?e.message:'configuration_or_database');process.exitCode=1});
module.exports={config,answer,reqBody,cookie,normalized,activeAccount,csrf,handle,start};

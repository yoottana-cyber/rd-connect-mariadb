'use strict';
// Clean-room RD CONNECT Node.js + MariaDB, independent of legacy Worker/SQLite.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs'),A=require('./admin.cjs'),O=require('./operations.cjs');
const V=require('./advisor-center.cjs');
const LegacyPreview=require('./legacy-preview.cjs');
const LiveUI=require('./legacy-live-ui.cjs');
const LegacyPeriod=require('./legacy-period-lab.cjs');
const LegacyPeriodAttendance=require('./legacy-period-attendance.cjs');
const LegacyRead=require('./legacy-read-features.cjs');
const LegacyScore=require('./legacy-score-bulk.cjs');
const LegacyAdjust=require('./legacy-adjustment-lab.cjs');
const LegacyPolicy=require('./legacy-score-policy-lab.cjs');
const LegacyPortal=require('./legacy-portal-lab.cjs');
const LegacyAdmin=require('./legacy-admin-lab.cjs');
const LegacyImport=require('./legacy-unified-import-live.cjs');
const LegacyStudents=require('./legacy-student-management.cjs');
const LegacyAffairs=require('./legacy-affairs-live.cjs');
const LegacyCases=require('./legacy-affairs-cases-live.cjs');
const LegacyAffairsReport=require('./legacy-affairs-report-live.cjs');
const LegacyMenus=require('./legacy-menu-repairs-live.cjs');
const LegacyLate=require('./legacy-late-qr-live.cjs');
const LegacyAdvisorAlerts=require('./legacy-advisor-alerts-live.cjs');
const LegacyPortalAdmin=require('./legacy-portal-admin-live.cjs');
const LegacySchoolSettings=require('./legacy-school-settings-live.cjs');
const LegacyNotificationPolicy=require('./legacy-notification-policy-live.cjs');
const PushDevices=require('./legacy-push-devices-live.cjs');
const LegacyTermSnapshots=require('./legacy-term-snapshots-live.cjs');
const LegacyStudentMessages=require('./legacy-student-messages-live.cjs');
const LegacyConduct=require('./legacy-conduct-policy-live.cjs');
const PushDelivery=require('./legacy-push-delivery-live.cjs');
const WebRelease=require('./web-release.cjs');
const StudentPhotos=require('./rd-care-student-photos.cjs');
const ROOT=path.resolve(__dirname,'../public');
const MIMES={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.png':'image/png','.ttf':'font/ttf'};
const operationMode=env=>env.RD_OPERATION_MODE==='live'?'live':'lab';
function writeEnabled(cfg,feature){
 if(operationMode(cfg.env)==='live')return true;
 const flags={daily:'RD_LEGACY_DAILY_WRITE_LAB',period:'RD_LEGACY_PERIOD_WRITE_LAB',
  timetable:'RD_LEGACY_TIMETABLE_WRITE_LAB',admin:'RD_LEGACY_ADMIN_WRITE_LAB',
  score:'RD_LEGACY_SCORE_WRITE_LAB',adjust:'RD_LEGACY_ADJUST_WRITE_LAB'};
 if(!Object.hasOwn(flags,feature))throw Error('unknown_write_feature');
 return cfg.env[flags[feature]]==='1';
}
function config(env=process.env){
 const url=new URL(env.RD_PUBLIC_ORIGIN||'');if(url.protocol!=='https:'||url.pathname!=='/'||url.username||url.password||url.search||url.hash)throw Error('https_origin_required');
 if(!env.RD_APP_SECRET||env.RD_APP_SECRET.length<48)throw Error('long_app_secret_required');
 if(!['lab','live'].includes(env.RD_OPERATION_MODE||'lab'))throw Error('invalid_operation_mode');
 // Use the existing dedicated rebuild MariaDB database; never point at the incompatible 63-table schema.
 if(!env.RD_DB_NAME?.endsWith('_lab')||env.RD_DB_NAME==='ratsadaa_connect_lab')throw Error('new_lab_database_required');
 const mount=env.RD_APP_MOUNT||'/';if(!/^\/[a-z0-9/-]*$/.test(mount)||mount.includes('..')||mount.includes('//')||(mount!=='/'&&mount.endsWith('/')))throw Error('invalid_app_mount');
 return {origin:url.origin,mount,publicUrl:url.origin+(mount==='/'?'':mount),env};
}
const answer=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'none'"});res.end(JSON.stringify(value))};
const reqBody=async (req,maxBytes=512000)=>{if(!/^application\/json(?:;|$)/i.test(String(req.headers['content-type']||'')))throw C.err(415,'json_required');const n=Number(req.headers['content-length']||0);if(n>maxBytes)throw C.err(413,'request_too_large');let size=0;const chunks=[];for await(const chunk of req){const bytes=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);size+=bytes.length;if(size>maxBytes)throw C.err(413,'request_too_large');chunks.push(bytes)}try{const v=JSON.parse(Buffer.concat(chunks,size).toString('utf8'));if(!v||Array.isArray(v)||typeof v!=='object')throw Error();return v}catch{throw C.err(400,'invalid_json')}};
const cookie=(req)=>String(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('rd_session='))?.slice(11)||null;
const cookiePath=cfg=>cfg.mount==='/'?'/':cfg.mount;
const baseHeaders=()=>({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"});
const normalized=(url,mount)=>{const u=new URL(url,'https://internal.invalid');if(!u.pathname.startsWith('/')||u.pathname.includes('\\')||/%2f|%5c|%00|%2e/i.test(u.pathname)||u.pathname.split('/').some(x=>x==='..'||x==='.')||u.username||u.password)throw C.err(400,'invalid_path');if(mount==='/')return u;const p=u.pathname===mount?'/':u.pathname.startsWith(mount+'/')?u.pathname.slice(mount.length):null;if(p===null)throw C.err(404,'not_found');return new URL(p+u.search,'https://internal.invalid')};
async function staticFile(req,res,uri,cfg){
 if(uri.pathname==='/original-ui'||uri.pathname.startsWith('/original-ui/'))
  return LegacyPreview.preview(req,res,uri,cfg,baseHeaders,answer);
 // The already-enabled LAB branch now uses the exact original frontend as its DEFAULT
 // application shell, not the clean-room placeholder public/index.html.
 // API routing is handled before staticFile; this never bypasses cookie/CSRF authorization.
 if(cfg.env.RD_LEGACY_UI_PREVIEW==='1'&&cfg.env.RD_LEGACY_AUTH_PREVIEW==='1'){
  if(!['GET','HEAD'].includes(req.method))return answer(res,405,{ok:false,error:'method_not_allowed'});
  const requestUrl=new URL(req.url,'https://internal.invalid');
  // Preserve relative CSS/module URLs when the school mount URL has no trailing slash.
  if(cfg.mount!=='/'&&requestUrl.pathname===cfg.mount){
   res.writeHead(308,{...baseHeaders(),Location:cfg.mount+'/'+requestUrl.search,'Cache-Control':'no-store'});
   res.end();return true;
  }
  // Serve a non-caching worker script: never activate the old SQLite/Worker shell cache
  // at the new MariaDB app's root scope (even on browsers with a prior PWA install).
  if(uri.pathname==='/sw.js'){
   const file=path.join(ROOT,'sw.js');
   // Vary worker bytes with each release so installed PWAs see an update prompt.
   const data=Buffer.concat([fs.readFileSync(file),Buffer.from('\n/* RD_CARE_BUILD '+WebRelease.version+' */\n')]);
   res.writeHead(200,{...baseHeaders(),'Content-Type':'application/javascript; charset=utf-8',
    'Cache-Control':'no-store','Content-Length':data.length});
   res.end(req.method==='HEAD'?undefined:data);return true;
  }
  const legacyUri={...uri,pathname:'/original-ui'+(uri.pathname==='/'?'/':uri.pathname)};
  return LegacyPreview.preview(req,res,legacyUri,cfg,baseHeaders,answer);
 }
 if(!['GET','HEAD'].includes(req.method))return answer(res,405,{ok:false,error:'method_not_allowed'});
 const names={'/':'index.html','/index.html':'index.html','/app.js':'app.js','/style.css':'style.css','/font.css':'font.css','/rd-care-thsarabun.css':'rd-care-thsarabun.css','/fonts/THSarabunPSK-regular.ttf':'fonts/THSarabunPSK-regular.ttf','/fonts/THSarabunPSK-bold.ttf':'fonts/THSarabunPSK-bold.ttf','/fonts/THSarabunPSK-italic.ttf':'fonts/THSarabunPSK-italic.ttf','/fonts/THSarabunPSK-bold-italic.ttf':'fonts/THSarabunPSK-bold-italic.ttf','/parity.js':'parity.js','/advisor-center.js':'advisor-center.js','/manifest.webmanifest':'manifest.webmanifest','/sw.js':'sw.js','/brand.png':'brand.png'};
 const name=names[uri.pathname];if(!name)return answer(res,404,{ok:false,error:'not_found'});
 const filename=path.join(ROOT,name);
 let data=fs.readFileSync(filename);
 if(operationMode(cfg.env)==='live'&&['app.js','parity.js'].includes(name))
  data=Buffer.from(LiveUI.cleanFallbackUi(name,data.toString('utf8')));
 res.writeHead(200,{...baseHeaders(),'Content-Type':MIMES[path.extname(filename)],'Content-Length':data.length});
 res.end(req.method==='HEAD'?undefined:data);
}
async function activeAccount(db,req){const raw=cookie(req);if(!raw||!/^[0-9a-f]{64}$/.test(raw))throw C.err(401,'login_required');const current=await D.one(db,`SELECT a.id,a.username,a.display_name,a.role,s.csrf_hash FROM sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires_at>UTC_TIMESTAMP() AND a.active=1`,[C.sha(raw)]);if(!current)throw C.err(401,'session_expired');return current}
async function signIn(p,req,res,cfg,body,requiredRole=null){
 const uname=String(body.username||'').trim().toLowerCase();if(!/^[a-z0-9._-]{3,80}$/.test(uname)||typeof body.password!=='string'||body.password.length>128)throw C.err(400,'invalid_login');
 const db=await p.getConnection();try{
 const attempt=await D.one(db,'SELECT failures,locked_until FROM login_attempts WHERE username=?',[uname]);if(attempt?.locked_until&&new Date(attempt.locked_until).getTime()>Date.now())throw C.err(429,'login_temporarily_locked');
 const a=await D.one(db,'SELECT id,username,display_name,role,password_salt,password_hash FROM accounts WHERE username=? AND active=1',[uname]);
 // Timing equalization for absent accounts; no difference visible to requester.
 const scrypt=crypto.scrypt;const salt=a?.password_salt||crypto.randomBytes(16).toString('hex');const computed=await new Promise((resolve,reject)=>scrypt(body.password,Buffer.from(salt,'hex'),64,{N:16384,r:8,p:1},(e,x)=>e?reject(e):resolve(x)));
 const expected=a?Buffer.from(a.password_hash,'hex'):Buffer.alloc(64);const valid=!!a&&expected.length===computed.length&&crypto.timingSafeEqual(computed,expected);
 if(valid&&requiredRole&&a.role!==requiredRole)throw C.err(401,'invalid_credentials');
 if(!valid){await db.execute('INSERT INTO login_attempts(username,failures,locked_until) VALUES(?,1,NULL) ON DUPLICATE KEY UPDATE failures=failures+1,locked_until=IF(failures>=4,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 15 MINUTE),locked_until)',[uname]);throw C.err(401,'invalid_credentials')}
 await db.execute('DELETE FROM login_attempts WHERE username=?',[uname]);const raw=C.token(),csrf=crypto.createHmac('sha256',cfg.env.RD_APP_SECRET).update(raw).digest('hex');const remember=body.remember===true;const duration=remember?30*86400:8*3600;
 await db.execute('INSERT INTO sessions(token_hash,account_id,csrf_hash,expires_at) VALUES(?,?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL ? SECOND))',[C.sha(raw),a.id,C.sha(csrf),duration]);
 res.setHeader('Set-Cookie',`rd_session=${raw}; HttpOnly; Secure; SameSite=Lax; Path=${cookiePath(cfg)}; Max-Age=${duration}`);
 return {ok:true,account:{id:a.id,username:a.username,display_name:a.display_name,role:a.role},csrf};
 }finally{db.release()}}
function csrf(req,u){const provided=req.headers['x-rd-csrf'];if(typeof provided!=='string'||!(/^[0-9a-f]{64}$/.test(provided))||C.sha(provided)!==u.csrf_hash)throw C.err(403,'csrf_required')}
async function api(req,uri,p,res,cfg){
 if(uri.pathname==='/api/health'&&req.method==='GET')return {ok:true,service:'RD CONNECT REBUILD',operational_mode:operationMode(cfg.env),production_ready:false};
 if(uri.pathname==='/api/app-version'&&req.method==='GET')return {version:WebRelease.version};
 if(uri.pathname==='/api/ui/theme'&&req.method==='GET'){
  // Only a fixed palette name. Safe to read before Login for consistent staff,
  // guardian and student pages; never disclose system settings or sessions.
  return require('./rd-care-theme-preferences.cjs').read(p);
 }

 if(uri.pathname==='/api/ui-build'&&req.method==='GET'){
  // Report the actual LIVE portal composition, not merely file presence.
  // A partial WinSCP upload must never claim active V3 without its renderer.
  const active=cfg.env.RD_OPERATION_MODE==='live'&&
   cfg.env.RD_LEGACY_UI_PREVIEW==='1'&&cfg.env.RD_LEGACY_AUTH_PREVIEW==='1';
  const ui=active?require('./rd-care-student-ui-runtime-check.cjs').inspectRuntime():
   {student_dashboard:'inactive',student_dashboard_rendered:false,
    guardian_dashboard:'inactive',guardian_dashboard_rendered:false,
    portal_ui_status:'live_portal_not_enabled'};
  return {ok:true,version:WebRelease.version,...ui,
   semester_ui:'20261113-v3',student_dashboard_ui:'Student Dashboard V3'};
 }
 if(uri.pathname==='/api/auth/login'&&req.method==='POST')return signIn(p,req,res,cfg,await reqBody(req));
 if(uri.pathname==='/api/portal/auth/login'&&req.method==='POST'){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1')throw C.err(404,'unknown_api');
  const b=await reqBody(req);
  if(!['student','guardian'].includes(b.role))throw C.err(400,'invalid_portal_role');
  return signIn(p,req,res,cfg,b,b.role);
 }
 const db=await p.getConnection();try{
 const u=await activeAccount(db,req);if(req.method==='POST')csrf(req,u);
 const schoolGate=uri.pathname.match(/^\/api\/school-gate\/(report|reviews|resolve|lookup|manual-arrive|status|match|arrive|camera-status|camera-frame)$/);
 if(schoolGate&&req.method==='POST')return require('./rd-school-gate.cjs').handle(db,u,cfg.env,schoolGate[1],await reqBody(req,32000));
 const gateCamera=uri.pathname.match(/^\/api\/daily-face\/(camera-status|camera-frame)$/);
 if(gateCamera&&req.method==='POST')
  return require('./rd-hikvision.cjs').handle(db,u,cfg.env,gateCamera[1],await reqBody(req,2048));
 const dailyFace=uri.pathname.match(/^\/api\/daily-face\/(status|register|remove|match)$/);
 if(dailyFace&&req.method==='POST')
  return require('./rd-face-daily-store.cjs').handle(db,u,cfg.env,dailyFace[1],await reqBody(req,100000));
 // Separate biometric enrollment feature: ADMIN ONLY, explicit opt-in,
 // authenticated HttpOnly session and the existing CSRF protection.
 if(uri.pathname.startsWith('/api/face-enrollment/')){
  const F=require('./rd-care-face-enrollment.cjs');
  if(req.method==='GET'&&uri.pathname==='/api/face-enrollment/status')
   return F.status(db,u,cfg.env,uri.searchParams.get('student_id'));
  if(req.method==='POST'&&uri.pathname==='/api/face-enrollment/register')
   return F.register(db,u,await reqBody(req,400000),cfg.env);
  if(req.method==='GET'&&uri.pathname==='/api/face-enrollment/preview')
   return F.preview(db,u,cfg.env,uri.searchParams.get('student_id'));
  if(req.method==='POST'&&uri.pathname==='/api/face-enrollment/approve')
   return F.approve(db,u,await reqBody(req),cfg.env);
  if(req.method==='POST'&&uri.pathname==='/api/face-enrollment/revoke')
   return F.revoke(db,u,await reqBody(req),cfg.env);
  throw C.err(404,'unknown_api');
 }
 // Opt-in read-only facial candidate matching, and explicit Admin-only descriptor enrollment.
 // Does NOT write attendance, late records, push, or identify anyone to non-admin users.
 if(uri.pathname.startsWith('/api/face-recognition/')){
  const R=require('./rd-care-face-recognition.cjs');
  if(req.method==='GET'&&uri.pathname==='/api/face-recognition/status')
   return R.status(db,u,cfg.env,uri.searchParams.get('student_id'));
  if(req.method==='POST'&&uri.pathname==='/api/face-recognition/reference')
   return R.reference(db,u,cfg.env,await reqBody(req,12000));
  if(req.method==='POST'&&uri.pathname==='/api/face-recognition/register-ready')
   return R.registerReady(db,u,await reqBody(req,400000),cfg.env);
  if(req.method==='POST'&&uri.pathname==='/api/face-recognition/enroll')
   return R.enroll(db,u,await reqBody(req,160000),cfg.env);
  if(req.method==='POST'&&uri.pathname==='/api/face-recognition/match-batch')
   return R.matchBatch(db,u,await reqBody(req,400000),cfg.env);
  if(req.method==='POST'&&uri.pathname==='/api/face-recognition/match')
   return R.match(db,u,await reqBody(req,160000),cfg.env);
  if(req.method==='POST'&&uri.pathname==='/api/face-recognition/revoke')
   return R.revoke(db,u,await reqBody(req,12000));
  throw C.err(404,'unknown_api');
 }
 // Authenticated read-only truancy report: database verifies both schoolwide
 // personnel duties and classroom-adviser membership for every request.
 if(uri.pathname==='/api/legacy-preview/truancy-report/count'&&req.method==='GET')
  return require('./rd-care-truancy-report.cjs').count(db,u);
 if(uri.pathname==='/api/legacy-preview/truancy-report/access'&&req.method==='GET')
  return require('./rd-care-truancy-report.cjs').access(db,u);
 if(uri.pathname==='/api/legacy-preview/truancy-report'&&req.method==='GET')
  return require('./rd-care-truancy-report.cjs').report(db,u,Object.fromEntries(uri.searchParams));
 // Explicitly authorized executive aggregates. Grant changes are Admin-only
 // and retain the existing HttpOnly cookie + CSRF + audit-log protections.
 if(uri.pathname.startsWith('/api/legacy-preview/executive/')){
  const Exec=require('./rd-care-executive-dashboard.cjs');
  if(req.method==='GET'&&uri.pathname==='/api/legacy-preview/executive/access')
   return Exec.access(db,u);
  if(req.method==='GET'&&uri.pathname==='/api/legacy-preview/executive/overview')
   return Exec.overview(db,u,Object.fromEntries(uri.searchParams));
  if(req.method==='GET'&&uri.pathname==='/api/legacy-preview/executive/viewers')
   return Exec.viewers(db,u);
  if(req.method==='POST'&&uri.pathname==='/api/legacy-preview/executive/grant')
   return Exec.grant(db,u,await reqBody(req));
  throw C.err(404,'unknown_api');
 }

 // DMC student history: independent private module. Every endpoint is after
 // cookie authentication; all POSTs also pass the existing CSRF verifier.
 if(uri.pathname.startsWith('/api/student-history/')){
  const Dmc=require('./rd-care-dmc-history.cjs');
  if(req.method==='GET'&&uri.pathname==='/api/student-history/status')
   return Dmc.status(db,u);
  if(req.method==='GET'&&uri.pathname==='/api/student-history/search')
   return Dmc.search(db,u,uri.searchParams.get('q'));
  if(req.method==='GET'&&uri.pathname==='/api/student-history/classrooms')
   return Dmc.classrooms(db,u);
  if(req.method==='GET'&&uri.pathname==='/api/student-history/roster')
   return Dmc.roster(db,u,uri.searchParams.get('classroom_id'));
  if(req.method==='GET'&&uri.pathname==='/api/student-history/profile')
   return Dmc.lookup(db,u,uri.searchParams.get('student_no'),cfg.env);
  if(req.method==='GET'&&uri.pathname==='/api/student-history/overview')
   return require('./rd-care-student-overview.cjs').overview(db,u,uri.searchParams.get('student_no'));
  if(req.method==='POST'&&uri.pathname==='/api/student-history/install')
   return Dmc.install(db,u);
  if(req.method==='POST'&&uri.pathname==='/api/student-history/preview')
   return Dmc.preview(db,u,await reqBody(req));
  // Legacy direct import would overwrite DMC history without snapshots.
  // Require the new compare -> approve -> apply protocol.
  if(req.method==='POST'&&uri.pathname==='/api/student-history/import')
   throw C.err(409,'dmc_use_verified_import');
  if(uri.pathname.startsWith('/api/student-history/revision-')||
     ['/api/student-history/compare','/api/student-history/begin',
      '/api/student-history/apply','/api/student-history/finish',
      '/api/student-history/runs','/api/student-history/changes',
      '/api/student-history/restore'].includes(uri.pathname)){
   const Update=require('./rd-care-dmc-updates.cjs');
   if(req.method==='GET'&&uri.pathname==='/api/student-history/revision-status')
    return Update.status(db,u);
   if(req.method==='GET'&&uri.pathname==='/api/student-history/runs')
    return Update.runs(db,u);
   if(req.method==='GET'&&uri.pathname==='/api/student-history/changes')
    return Update.changes(db,u,uri.searchParams.get('student_no'));
   if(req.method==='POST'&&uri.pathname==='/api/student-history/revision-install')
    return Update.install(db,u);
   if(req.method==='POST'&&uri.pathname==='/api/student-history/compare')
    return Update.compare(db,u,await reqBody(req),cfg.env);
   if(req.method==='POST'&&uri.pathname==='/api/student-history/begin')
    return Update.begin(db,u,await reqBody(req));
   if(req.method==='POST'&&uri.pathname==='/api/student-history/apply')
    return Update.apply(p,u,await reqBody(req),cfg.env);
   if(req.method==='POST'&&uri.pathname==='/api/student-history/finish')
    return Update.finish(db,u,(await reqBody(req)).run_id);
   if(req.method==='POST'&&uri.pathname==='/api/student-history/restore')
    return Update.restore(p,u,await reqBody(req));
  }
  throw C.err(404,'unknown_api');
 }

 // School-wide attendance report: staff-only, read-only.
 // This is separate from attendance write authorization and never grants
 // permission to edit another teacher's classroom registers.
 if(req.method==='GET'&&uri.pathname.startsWith('/api/attendance-report/')){
  const Report=require('./rd-care-attendance-visual-report.cjs');
  if(uri.pathname==='/api/attendance-report/classrooms')
   return Report.classrooms(db,u);
  if(uri.pathname==='/api/attendance-report/daily')
   return Report.daily(db,u,uri.searchParams.get('date'));
  if(uri.pathname==='/api/attendance-report/monthly')
   return Report.monthly(db,u,uri.searchParams.get('classroom_id'),
    uri.searchParams.get('year'),uri.searchParams.get('month'));
  throw C.err(404,'unknown_api');
 }
 // Dedicated student photo API: admins and current classroom advisors only.
 // These routes are past the session gate; POST also passes the CSRF gate.
 if(uri.pathname==='/api/student-photos/rooms'&&req.method==='GET')
  return StudentPhotos.rooms(db,u);
 if(uri.pathname==='/api/student-photos/visible'&&req.method==='GET')
  return StudentPhotos.visible(db,u,uri.searchParams.get('ids'),cfg.env);
 if(uri.pathname==='/api/student-photos/roster'&&req.method==='GET')
  return StudentPhotos.roster(db,u,uri.searchParams.get('classroom_id'),cfg.env);
 const photoAction=uri.pathname.match(/^\/api\/student-photos\/([1-9]\d*)(?:\/(delete))?$/);
 if(photoAction&&req.method==='POST'){
  if(operationMode(cfg.env)!=='live')throw C.err(403,'student_photo_live_only');
  const body=await reqBody(req,photoAction[2]?512000:1100000);
  return photoAction[2]?StudentPhotos.remove(db,u,photoAction[1],body,cfg.env):
   StudentPhotos.write(db,u,photoAction[1],body,cfg.env);
 }
 if(uri.pathname==='/api/me'&&req.method==='GET')return {ok:true,account:{id:u.id,username:u.username,display_name:u.display_name,role:u.role},csrf:crypto.createHmac('sha256',cfg.env.RD_APP_SECRET).update(cookie(req)).digest('hex')};
 if(cfg.env.RD_LEGACY_UI_PREVIEW==='1'&&cfg.env.RD_LEGACY_AUTH_PREVIEW==='1'){
  // Original PWA clients renew only sessions created with "remember me".
  // This does not grant a 30-day cookie to normal 8-hour logins.
  const portalRenew=uri.pathname==='/api/portal/auth/keep-alive';
  const staffRenew=uri.pathname==='/api/auth/keep-alive';
  if(req.method==='POST'&&(portalRenew||staffRenew)){
   if(portalRenew)LegacyPortal.portal(u);else S.staff(u);
   const [changed]=await db.execute(`UPDATE sessions
     SET expires_at=DATE_ADD(UTC_TIMESTAMP(),INTERVAL 30 DAY)
     WHERE token_hash=? AND expires_at>UTC_TIMESTAMP()
     AND TIMESTAMPDIFF(SECOND,created_at,expires_at)>86400`,
     [C.sha(cookie(req))]);
   if(Number(changed.affectedRows)!==1)
    throw C.err(409,'session_not_remembered');
   const expiresIn=30*86400;
   res.setHeader('Set-Cookie',
    `rd_session=${cookie(req)}; HttpOnly; Secure; SameSite=Lax; Path=${cookiePath(cfg)}; Max-Age=${expiresIn}`);
   return {ok:true,expires_in:expiresIn};
  }
  if(uri.pathname==='/api/portal/auth/me'&&req.method==='GET'){
   LegacyPortal.portal(u);
   return {ok:true,account:{id:u.id,username:u.username,display_name:u.display_name,role:u.role,must_change_password:false},
    csrf:crypto.createHmac('sha256',cfg.env.RD_APP_SECRET).update(cookie(req)).digest('hex')};
  }
  if(uri.pathname==='/api/portal/children'&&req.method==='GET')return LegacyPortal.children(db,u);
  if(uri.pathname==='/api/portal/records'&&req.method==='GET')
   return LegacyPortal.records(db,u,uri.searchParams.get('student_id'),uri.searchParams.get('from'),uri.searchParams.get('to'));
  if(uri.pathname==='/api/portal/student-dashboard/scopes'&&req.method==='GET')
   return require('./rd-care-student-dashboard-v3.cjs').scopes(db,u,uri.searchParams.get('student_id'));
  if(uri.pathname==='/api/portal/student-dashboard/summary'&&req.method==='GET')
   return require('./rd-care-student-dashboard-v3.cjs').summary(db,u,uri.searchParams.get('student_id'),{
    scope:uri.searchParams.get('scope')||'current',
    academic_year:uri.searchParams.get('academic_year'),
    semester:uri.searchParams.get('semester'),
    range_mode:uri.searchParams.get('range_mode')||'full',
    from:uri.searchParams.get('from'),to:uri.searchParams.get('to')
   });
  if(uri.pathname==='/api/portal/semester-summary'&&req.method==='GET')
   return require('./rd-care-semester-overview.cjs').summary(db,u,uri.searchParams.get('student_id'),uri.searchParams.get('scope')||'current');
  if(uri.pathname==='/api/portal/all-time'&&req.method==='GET')
   return require('./rd-care-portal-alltime.cjs').overview(db,u,uri.searchParams.get('student_id'));
  if(uri.pathname==='/api/portal/term-scores'&&req.method==='GET')
   return require('./rd-care-portal-term-scores.cjs').current(db,u,uri.searchParams.get('student_id'));
  if(uri.pathname==='/api/portal/truancy'&&req.method==='GET')
   return LegacyPortal.guardianTruancy(db,u,uri.searchParams.get('from'),uri.searchParams.get('to'));
 }

 if((uri.pathname==='/api/auth/logout'||(cfg.env.RD_LEGACY_UI_PREVIEW==='1'&&cfg.env.RD_LEGACY_AUTH_PREVIEW==='1'&&uri.pathname==='/api/portal/auth/logout'))&&req.method==='POST'){
  if(uri.pathname.startsWith('/api/portal/'))LegacyPortal.portal(u);await db.execute('DELETE FROM sessions WHERE token_hash=?',[C.sha(cookie(req))]);res.setHeader('Set-Cookie',`rd_session=; HttpOnly; Secure; SameSite=Lax; Path=${cookiePath(cfg)}; Max-Age=0`);return {ok:true}}
 if(uri.pathname==='/api/auth/change-password'&&req.method==='POST'){const b=await reqBody(req);if(typeof b.new_password!=='string'||b.new_password.length<8||b.new_password.length>128)throw C.err(400,'password_minimum_8');const a=await D.one(db,'SELECT password_salt,password_hash FROM accounts WHERE id=?',[u.id]);if(!C.verifyPassword(b.current_password,a.password_salt,a.password_hash))throw C.err(403,'incorrect_password');const h=C.freshPassword(b.new_password);await db.execute('UPDATE accounts SET password_salt=?,password_hash=? WHERE id=?',[h.salt,h.hash,u.id]);await db.execute('DELETE FROM sessions WHERE account_id=?',[u.id]);res.setHeader('Set-Cookie',`rd_session=; HttpOnly; Secure; SameSite=Lax; Path=${cookiePath(cfg)}; Max-Age=0`);return {ok:true}}
 if(cfg.env.RD_LEGACY_UI_PREVIEW==='1'&&cfg.env.RD_LEGACY_AUTH_PREVIEW==='1'&&uri.pathname==='/api/legacy-preview/advisor-rooms'&&req.method==='GET'){
  // LAB-only, authenticated read query. Never expose unassigned homerooms to teachers/affairs.
  S.staff(u);
  const selectedDate=C.ymd(uri.searchParams.get('date')||C.bkkNow().day);
  return {items:await D.rows(db,`SELECT c.id,c.label,COUNT(s.id) AS students,COUNT(d.id) AS checked
   FROM classroom_advisors a
   JOIN classrooms c ON c.id=a.classroom_id AND c.active=1
   LEFT JOIN students s ON s.classroom_id=c.id AND s.active=1
   LEFT JOIN daily_attendance d ON d.student_id=s.id AND d.school_date=?
   WHERE a.teacher_id=?
   GROUP BY c.id,c.label,c.grade,c.room ORDER BY c.grade,c.room`,[selectedDate,u.id])};
 }
 // Explicit LAB-only legacy daily attendance bridge. Default DENY; no effect on other routes.
 if(uri.pathname==='/api/legacy-preview/attendance/daily'&&req.method==='POST'){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1'||
     !writeEnabled(cfg,'daily'))throw C.err(403,'lab_daily_write_disabled');
  S.staff(u);
  const body=await reqBody(req);
  if(body.kind!=='daily'||body.timetable_id!=null||
     (body.date!==C.bkkNow().day&&operationMode(cfg.env)!=='live')||
      !Number.isSafeInteger(Number(body.classroom_id))||
     !Array.isArray(body.entries)||body.entries.length<1||body.entries.length>120||
     Object.hasOwn(body,'teaching_note'))throw C.err(400,'invalid_lab_daily_attendance');
  const roomId=C.id(body.classroom_id);
  S.dateWindow(body.date); // Reject >14-day corrections before reading any school roster.
  // Staff may write only their actual homeroom, not merely a subject class.
  await S.teacherRoom(db,u,roomId,'daily');
  const roster=body.date===C.bkkNow().day?
    await S.students(db,u,roomId):
    (await require('./legacy-historical-live.cjs').historicalRoster(db,u,roomId,S.dateWindow(body.date))).items;
  const ids=new Set(roster.map(x=>String(x.id))),provided=new Set();
  if(body.entries.length!==roster.length)throw C.err(409,'stale_lab_daily_roster');
  for(const entry of body.entries){
   if(!entry||typeof entry!=='object'||!C.ATTENDANCE.includes(entry.status))throw C.err(400,'invalid_status');
   const studentId=String(C.id(entry.student_id));
   if(!ids.has(studentId)||provided.has(studentId))throw C.err(409,'stale_lab_daily_roster');
   provided.add(studentId);
  }
  const result=await S.dailyWrite(p,u,{
   classroom_id:roomId,school_date:body.date,
   entries:body.entries.map(x=>({student_id:C.id(x.student_id),status:x.status,...(Object.hasOwn(x,'expected_status')?{expected_status:x.expected_status}:{})}))
  });
  return {ok:true,saved:result.count,lab_only:true};
 }
 if(cfg.env.RD_LEGACY_UI_PREVIEW==='1'&&cfg.env.RD_LEGACY_AUTH_PREVIEW==='1'&&
     uri.pathname==='/api/legacy-preview/period-week-status'&&req.method==='GET')
  return LegacyPeriod.weekStatus(db,u,uri.searchParams.get('start'));
 if(cfg.env.RD_LEGACY_UI_PREVIEW==='1'&&cfg.env.RD_LEGACY_AUTH_PREVIEW==='1'&&
     uri.pathname==='/api/legacy-preview/period-clock'&&req.method==='GET')
  return LegacyPeriod.clock(db,u);
 // The original period-center "Report" tab must use a real teacher-owned,
 // read-only MariaDB report. No timetable changes or attendance writes.
 if(cfg.env.RD_LEGACY_UI_PREVIEW==='1'&&cfg.env.RD_LEGACY_AUTH_PREVIEW==='1'&&
     uri.pathname==='/api/legacy-preview/period-report'&&req.method==='GET')
  return require('./legacy-period-report-live.cjs').report(db,u,
   uri.searchParams.get('from'),uri.searchParams.get('to'),
   uri.searchParams.get('timetable_id'),uri.searchParams.get('page'));
 // Exact legacy timetable editor: teacher-owned records only, LAB preview only.
 if(cfg.env.RD_LEGACY_UI_PREVIEW==='1'&&cfg.env.RD_LEGACY_AUTH_PREVIEW==='1'&&
    uri.pathname==='/api/legacy-preview/classrooms/catalog'&&req.method==='GET'){
  S.staff(u);
  return {items:await D.rows(db,'SELECT id,grade,room,label FROM classrooms WHERE active=1 ORDER BY grade,room')};
 }
 // Schoolwide selection is allowed for behavior/merit; unlike attendance,
 // this handler cannot update a student's attendance or expose portal accounts.
 if(cfg.env.RD_LEGACY_UI_PREVIEW==='1'&&cfg.env.RD_LEGACY_AUTH_PREVIEW==='1'&&
    uri.pathname==='/api/legacy-preview/score/roster'&&req.method==='GET')
  return {items:await S.scoreRoster(db,u,uri.searchParams.get('classroom_id'))};
 const legacyEdit=uri.pathname.match(/^\/api\/legacy-preview\/my-timetable\/(\d+)\/(update|archive)$/);
 if(req.method==='POST'&&(uri.pathname==='/api/legacy-preview/my-timetable'||legacyEdit)){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1'||
     !writeEnabled(cfg,'timetable'))throw C.err(403,'lab_timetable_write_disabled');
  if(!['teacher','affairs'].includes(u.role))throw C.err(403,'teacher_account_required');
  // The existing schedule service enforces teacher ownership, conflicts and history.
  const body=await reqBody(req);
  if(!body||typeof body!=='object'||Array.isArray(body))
   throw C.err(400,'invalid_lab_timetable_input');
  if(legacyEdit&&legacyEdit[2]==='archive'){
   if(Object.keys(body).some(k=>k!=='expected'))
    throw C.err(400,'invalid_lab_timetable_input');
   return S.scheduleWrite(p,u,{},C.id(legacyEdit[1]),true,body.expected);
  }
  if(Object.keys(body).some(k=>!['classroom_id','day_of_week','period_start','period_end','subject_code','subject','expected'].includes(k))||
     (!legacyEdit&&Object.hasOwn(body,'expected')))
   throw C.err(400,'invalid_lab_timetable_input');
  const {expected,...fields}=body;
  const input=C.schedule({...fields,teacher_id:u.id});
  return S.scheduleWrite(p,u,input,legacyEdit?C.id(legacyEdit[1]):undefined,false,expected);
 }

 // A notification link resolves a real row only for the signed-in account.
 // Neither an opaque Push notification ID nor a URL parameter grants access.
 if(cfg.env.RD_LEGACY_UI_PREVIEW==='1'&&cfg.env.RD_LEGACY_AUTH_PREVIEW==='1'&&
    req.method==='GET'&&[
     '/api/legacy-preview/push/target',
     '/api/legacy-preview/portal/push/target',
     '/api/legacy-preview/portal/student-push/target'
    ].includes(uri.pathname)){
  // Optional module: incomplete deployments cannot bring down Login/Passenger.
  const PushTarget=require('./legacy-notification-target-live.cjs');
  const kind=uri.searchParams.get('kind'),targetId=uri.searchParams.get('id');
  if(uri.pathname==='/api/legacy-preview/push/target')
   return PushTarget.staffTarget(db,u,kind,targetId);
  if(uri.pathname==='/api/legacy-preview/portal/push/target'){
   if(u.role!=='guardian')throw C.err(403,'guardian_required');
   return PushTarget.portalTarget(db,u,kind,targetId);
  }
  if(uri.pathname==='/api/legacy-preview/portal/student-push/target'){
   if(u.role!=='student')throw C.err(403,'student_required');
   return PushTarget.portalTarget(db,u,kind,targetId);
  }
 }
 // Admin-only Push reconciliation. Read existing outbox, receipts and audit;
 // never expose recipients, subscription endpoints or message content.
 if(req.method==='GET'&&uri.pathname==='/api/legacy-preview/admin/push/review'){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1')
   throw C.err(404,'unknown_api');
  const PushReview=require('./legacy-push-review-live.cjs');
  return PushReview.overview(db,u);
 }
 // Feature coverage for exact original UI. All endpoints below are read-only
 // and still pass the existing MariaDB cookie/session/CSRF gate above.
 if(cfg.env.RD_LEGACY_UI_PREVIEW==='1'&&cfg.env.RD_LEGACY_AUTH_PREVIEW==='1'&&req.method==='GET'){
  if(uri.pathname==='/api/legacy-preview/late/qr/print')
   return LegacyLate.print(u,cfg,db);
  if(uri.pathname==='/api/legacy-preview/late/qr/queue')
   return LegacyLate.queue(db,u,uri.searchParams.get('date'));
  if(uri.pathname==='/api/legacy-preview/affairs/late-statistics')
   return require('./rd-care-late-statistics.cjs').overview(db,u,Object.fromEntries(uri.searchParams));
  if(uri.pathname==='/api/legacy-preview/affairs/late-statistics/history')
   return require('./rd-care-late-audit.cjs').history(db,u,Object.fromEntries(uri.searchParams));
  if(uri.pathname==='/api/legacy-preview/late-followups')
   return require('./rd-care-late-followups.cjs').list(db,u,Object.fromEntries(uri.searchParams));
  const followupDetail=uri.pathname.match(/^\/api\/legacy-preview\/late-followups\/([1-9]\d*)$/);
  if(followupDetail)
   return require('./rd-care-late-followups.cjs').get(db,u,followupDetail[1]);
  if(uri.pathname==='/api/legacy-preview/advisor/alerts/count')
   return LegacyAdvisorAlerts.pendingCount(db,u);
  if(uri.pathname==='/api/legacy-preview/advisor/alerts')
   return LegacyAdvisorAlerts.alerts(db,u,uri.searchParams.get('classroom_id'));
  if(uri.pathname==='/api/legacy-preview/advisor/truancy')
   return LegacyAdvisorAlerts.truancyAdvisor(db,u);
  if(uri.pathname==='/api/legacy-preview/affairs/attendance'){
   const attendance=await LegacyAffairs.attendance(db,u,uri.searchParams.get('date'));
   return require('./legacy-attendance-reminders.cjs').decorate(db,u,attendance);
  }
  if(uri.pathname==='/api/legacy-preview/affairs/closed-days')
   return require('./legacy-attendance-reminders.cjs').closedDays(db,u);
  if(uri.pathname==='/api/legacy-preview/affairs/reminder-status')
   return require('./legacy-attendance-reminders.cjs').status(db,u,cfg.env);
  if(uri.pathname==='/api/legacy-preview/affairs/people')
   return LegacyAffairs.people(db,u);
  if(uri.pathname==='/api/legacy-preview/affairs/cases')
   return LegacyCases.list(db,u,uri.searchParams.get('student_id'));
  if(uri.pathname==='/api/legacy-preview/affairs/report')
   return LegacyAffairsReport.report(db,u,Object.fromEntries(uri.searchParams));
  if(uri.pathname==='/api/legacy-preview/affairs/report/trends')
   return LegacyAffairsReport.trends(db,u,Object.fromEntries(uri.searchParams));
  if(uri.pathname==='/api/legacy-preview/affairs/report/attendance')
   return LegacyAffairsReport.attendanceSnapshot(db,u,Object.fromEntries(uri.searchParams));
  if(uri.pathname==='/api/legacy-preview/affairs/report/attendance/roster')
   return LegacyAffairsReport.attendanceRoster(db,u,Object.fromEntries(uri.searchParams));
  if(uri.pathname==='/api/legacy-preview/score/conduct-policy')
   return {...await LegacyConduct.catalog(db,u),merit_write_enabled:writeEnabled(cfg,'score')};
  if(uri.pathname==='/api/legacy-preview/score-monitor')
   return LegacyRead.monitoringSummary(db,u);
  if(uri.pathname==='/api/legacy-preview/score/rules')
   return LegacyScore.rules(db,u);
  if(uri.pathname==='/api/legacy-preview/adjust/rules')
   return LegacyAdjust.rules(db,u);
  if(uri.pathname==='/api/legacy-preview/adjust/rules/all')
   return {...await LegacyAdjust.listAll(db,u),write_enabled:writeEnabled(cfg,'adjust')};
  if(uri.pathname==='/api/legacy-preview/score/policy'){
   const result=await LegacyPolicy.catalog(db,u);
   return {...result,
    merit_write_enabled:writeEnabled(cfg,'score'),
    adjustment_write_enabled:writeEnabled(cfg,'adjust')};
  }
  if(uri.pathname==='/api/legacy-preview/score-history')
   return LegacyRead.scoreHistory(db,u,uri.searchParams.get('student_id'),uri.searchParams.get('offset'));
  if(uri.pathname==='/api/legacy-preview/conduct-rules'){
   const result=await A.rules(db,u);
   return {items:result.map(x=>({...x,name:x.title,active:1,automatic:0}))};
  }
  if(uri.pathname==='/api/legacy-preview/student-search')
   return LegacyRead.searchStudents(db,u,uri.searchParams.get('query'));
  if(uri.pathname==='/api/legacy-preview/admin/school-settings')
   return LegacySchoolSettings.read(db,u);
  if(uri.pathname==='/api/legacy-preview/admin/semester-history')
   return require('./rd-care-semester-overview.cjs').adminList(db,u);
  if(uri.pathname==='/api/legacy-preview/admin/notification-preferences')
   return LegacyNotificationPolicy.list(db,u);
  if(uri.pathname==='/api/legacy-preview/admin/term-snapshots')
   return LegacyTermSnapshots.read(db,u,Object.fromEntries(uri.searchParams));
  if(uri.pathname==='/api/legacy-preview/affairs/messages/sent')
   return LegacyStudentMessages.sent(db,u);
  if(uri.pathname==='/api/legacy-preview/affairs/messages/recipient-status')
   return LegacyStudentMessages.recipientStatus(db,u,uri.searchParams.get('student_id'));
  if(uri.pathname==='/api/legacy-preview/portal/messages')
   return LegacyStudentMessages.inbox(db,u);
  if(uri.pathname==='/api/legacy-preview/admin/portal/summary')
   return LegacyPortalAdmin.summary(db,u);
  if(uri.pathname==='/api/legacy-preview/admin/portal/accounts')
   return LegacyPortalAdmin.accounts(db,u,Object.fromEntries(uri.searchParams));
  if(uri.pathname==='/api/legacy-preview/admin/portal/links')
   return LegacyPortalAdmin.links(db,u,Object.fromEntries(uri.searchParams));
  if(uri.pathname==='/api/legacy-preview/admin/portal/room-status')
   return LegacyPortalAdmin.roomStatus(db,u,uri.searchParams.get('classroom_id'));
  if(uri.pathname==='/api/legacy-preview/admin/student-statistics')
   return LegacyMenus.studentStatistics(db,u);
  if(uri.pathname==='/api/legacy-preview/admin/timetable/audit')
   return LegacyMenus.timetableAudit(db,u);
  if(uri.pathname==='/api/legacy-preview/admin/users')
   return LegacyRead.legacyAdminUsers(db,u);
  if(uri.pathname==='/api/legacy-preview/admin/rooms')
   return O.advisorOverview(db,u);
  if(uri.pathname==='/api/legacy-preview/admin/students')
   return LegacyRead.legacyAdminRoomStudents(db,u,uri.searchParams.get('classroom_id'));
  // Admin-only transfer plans. GET never alters the MariaDB schema.
  if(uri.pathname==='/api/legacy-preview/admin/transfer-plans'){
   const Transfer=require('./legacy-student-transfer-live.cjs');
   return Transfer.list(db,u,uri.searchParams.get('student_id'));
  }
  // Read saved enrollment history for the original administrator student editor.
  // Saved enrollment history is independent of any planned transfer.
  if(uri.pathname==='/api/legacy-preview/admin/enrollments'){
   return LegacyStudents.enrollments(db,u,uri.searchParams.get('student_id'));
  }

  if(uri.pathname==='/api/legacy-preview/admin/student-search')
   return LegacyRead.adminStudentSearch(db,u,uri.searchParams.get('query'));
 }

 // Full original UI conduct/merit bulk writer: explicitly gated score writes.
 // Transactions and request-id uniqueness prevent duplicate charges or alerts.
 // New conduct warnings/deductions enqueue recipient-scoped notifications;
 // device delivery remains separately gated by policy, consent and worker.
 if(req.method==='POST'&&[
  '/api/legacy-preview/score/bulk',
  '/api/legacy-preview/score/merit-rules'
 ].includes(uri.pathname)){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1'||
     !writeEnabled(cfg,'score'))throw C.err(403,'lab_score_write_disabled');
  if(uri.pathname==='/api/legacy-preview/score/merit-rules')
   return LegacyScore.createMeritRule(p,u,await reqBody(req));
  return LegacyScore.submit(p,u,await reqBody(req));
 }
 // Legacy advisor review uses only a revision-scoped audit log; it never updates scores,
 // attendance or queues new Push notifications.
 const legacyReview=uri.pathname.match(/^\/api\/legacy-preview\/advisor\/alerts\/([1-9]\d*)\/review$/);
 if(cfg.env.RD_LEGACY_UI_PREVIEW==='1'&&cfg.env.RD_LEGACY_AUTH_PREVIEW==='1'&&
    req.method==='POST'&&legacyReview)
  return LegacyAdvisorAlerts.review(p,u,legacyReview[1],await reqBody(req));
 // Behavior-adjustment preview uses read-only SQL and never triggers scores.
 // The commit uses the independently gated, audit-logged LAB path only.
 if(cfg.env.RD_LEGACY_UI_PREVIEW==='1'&&cfg.env.RD_LEGACY_AUTH_PREVIEW==='1'&&
    req.method==='POST'&&uri.pathname==='/api/legacy-preview/late/qr')
  return LegacyLate.submit(p,db,u,await reqBody(req));
 // Duty-station late correction is strictly an admin-confirmed daily status,
 // not a blind restore of an unknown previous attendance value.
 const qrCorrection=uri.pathname.match(/^\/api\/legacy-preview\/late\/qr\/auto-([1-9]\d*)\/correct$/);
 if(req.method==='POST'&&qrCorrection){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1'||
     !writeEnabled(cfg,'daily'))throw C.err(403,'lab_daily_write_disabled');
  S.deny(['admin','affairs'],u);
  return LegacyLate.correct(p,u,qrCorrection[1],await reqBody(req));
 }
 // Explicit followup case workflow, independent from discipline and attendance.
 const followup=require('./rd-care-late-followups.cjs');
 const followupWrite=uri.pathname.match(/^\/api\/legacy-preview\/late-followups\/([1-9]\d*)\/(update|note)$/);
 if(req.method==='POST'&&(uri.pathname==='/api/legacy-preview/late-followups/install'||
  uri.pathname==='/api/legacy-preview/late-followups'||followupWrite)){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1')
   throw C.err(403,'legacy_preview_disabled');
  if(uri.pathname==='/api/legacy-preview/late-followups/install'){
   if(!writeEnabled(cfg,'admin'))throw C.err(403,'lab_admin_write_disabled');
   const body=await reqBody(req);
   if(!body||Object.keys(body).length)throw C.err(400,'invalid_late_followup_request');
   return followup.install(p,u);
  }
  if(!writeEnabled(cfg,'daily'))throw C.err(403,'lab_daily_write_disabled');
  const body=await reqBody(req);
  if(uri.pathname==='/api/legacy-preview/late-followups')return followup.create(p,u,body);
  if(followupWrite[2]==='update')return followup.update(p,u,followupWrite[1],body);
  return followup.addNote(p,u,followupWrite[1],body);
 }
 // Student Affairs can correct teacher-recorded late attendance with a
 // row-version guard. QR records must use the dedicated guarded QR routes.
 if(req.method==='POST'&&uri.pathname==='/api/legacy-preview/affairs/late-statistics/manual'){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1'||
     !writeEnabled(cfg,'daily'))throw C.err(403,'lab_daily_write_disabled');
  S.deny(['admin','affairs'],u);
  return require('./rd-care-late-statistics.cjs').amendManual(p,u,await reqBody(req));
 }
 // Timestamp-only correction keeps the QR and the current daily late status.
 const qrTime=uri.pathname.match(/^\/api\/legacy-preview\/late\/qr\/auto-([1-9]\d*)\/time$/);
 if(req.method==='POST'&&qrTime){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1'||
     !writeEnabled(cfg,'daily'))throw C.err(403,'lab_daily_write_disabled');
  S.deny(['admin','affairs'],u);
  return LegacyLate.changeTime(p,u,qrTime[1],await reqBody(req));
 }
 // Admin cancellation uses a separate route from the reviewed status correction.
 const qrCancel=uri.pathname.match(/^\/api\/legacy-preview\/late\/qr\/auto-([1-9]\d*)\/cancel$/);
 if(req.method==='POST'&&qrCancel){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1'||
     !writeEnabled(cfg,'daily'))throw C.err(403,'lab_daily_write_disabled');
  S.deny(['admin','affairs'],u);
  return LegacyLate.cancel(p,u,qrCancel[1],await reqBody(req));
 }
 if(req.method==='POST'&&uri.pathname==='/api/legacy-preview/adjust/preview'){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1')
   throw C.err(403,'legacy_preview_disabled');
  return LegacyAdjust.preview(db,u,await reqBody(req));
 }
 if(req.method==='POST'&&uri.pathname==='/api/legacy-preview/adjust/bulk'){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1'||
     !writeEnabled(cfg,'adjust'))throw C.err(403,'lab_adjust_write_disabled');
  return LegacyAdjust.submit(p,u,await reqBody(req));
 }
 const policyState=uri.pathname.match(/^\/api\/legacy-preview\/score\/policy\/(merit|adjustment)\/([1-9]\d*)\/state$/);
 if(req.method==='POST'&&policyState){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1'||(
   policyState[1]==='merit'?!writeEnabled(cfg,'score'):
    !writeEnabled(cfg,'adjust')))throw C.err(403,'lab_policy_write_disabled');
  return LegacyPolicy.setActive(p,u,policyState[1],policyState[2],await reqBody(req));
 }
 // XLSX school criteria import. Preview reads only; commit never edits pupil scores.
 if(req.method==='POST'&&[
  '/api/legacy-preview/affairs/behavior/rules/import/preview',
  '/api/legacy-preview/affairs/behavior/rules/import/commit'
 ].includes(uri.pathname)){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1')
   throw C.err(404,'legacy_preview_disabled');
  const Import=require('./legacy-criteria-import-live.cjs');
  const body=await reqBody(req);
  if(uri.pathname.endsWith('/preview'))return Import.preview(db,u,body);
  if(!writeEnabled(cfg,'admin'))throw C.err(403,'criteria_import_write_disabled');
  return Import.commit(p,u,body);
 }
 // Schoolwide merit rule form (create / edit). Student scores stay untouched.
 if(req.method==='POST'&&uri.pathname==='/api/legacy-preview/score/merit-policy'){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1'||
     !writeEnabled(cfg,'score'))throw C.err(403,'merit_policy_write_disabled');
  return require('./legacy-merit-policy-live.cjs').save(p,u,await reqBody(req));
 }
 // Original affairs criteria form: distinct contract from rule-code creation.
 if(req.method==='POST'&&uri.pathname==='/api/legacy-preview/adjust/rules/original-form'){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1'||
     !writeEnabled(cfg,'adjust'))throw C.err(403,'lab_adjust_write_disabled');
  return LegacyAdjust.saveOriginalRule(p,u,await reqBody(req));
 }
 if(req.method==='POST'&&uri.pathname==='/api/legacy-preview/adjust/rules'){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1'||
     !writeEnabled(cfg,'adjust'))throw C.err(403,'lab_adjust_write_disabled');
  return LegacyAdjust.createRule(p,u,await reqBody(req));
 }
 // Safe cancellation of a manually recorded score: no DELETE statements.
 // Teacher may cancel only own entries; admin may review other entries.
 const scoreCancel=uri.pathname.match(/^\/api\/legacy-preview\/score\/records\/([1-9]\d*)\/cancel$/);
 if(req.method==='POST'&&scoreCancel){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1'||
     !writeEnabled(cfg,'score'))throw C.err(403,'lab_score_write_disabled');
  const Cancel=require('./legacy-score-void-live.cjs');
  return Cancel.cancel(p,u,scoreCancel[1],await reqBody(req));
 }
 // Approved misconduct criteria have a separate school administration gate.
 // Historical incidents and score entries never change on rule suspension.
 if(req.method==='POST'&&(
   uri.pathname==='/api/legacy-preview/score/conduct-policy'||
   uri.pathname==='/api/legacy-preview/score/conduct-policy/delete')){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1'||
     !writeEnabled(cfg,'admin'))throw C.err(403,'conduct_policy_write_disabled');
  const body=await reqBody(req);
  if(uri.pathname.endsWith('/delete'))return LegacyConduct.suspend(p,u,body);
  return LegacyConduct.save(p,u,body);
 }
 // Original Student Affairs manual measures are independent of behavior
 // score entries. Writes require authenticated CSRF and school role.
 const legacyCaseReview=uri.pathname.match(
  /^\/api\/legacy-preview\/affairs\/cases\/([1-9]\d*)\/review$/);
 const legacyCaseNotice=uri.pathname.match(
  /^\/api\/legacy-preview\/affairs\/cases\/([1-9]\d*)\/notify-advisors$/);
 if(req.method==='POST'&&(
    uri.pathname==='/api/legacy-preview/affairs/cases'||legacyCaseReview||legacyCaseNotice)){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1'||
     !writeEnabled(cfg,'admin'))throw C.err(403,'lab_admin_write_disabled');
  const body=await reqBody(req);
  if(legacyCaseReview)return LegacyCases.review(p,u,legacyCaseReview[1],body);
  if(legacyCaseNotice){
   if(Object.keys(body).length)throw C.err(400,'invalid_case_notice_request');
   return LegacyCases.notifyAdvisors(p,u,legacyCaseNotice[1],cfg.mount);
  }
  return LegacyCases.create(p,u,body);
 }
 // Existing Student Affairs check-in reminder UI. Server roles and session
 // CSRF still apply; no portal account may enqueue staff Push notifications.
 if(req.method==='POST'&&[
  '/api/legacy-preview/affairs/remind',
  '/api/legacy-preview/affairs/settings',
  '/api/legacy-preview/affairs/closed-days',
  '/api/legacy-preview/affairs/closed-days/remove'
 ].includes(uri.pathname)){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1'||
     !writeEnabled(cfg,'admin'))throw C.err(403,'school_reminder_write_disabled');
  const reminder=require('./legacy-attendance-reminders.cjs');
  const body=await reqBody(req);
  if(uri.pathname.endsWith('/remind'))return reminder.manual(p,u,body);
  if(uri.pathname.endsWith('/settings'))return reminder.saveSettings(p,u,body);
  return reminder.saveDay(p,u,body,uri.pathname.endsWith('/remove'));
 }
 // Original student-affairs staffing: requires an affairs/admin account
 // and the existing school write gate; no changes to the user role enum.
 if(req.method==='POST'&&(
  uri.pathname==='/api/legacy-preview/affairs/heads'||
  uri.pathname==='/api/legacy-preview/affairs/advisor')){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1'||
     !writeEnabled(cfg,'admin'))throw C.err(403,'lab_admin_write_disabled');
  const b=await reqBody(req);
  if(uri.pathname.endsWith('/heads'))return LegacyAffairs.setHead(p,u,b);
  return LegacyAffairs.setAdvisor(p,u,b);
 }
 // Existing one-to-one student inbox and affairs send menu.
 // Authorization is enforced inside the module, never based on the UI marker.
 const studentMessageRead=uri.pathname.match(/^\/api\/legacy-preview\/portal\/messages\/([1-9]\d*)\/read$/);
 if(req.method==='POST'&&studentMessageRead){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1')
   throw C.err(404,'unknown_api');
  const body=await reqBody(req);
  if(Object.keys(body).length)throw C.err(400,'invalid_student_message');
  return LegacyStudentMessages.markRead(p,u,studentMessageRead[1]);
 }
 if(req.method==='POST'&&uri.pathname==='/api/legacy-preview/affairs/messages/send'){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1'||
     !writeEnabled(cfg,'admin'))throw C.err(403,'lab_admin_write_disabled');
  return LegacyStudentMessages.send(p,u,await reqBody(req),cfg.mount);
 }
 // One-time immutable semester references; guarded by the same admin write gate.
 if(req.method==='POST'&&uri.pathname==='/api/legacy-preview/admin/term-snapshots'){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1'||
     !writeEnabled(cfg,'admin'))throw C.err(403,'lab_admin_write_disabled');
  return LegacyTermSnapshots.capture(p,u,await reqBody(req));
 }
 // Confirmation uses only verified historical receipts. Unknown provider
 // outcomes may be acknowledged but not marked sent or replayed.
 const reviewAction=uri.pathname.match(/^\/api\/legacy-preview\/admin\/push\/review\/([1-9]\d*)\/(ack|finalize)$/);
 if(req.method==='POST'&&reviewAction){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1'||
     !writeEnabled(cfg,'admin'))throw C.err(403,'lab_admin_write_disabled');
  S.admin(u);
  const PushReview=require('./legacy-push-review-live.cjs');
  return PushReview.action(p,u,reviewAction[1],reviewAction[2],await reqBody(req));
 }
 // Original school-wide notification switches (not proof that Push is running).
 if(req.method==='POST'&&uri.pathname==='/api/legacy-preview/admin/notification-preferences/all'){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1'||
     !writeEnabled(cfg,'admin'))throw C.err(403,'lab_admin_write_disabled');
  return LegacyNotificationPolicy.saveAll(p,u,await reqBody(req));
 }
 if(req.method==='POST'&&uri.pathname==='/api/legacy-preview/admin/notification-preferences'){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1'||
     !writeEnabled(cfg,'admin'))throw C.err(403,'lab_admin_write_disabled');
  return LegacyNotificationPolicy.save(p,u,await reqBody(req));
 }
 if(req.method==='POST'&&uri.pathname==='/api/legacy-preview/admin/semester-history/activate'){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1'||
     !writeEnabled(cfg,'admin'))throw C.err(403,'lab_admin_write_disabled');
  return require('./rd-care-semester-overview.cjs').adminActivate(p,u,await reqBody(req));
 }
 if(req.method==='POST'&&uri.pathname==='/api/legacy-preview/admin/semester-history'){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1'||
     !writeEnabled(cfg,'admin'))throw C.err(403,'lab_admin_write_disabled');
  return require('./rd-care-semester-overview.cjs').adminSave(p,u,await reqBody(req));
 }
 // Original school configuration menu; edit actual app_settings transactionally.
 if(req.method==='POST'&&uri.pathname==='/api/legacy-preview/admin/school-settings'){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1'||
     !writeEnabled(cfg,'admin'))throw C.err(403,'lab_admin_write_disabled');
  return LegacySchoolSettings.save(p,u,await reqBody(req));
 }
 // Read and update an existing portal account without touching links/history.
 const portalOwnProfile=uri.pathname==='/api/legacy-preview/portal/profile/me';
 const portalAdminProfile=uri.pathname.match(/^\/api\/legacy-preview\/admin\/portal\/accounts\/([1-9]\d*)\/edit$/);
 if((portalOwnProfile||portalAdminProfile)&&['GET','POST'].includes(req.method)){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1')
   throw C.err(404,'unknown_api');
  const Profile=require('./legacy-portal-profile-live.cjs');
  const id=portalAdminProfile?portalAdminProfile[1]:null;
  if(portalAdminProfile)S.admin(u);
  if(req.method==='GET')return Profile.read(db,u,id);
  if(cfg.env.RD_OPERATION_MODE!=='live'||
     (portalAdminProfile&&!writeEnabled(cfg,'admin')))
   throw C.err(403,'portal_profile_write_disabled');
  return Profile.save(p,u,id,await reqBody(req));
 }
 // Existing student/guardian account management (cookie+CSRF enforced above).
 // Never delete attendance or behavior history as a side-effect of account work.
 const portalAction=uri.pathname.match(/^\/api\/legacy-preview\/admin\/portal\/accounts\/([1-9]\d*)\/(reset|status|delete)$/);
 const portalRevoke=uri.pathname.match(/^\/api\/legacy-preview\/admin\/portal\/links\/([1-9]\d*)\/([1-9]\d*)\/revoke$/);
 const portalBulkStatus=uri.pathname.match(/^\/api\/legacy-preview\/admin\/portal\/accounts\/bulk-status\/(preview|commit)$/);
 if(req.method==='POST'&&(
    uri.pathname==='/api/legacy-preview/admin/portal/accounts'||
    uri.pathname==='/api/legacy-preview/admin/portal/links'||
    uri.pathname==='/api/legacy-preview/admin/portal/import'||portalAction||portalRevoke||portalBulkStatus)){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1'||
     !writeEnabled(cfg,'admin'))throw C.err(403,'lab_admin_write_disabled');
  S.admin(u);const data=await reqBody(req);
  if(portalBulkStatus){
   const Bulk=require('./rd-care-portal-bulk-status-live.cjs');
   return portalBulkStatus[1]==='preview'?Bulk.preview(p,u,data):Bulk.commit(p,u,data);
  }
  if(portalAction){
   if(portalAction[2]==='reset'){
    if(Object.keys(data).length)throw C.err(400,'invalid_portal_request');
    return LegacyPortalAdmin.reset(p,u,portalAction[1]);
   }
   if(portalAction[2]==='status')return LegacyPortalAdmin.status(p,u,portalAction[1],data);
   return LegacyPortalAdmin.archive(p,u,portalAction[1],data);
  }
  if(portalRevoke){
   if(Object.keys(data).length)throw C.err(400,'invalid_portal_request');
   return LegacyPortalAdmin.revoke(p,u,portalRevoke[1],portalRevoke[2]);
  }
  if(uri.pathname==='/api/legacy-preview/admin/portal/accounts')return LegacyPortalAdmin.create(p,u,data);
  if(uri.pathname==='/api/legacy-preview/admin/portal/links')return LegacyPortalAdmin.attach(p,u,data);
  return LegacyPortalAdmin.importRow(p,u,data);
 }
 // Full personnel editing, same school fields as manual Add Account.
 const personnelOwner=uri.pathname==='/api/legacy-preview/personnel/profile/me';
 const personnelAdmin=uri.pathname.match(/^\/api\/legacy-preview\/admin\/personnel-profile\/([1-9]\d*)$/);
 if((personnelOwner||personnelAdmin)&&['GET','POST'].includes(req.method)){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1')
   throw C.err(404,'unknown_api');
  const PersonnelProfile=require('./legacy-personnel-profile-live.cjs');
  if(personnelAdmin)S.admin(u);
  const accountId=personnelOwner?null:personnelAdmin[1];
  if(req.method==='GET')return PersonnelProfile.profile(db,u,accountId);
  if(cfg.env.RD_OPERATION_MODE!=='live'||
     (personnelAdmin&&!writeEnabled(cfg,'admin')))
   throw C.err(403,'personnel_import_write_disabled');
  return PersonnelProfile.save(p,u,accountId,await reqBody(req),cfg.env.RD_APP_SECRET);
 }
 // New account in EXISTING Admin Settings form: full personnel registry.
 // The same optional module used by Excel import is required only per request.
 if(cfg.env.RD_LEGACY_UI_PREVIEW==='1'&&cfg.env.RD_LEGACY_AUTH_PREVIEW==='1'&&
   req.method==='GET'&&uri.pathname==='/api/legacy-preview/admin/personnel-username'){
  S.admin(u);
  const Personnel=require('./legacy-personnel-import-live.cjs');
  return Personnel.checkUsername(db,u,uri.searchParams.get('username'));
 }
 if(req.method==='POST'&&
   uri.pathname==='/api/legacy-preview/admin/personnel-create'){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1'||
     !writeEnabled(cfg,'admin'))throw C.err(403,'personnel_import_write_disabled');
  S.admin(u);
  const Personnel=require('./legacy-personnel-import-live.cjs');
  return Personnel.createAccount(p,u,await reqBody(req),cfg.env.RD_APP_SECRET);
 }
 // Existing Admin Settings -> Personnel Import Center (Excel/CSV).
 // Load lazily: a missing optional import file cannot crash Passenger/Login.
 if(req.method==='POST'&&[
  '/api/legacy-preview/admin/personnel-import/preview',
  '/api/legacy-preview/admin/personnel-import/commit'
 ].includes(uri.pathname)){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1'||
     !writeEnabled(cfg,'admin'))throw C.err(403,'personnel_import_write_disabled');
  S.admin(u);
  const Personnel=require('./legacy-personnel-import-live.cjs');
  const input=await reqBody(req);
  if(uri.pathname.endsWith('/preview'))return Personnel.preview(db,u,input);
  return Personnel.commit(p,u,input,cfg.env.RD_APP_SECRET);
 }
 // Admin-only student transfer plan creation/execution, protected by the
 // existing HttpOnly session, CSRF and LAB write guard.
 const transferAction=uri.pathname.match(/^\/api\/legacy-preview\/admin\/transfer-plans\/([1-9]\d*)\/(execute|cancel)$/);
 if(req.method==='POST'&&(uri.pathname==='/api/legacy-preview/admin/transfer-plans'||transferAction)){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1'||
     !writeEnabled(cfg,'admin'))throw C.err(403,'lab_admin_write_disabled');
  S.admin(u);
  const Transfer=require('./legacy-student-transfer-live.cjs');
  const body=await reqBody(req);
  if(transferAction)return transferAction[2]==='cancel'?
   Transfer.cancel(p,u,transferAction[1],body):Transfer.execute(p,u,transferAction[1],body);
  return Transfer.create(p,u,body);
 }
 // Original administrator forms: explicit opt-in. All writes retain historical
 // records and use existing MariaDB transactions/ownership checks.
 if(req.method==='POST'&&(uri.pathname==='/api/legacy-preview/admin/students'||
     /^\/api\/legacy-preview\/admin\/students\/\d+(?:\/delete)?$/.test(uri.pathname)||
     uri.pathname==='/api/legacy-preview/admin/users'||
     /^\/api\/legacy-preview\/admin\/users\/\d+(?:\/delete)?$/.test(uri.pathname)||
     uri.pathname==='/api/legacy-preview/admin/advisor'||uri.pathname==='/api/legacy-preview/admin/timetable')){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1'||
     !writeEnabled(cfg,'admin'))throw C.err(403,'lab_admin_write_disabled');
  S.admin(u);
  const b=await reqBody(req);
  const student=uri.pathname.match(/^\/api\/legacy-preview\/admin\/students\/(\d+)(\/delete)?$/);
  if(student){
   if(student[2])return LegacyStudents.archive(p,u,student[1],b);
   return LegacyStudents.update(p,u,student[1],b);
  }
  if(uri.pathname==='/api/legacy-preview/admin/students')
   return LegacyStudents.create(p,u,b);
  const person=uri.pathname.match(/^\/api\/legacy-preview\/admin\/users\/(\d+)(\/delete)?$/);
  if(person){
   if(person[2])return LegacyAdmin.disableUser(p,u,person[1],b.confirm);
   return LegacyAdmin.updateUser(p,u,person[1],b);
  }
  if(uri.pathname==='/api/legacy-preview/admin/users'){
   if(Object.keys(b).some(k=>!['username','display_name','password','role'].includes(k)))
    throw C.err(400,'invalid_account');
   return A.accountWrite(p,u,{...b,role:b.role==='staff'?'affairs':b.role,update:false});
  }
  if(uri.pathname==='/api/legacy-preview/admin/advisor'){
   if(Object.keys(b).some(k=>!['classroom_id','teacher_user_id','teacher2_user_id'].includes(k)))
    throw C.err(400,'invalid_advisor_request');
   const ids=[b.teacher_user_id,b.teacher2_user_id].filter(x=>x!=null&&x!==0&&x!=='');
   if(ids.length<1)throw C.err(400,'invalid_advisor_request');
   return S.setAdvisors(p,u,b.classroom_id,ids);
  }
  if(uri.pathname==='/api/legacy-preview/admin/timetable'){
   if(Object.keys(b).some(k=>!['classroom_id','teacher_user_id','day_of_week','period','end_period','subject_code','subject'].includes(k)))
    throw C.err(400,'invalid_timetable');
   return S.scheduleWrite(p,u,{
    teacher_id:b.teacher_user_id,classroom_id:b.classroom_id,
    day_of_week:b.day_of_week,period_start:b.period,period_end:b.end_period,
    subject_code:b.subject_code,subject:b.subject
   });
  }
 }
 // Original teacher period register: read today's true truancy flags separately
 // from plain absence, and write only with an explicit LAB flag.
 if(cfg.env.RD_LEGACY_UI_PREVIEW==='1'&&cfg.env.RD_LEGACY_AUTH_PREVIEW==='1'&&
    uri.pathname==='/api/legacy-preview/attendance/period'&&req.method==='GET')
  return LegacyPeriodAttendance.read(db,u,uri.searchParams.get('timetable_id'),uri.searchParams.get('date'));
 if(uri.pathname==='/api/legacy-preview/attendance/period'&&req.method==='POST'){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1'||
     !writeEnabled(cfg,'period'))throw C.err(403,'lab_period_write_disabled');
  S.staff(u);
  return LegacyPeriodAttendance.write(p,u,await reqBody(req),{
   livePush:PushDelivery.readiness(cfg.env).ready,
    allowHistorical:operationMode(cfg.env)==='live'
  });
 }
 // Original staff UI: historical roster/attendance reads and real Dashboard.
 // Explicit read-only routes: existing account cookie, role and room checks.
 if(cfg.env.RD_LEGACY_UI_PREVIEW==='1'&&cfg.env.RD_LEGACY_AUTH_PREVIEW==='1'&&
    req.method==='GET'){
  // Defer optional module loading so partial file uploads cannot stop Passenger.
  const LegacyHistorical=require('./legacy-historical-live.cjs');
  const date=uri.searchParams.get('date');
  const room=uri.searchParams.get('classroom_id');
  const lesson=uri.searchParams.get('timetable_id');
  if(uri.pathname==='/api/legacy-preview/history/roster')
   return LegacyHistorical.historicalRoster(db,u,room,date);
  if(uri.pathname==='/api/legacy-preview/history/daily')
   return LegacyHistorical.historicalDaily(db,u,room,date);
  if(uri.pathname==='/api/legacy-preview/history/period')
   return LegacyHistorical.historicalPeriod(db,u,lesson,room,date);
  if(uri.pathname==='/api/legacy-preview/history/dashboard')
   return LegacyHistorical.dashboard(db,u,date);
 }
 // Restore the original multi-room adviser Excel/CSV importer.
 // Both routes require authenticated Admin + cookie CSRF; commits respect the
 // LAB write flag and do not update student attendance, rosters, or passwords.
 if(req.method==='POST'&&[
  '/api/legacy-preview/admin/advisors/preview',
  '/api/legacy-preview/admin/advisors/commit'
 ].includes(uri.pathname)){
  if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1')
   throw C.err(404,'unknown_api');
  S.admin(u);
  const AdvisorImport=require('./legacy-advisor-import-live.cjs');
  const body=await reqBody(req);
  if(uri.pathname.endsWith('/preview'))return AdvisorImport.preview(db,u,body);
  if(!writeEnabled(cfg,'admin'))throw C.err(403,'lab_admin_write_disabled');
  return AdvisorImport.commit(p,u,body);
 }
 // Original Excel/CSV student import now writes to the same persistent MariaDB.
 // Read/preview: authorized school admins only. Commit: additional write gate.
 if(cfg.env.RD_LEGACY_UI_PREVIEW==='1'&&cfg.env.RD_LEGACY_AUTH_PREVIEW==='1'){
  if(req.method==='GET'&&uri.pathname==='/api/legacy-import/health')
   return LegacyImport.health(db,u);
  if(req.method==='POST'&&uri.pathname==='/api/legacy-import/preview')
   return LegacyImport.preview(db,u,await reqBody(req));
  if(req.method==='POST'&&uri.pathname==='/api/legacy-import/commit'){
   if(!writeEnabled(cfg,'admin'))throw C.err(403,'lab_admin_write_disabled');
   return LegacyImport.commit(p,u,await reqBody(req));
  }
 }
 // Admin-only read-only readiness report; never mutate DB or send Push.
 if(uri.pathname==='/api/admin/rd-care/readiness'&&req.method==='GET')
  return require('./rd-care-readiness-live.cjs').scan(db,u,cfg.env);
 if(uri.pathname==='/api/admin/rd-care/advisor-gaps'&&req.method==='GET')
  return require('./rd-care-readiness-live.cjs').advisorGaps(db,u);
 if(uri.pathname==='/api/admin/rd-care/integrity-details'&&req.method==='GET')
  return require('./rd-care-integrity-details-live.cjs').details(db,u,uri.searchParams.get('kind'));
 // Admin on-demand source-level contract audit. Mocked calls never reach network/DB.
 if(uri.pathname==='/api/admin/rd-care/menu-api-audit'&&req.method==='GET')
  return require('./rd-care-menu-api-live.cjs').adminAudit(u);
 if(uri.pathname==='/api/dashboard'&&req.method==='GET')return S.dashboard(db,u);
 if(uri.pathname==='/api/attendance/overview'&&req.method==='GET')return O.attendanceOverview(db,u,uri.searchParams.get('date'));
 if(uri.pathname==='/api/advisor/period-cases'&&req.method==='GET')return V.periodCases(db,u,Object.fromEntries(uri.searchParams));
  if(uri.pathname==='/api/attendance/daily-rooms'&&req.method==='GET')return {items:await S.dailyRooms(db,u)};
 if(uri.pathname==='/api/classrooms'&&req.method==='GET')return {items:await S.rooms(db,u)};
 if(uri.pathname==='/api/students'&&req.method==='GET')return {items:await S.students(db,u,uri.searchParams.get('classroom_id'))};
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
 if(uri.pathname==='/api/ui/theme'&&req.method==='POST'){
  if(!writeEnabled(cfg,'admin'))throw C.err(403,'lab_admin_write_disabled');
  // Session cookie and CSRF are validated at the API gate above.
  // The theme module verifies admin role and exact palette allowlist.
  return require('./rd-care-theme-preferences.cjs').save(p,u,await reqBody(req));
 }
 if(uri.pathname==='/api/admin/settings'&&req.method==='GET'){S.admin(u);return {items:await D.rows(db,"SELECT setting_key,setting_value FROM app_settings WHERE setting_key<>'schema_sha256'")}}
 if(uri.pathname==='/api/admin/settings'&&req.method==='POST'){S.admin(u);const b=await reqBody(req);if(!/^school_[a-z0-9_]{1,40}$/.test(b.key||''))throw C.err(400,'invalid_setting');await db.execute('INSERT INTO app_settings(setting_key,setting_value) VALUES(?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)',[b.key,C.saneString(b.value,400)]);return {ok:true}}
 // Original PWA and MariaDB-native Push device menu share the same account-scoped
 // handlers. Session cookie and CSRF were validated at API entry.
 const pushRoute=uri.pathname.match(/^\/api\/(legacy-preview\/)?push\/(config|diagnostics|subscribe|unsubscribe|status|test)$/);
 if(pushRoute){
  if(pushRoute[1]&&(cfg.env.RD_LEGACY_UI_PREVIEW!=='1'||cfg.env.RD_LEGACY_AUTH_PREVIEW!=='1'))
   throw C.err(404,'unknown_api');
  const action=pushRoute[2];
  if(req.method==='GET'){
   if(action==='config')return PushDevices.configLive(db,u,cfg.env);
   if(action==='diagnostics')return PushDevices.diagnostics(db,u,cfg.env);
   throw C.err(405,'method_not_allowed');
  }
  if(action==='status')return PushDevices.status(db,u,await reqBody(req));
  if(action==='subscribe')return PushDevices.subscribe(db,u,await reqBody(req),cfg.env);
  if(action==='unsubscribe')return PushDevices.unsubscribe(db,u,await reqBody(req));
  if(action==='test')return PushDevices.test(db,u,await reqBody(req),cfg.env);
  throw C.err(405,'method_not_allowed');
 }
 if(uri.pathname==='/api/push/key'&&req.method==='GET'){
  const setup=PushDevices.config(u,cfg.env);
  return {key:setup.enabled?setup.publicKey:null};
 }
 if(uri.pathname==='/api/notification-preferences'&&req.method==='GET')return {items:await D.rows(db,'SELECT event_key,enabled FROM notification_preferences WHERE account_id=?',[u.id])};
 if(uri.pathname==='/api/notification-preferences'&&req.method==='POST'){const b=await reqBody(req);if(!['attendance_daily','attendance_reminder','truancy','late','behavior','score','message'].includes(b.event_key)||typeof b.enabled!=='boolean')throw C.err(400,'invalid_notification_preference');await db.execute('INSERT INTO notification_preferences(account_id,event_key,enabled) VALUES(?,?,?) ON DUPLICATE KEY UPDATE enabled=VALUES(enabled)',[u.id,b.event_key,b.enabled?1:0]);return {ok:true}}
 if(uri.pathname==='/api/notifications'&&req.method==='GET')return {items:await D.rows(db,'SELECT id,event_key,title,body,created_at,state FROM notification_outbox WHERE recipient_id=? ORDER BY id DESC LIMIT 50',[u.id])};
 throw C.err(404,'unknown_api');
 }finally{db.release()}}
async function handle(req,res,{p,cfg}){
 let uri;try{uri=normalized(req.url,cfg.mount)}catch(e){return answer(res,e.status||400,{ok:false,error:e.code||'bad_request'})}
 const origin=req.headers.origin;if(origin&&origin!==cfg.origin)return answer(res,403,{ok:false,error:'origin_denied'});
 try{
 if(uri.pathname==='/api/late/qr.svg'&&req.method==='GET'){const qr=require('qrcode');const svg=await qr.toString(cfg.publicUrl+'/?late_qr=gate',{type:'svg',errorCorrectionLevel:'M',margin:3,width:400});res.writeHead(200,{...baseHeaders(),'Content-Type':'image/svg+xml; charset=utf-8','Content-Security-Policy':"default-src 'none'; img-src 'self'"});return res.end(svg)}
  const photoImage=uri.pathname.match(/^\/api\/student-photos\/([1-9]\d*)\/image$/);
  if(photoImage){
   if(req.method!=='GET')throw C.err(405,'method_not_allowed');
   const db=await p.getConnection();
   try{
    const u=await activeAccount(db,req);
    const photo=await StudentPhotos.read(db,u,photoImage[1],cfg.env);
    res.writeHead(200,{...baseHeaders(),'Content-Type':'image/webp',
     'Cache-Control':'private, no-store','Content-Length':photo.bytes.length,
     'Cross-Origin-Resource-Policy':'same-origin'});
    return res.end(photo.bytes);
   }finally{db.release()}
  }
  if(uri.pathname.startsWith('/api/')){if(!['GET','POST'].includes(req.method))throw C.err(405,'method_not_allowed');const result=await api(req,uri,p,res,cfg);return answer(res,200,result)}
 return await staticFile(req,res,uri,cfg);
 }catch(e){const x=D.sqlError(e);if(x.status===500)console.error('RD_REBUILD_ERROR_CATEGORY',e.code&&/^[A-Z_]+$/.test(e.code)?e.code:'internal_error');return answer(res,x.status||500,{ok:false,error:x.code||'server_error'})}
}
// The real Push worker runs inside the existing Node.js app only when all
// explicit PR #44 flags, verified VAPID and UTC cutover are configured.
// It never dispatches historical items before the cutover, and only one tick
// per process may run at a time. Database row locks arbitrate multiple workers.
function startLivePushWorker(pool,env,delivery=PushDelivery,logger=console){
 if(!delivery.readiness(env).ready)return null;
 let stopped=false,active=null,timer=null,lastReminderAt=0;
 const schedule=(ms)=>{
  if(stopped)return;
  timer=setTimeout(()=>{timer=null;active=dispatch()},ms);
  timer.unref?.();
 };
 const dispatch=async()=>{
  let delay=10000;
  try{
   // Use the existing live Push worker as the 5-minute reminder scheduler.
   // Optional module errors may never stop Push dispatch or Passenger.
   if(delivery===PushDelivery&&Date.now()-lastReminderAt>=300000){
    lastReminderAt=Date.now();
    try{
     const nudge=require('./legacy-attendance-reminders.cjs');
     await nudge.auto(pool,env);
    }catch(error){
     const reason=String(error?.code||error?.message||'');
     logger.error?.('RD_ATTENDANCE_REMINDER_ERROR '+(/^[a-z_]{3,80}$/.test(reason)?reason:'reminder_error'));
    }
   }
   const summary=await delivery.run({env,db:pool,logger});
   // Drain a backlog in small bounded batches, not an unbounded burst.
   if(summary?.claimed>=delivery.MAX_JOBS)delay=1500;
  }catch(error){
   const value=String(error?.code||error?.message||'');
   logger.error?.('RD_CONNECT_PUSH_AUTO_ERROR '+(/^[a-z_]{3,80}$/.test(value)?value:'delivery_error'));
   delay=60000;
  }finally{active=null;schedule(delay)}
 };
 schedule(1000);
 logger.log('RD_CONNECT_PUSH_AUTO_ENABLED');
 return async()=>{stopped=true;if(timer)clearTimeout(timer);if(active)await active};
}
async function start(env=process.env){const cfg=config(env);const p=D.pool(env);try{
 const {SHA}=require('../scripts/schema.cjs');
 const state=await D.one(p,"SELECT setting_value FROM app_settings WHERE setting_key='schema_sha256'");
 if(state?.setting_value!==SHA)throw Error('schema_not_verified');
 const room=await D.one(p,'SELECT COUNT(*) AS n FROM classrooms');
 if(Number(room?.n)!==48)throw Error('school_catalog_incomplete');
 const server=http.createServer((req,res)=>void handle(req,res,{p,cfg}));const port=Number(env.PORT||3000);if(!Number.isInteger(port)||port<1||port>65535)throw Error('invalid_port');let stopPush=null;server.listen(port,()=>{console.log('RD CONNECT REBUILD '+operationMode(env).toUpperCase()+' SERVER — PARTIAL FEATURES');stopPush=startLivePushWorker(p,env)});server.on('close',()=>{require('./rd-hikvision.cjs').close();void (async()=>{if(stopPush)await stopPush();await p.end()})().catch(()=>console.error('RD_CONNECT_DB_CLOSE_ERROR'))});return server}catch(e){await p.end();throw e}}
if(require.main===module)start().catch(e=>{console.error('RD_REBUILD_START_STOPPED',/^[a-z_]+$/.test(e.message)?e.message:'configuration_or_database');process.exitCode=1});
module.exports={operationMode,writeEnabled,config,answer,reqBody,cookie,normalized,activeAccount,csrf,handle,startLivePushWorker,start};

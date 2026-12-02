'use strict';
// Optional LAB-only static reference viewer for the exact UI from rd-care.rar.
// This does NOT make the old Worker/SQLite API compatible with MariaDB.
const fs=require('node:fs'),path=require('node:path');
const LiveUI=require('./legacy-live-ui.cjs');
const WebRelease=require('./web-release.cjs');

/*
 * Native RD Care student-photo navigation. The original archived web files are
 * unchanged; only the served LIVE module is enhanced. Native navigation never
 * silently vanishes when an optional add-on fetch/auth request fails.
 * Photo permissions remain exclusively enforced by server.cjs.
 */
function patchStudentPhotoNavigation(name,input){
 let js=String(input);
 const marker='/* RD_CARE_NATIVE_STUDENT_PAGES_V1 */';
 if(js.includes(marker))return js;
 if(name==='navigation-ui.js'){
  const old="pages:['dashboard']";
  if(!js.includes(old))throw Error('rd_student_pages_nav_groups_changed');
  js=js.replace(old,"pages:['dashboard','studentPhotos','studentHistory','attendanceReports']");
  const descriptions=" dashboard:'สรุปข้อมูลภาพรวมและทางลัดการทำงานประจำวัน',";
  if(!js.includes(descriptions))throw Error('rd_student_pages_descriptions_changed');
  js=js.replace(descriptions,descriptions+"\n"+
   " studentPhotos:'จัดการรูปนักเรียนตามห้องเรียนในหน้าเต็ม พร้อมสิทธิ์การดูแลตามบทบาท',\n"+
   " studentHistory:'ค้นหาและตรวจสอบประวัติ DMC พร้อมเปรียบเทียบก่อนนำเข้าข้อมูล',\n"+
   " attendanceReports:'สรุปการมาเรียนแยกชั้นและรายงานรายเดือน พร้อมพิมพ์หรือบันทึก PDF',");
  return js+"\n"+marker+"\n";
 }
 if(name!=='app.js')return js;
 const nav="const navs=[['dashboard','หน้าหลัก','🏠'],";
 const home=" if(tab==='dashboard')return loadDashboard();";
 const show="async function showTab(tab,{preserveDate=false}={}){";
 const checkGuard=" if(!confirmAttendanceExit())return;";
 if(!js.includes(show)||!js.includes(checkGuard))throw Error('rd_native_showtab_anchor_changed');
 const actions=" const actions=[\n  ['attendance'";
 if(!js.includes(nav)||!js.includes(home))throw Error('rd_student_pages_app_route_changed');
 const staff="['admin','teacher','staff','affairs'].includes(state.user?.role)";
 js=js.replace(show,show+"\n"+
  " if((state.tab==='studentPhotos'&&window.RDStudentPhotos?.isBusy?.())||"+
  "(state.tab==='studentHistory'&&window.RDStudentDMC?.isBusy?.())){"+
  "toast('กำลังบันทึกข้อมูล กรุณาทำรายการปัจจุบันให้เสร็จก่อนเปลี่ยนหน้า',true);return;}\n");
 js=js.replace(nav,
  "const navs=[['dashboard','หน้าหลัก','🏠'],...("+staff+
  "?[['studentPhotos','รูปนักเรียน','📷'],['studentHistory','ประวัตินักเรียน','📚'],['attendanceReports','สถิติและรายงานการมาเรียน','📊']]:[]),");
 // Route integration happens AFTER the original unsaved-attendance check,
 // state.tab assignment and other native menu cleanup. Never bypass them.
 const handler=[
  " if(tab==='attendanceReports'){",
  "  if(!"+staff+"){state.tab='dashboard';toast('บัญชีนี้ไม่มีสิทธิ์ดูรายงาน',true);return loadDashboard()}",
  "  mount('<section id=\"rdAddonPage\" class=\"rd-addon-page\" data-addon=\"reports\" aria-label=\"สถิติและรายงานการมาเรียน\"></section>');",
  "  if(typeof window.RDAttendanceReports?.open==='function')window.RDAttendanceReports.open();",
  "  else toast('ไม่สามารถเปิดรายงานได้ กรุณาตรวจไฟล์ส่วนเสริม',true);",
  "  return;",
  " }",
  " if(tab==='studentPhotos'||tab==='studentHistory'){",
  "  if(!"+staff+"){state.tab='dashboard';toast('บัญชีนี้ไม่มีสิทธิ์เข้าเมนู',true);return loadDashboard()}",
  "  const isPhoto=tab==='studentPhotos';",
  "  const target=isPhoto?window.RDStudentPhotos:window.RDStudentDMC;",
  "  mount('<section id=\"rdAddonPage\" class=\"rd-addon-page\" data-addon=\"'+",
  "   (isPhoto?'photo':'dmc')+'\" aria-label=\"'+",
  "   (isPhoto?'จัดการรูปนักเรียน':'ประวัตินักเรียน DMC')+'\"></section>');",
  "  if(typeof target?.open==='function')void target.open();",
  "  else toast('ยังโหลดหน้า '+(isPhoto?'รูปนักเรียน':'ประวัตินักเรียน')+' ไม่สำเร็จ กรุณารีเฟรช',true);",
  "  return;",
  " }"
 ].join('\n');
 js=js.replace(home,handler+'\n'+home);
 if(js.includes(actions))js=js.replace(actions," const actions=[\n"+
  "  ...("+staff+"?[['studentPhotos','📷','รูปนักเรียน','เพิ่มหรือเปลี่ยนรูปนักเรียน','quick-teal'],['studentHistory','📚','ประวัตินักเรียน','ค้นหาและอัปเดต DMC','quick-teal'],['attendanceReports','📊','สถิติและรายงานการมาเรียน','รายงานรายวันและรายเดือน พร้อมพิมพ์ PDF','quick-purple']]:[]),\n"+
  "  ['attendance'");
 return js+"\n"+marker+"\n";
}

const root=path.resolve(__dirname,'../legacy-original-web');
// RD Care fonts are self-hosted; a partial WinSCP upload may place them in
// public/ without also copying legacy-original-web/. This exact allowlist
// never exposes arbitrary files, source code, secrets or directory traversal.
const RD_FONT_ASSETS=new Set([
 'rd-care-thsarabun.css',
 'fonts/THSarabunPSK-regular.ttf',
 'fonts/THSarabunPSK-bold.ttf',
 'fonts/THSarabunPSK-italic.ttf',
 'fonts/THSarabunPSK-bold-italic.ttf'
]);
function resolveFontAsset(name,publicRoot=path.resolve(__dirname,'../public'),legacyRoot=root){
 if(!RD_FONT_ASSETS.has(name))return null;
 for(const [folder,source] of [[publicRoot,'public'],[legacyRoot,'legacy-original-web']]){
  try{
   const allowed=fs.realpathSync(folder);
   const real=fs.realpathSync(path.resolve(folder,name));
   if(!real.startsWith(allowed+path.sep)||!fs.statSync(real).isFile())continue;
   return {file:real,source};
  }catch{/* Missing file in this release directory: try the other. */}
 }
 return null;
}

const LEGACY_RECOVERY_VERSION='20261104-adjustment-lazy-v1';
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.webmanifest':'application/manifest+json','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.csv':'text/csv; charset=utf-8','.txt':'text/plain; charset=utf-8','.ico':'image/x-icon','.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf'};

// Bind staff navigation once on document instead of binding only the current
// buttons. Optional live add-ons can replace the sidebar DOM after a render.
// Delegation keeps each visible [data-tab] action functional after replacement.
// Make staff attendance reads observable and recoverable instead of leaving
// an apparently inert menu. This patches only the served LIVE staff module.
// Warn when two distinct students share a classroom roll number. The pupil ID,
// rather than roll_no, remains the stable key for saved attendance and history.
function patchStaffDuplicateRollNotice(input){
 let js=String(input);
 if(js.includes('RD_CARE_DUPLICATE_ROLL_NOTICE_V1'))return js;
 const begin=js.indexOf('function renderAttendance(){');
 const end=js.indexOf('\nfunction ',begin+1);
 if(begin<0||end<begin){console.warn('RD_CARE_ROLL_NOTICE_LAYOUT_VARIANT');return js}
 let render=js.slice(begin,end);
 const students=" const students=state.students.map(s=>";
 const list=' <div class="attendance-list">${students||emptyRosterHint()}</div>';
 if(render.split(students).length!==2||render.split(list).length!==2){
  console.warn('RD_CARE_ROLL_NOTICE_ANCHOR_MISSING');return js;
 }
 const counts=[
  ' // RD_CARE_DUPLICATE_ROLL_NOTICE_V1',
  ' const rdRollCounts=new Map();',
  ' for(const pupil of state.students){',
  '  const roll=Number(pupil.roll_no);',
  '  if(Number.isSafeInteger(roll)&&roll>0)rdRollCounts.set(roll,(rdRollCounts.get(roll)||0)+1);',
  ' }',
  ' const rdRepeatedRolls=[...rdRollCounts].filter(([,n])=>n>1).sort((a,b)=>a[0]-b[0]);',
  ' const rdRollConflictNotice=rdRepeatedRolls.length?',
  '  \'<div class="warn" role="status"><strong>ตรวจพบเลขที่ซ้ำในทะเบียน\'+',
  '  (state.rosterInfo?.source===\'student_enrollments\'?\'ย้อนหลัง\':\'ปัจจุบัน\')+\'</strong> • \'+',
  '  rdRepeatedRolls.slice(0,8).map(([roll,n])=>\'เลขที่ \'+roll+\' (\'+n+\' คน)\').join(\' • \')+',
  '  (rdRepeatedRolls.length>8?\' • และอื่น ๆ\':\'\')+',
  '  \'<p>แสดงเลขที่ตามทะเบียนของวันที่เลือก โดยไม่ได้เปลี่ยนเลขที่หรือข้อมูลเช็กชื่ออัตโนมัติ กรุณาให้ผู้ดูแลระบบตรวจสอบทะเบียน</p></div>\':\'\';'
 ].join('\n');
 render=render.replace(students,counts+'\n'+students);
 render=render.replace(list,' ${rdRollConflictNotice}\n'+list);
 return js.slice(0,begin)+render+js.slice(end);
}

function patchStaffAttendanceLoad(input){
 let js=String(input);
 if(js.includes('RD_CARE_ATTENDANCE_STAGED_V1'))return js;
 const start=" const kind=state.kind,tab=state.tab,date=state.date;";
 const end=" renderAttendance();\n}\nfunction statusCounts(){";
 const timetable="  const response=await api('/api/timetable?date='+encodeURIComponent(date)";
 const roster=" const studentsResponse=await api('/api/students?classroom_id='+roomId";
 const history=" const attendanceData=await api('/api/attendance'+q);";
 if(js.split(start).length!==2||js.split(end).length!==2||
    !js.includes(timetable)||!js.includes(roster)||!js.includes(history)){
  console.warn('RD_CARE_ATTENDANCE_STAGED_LAYOUT_VARIANT');
  return js;
 }
 const staged=[
  start,
  ' // RD_CARE_ATTENDANCE_STAGED_V1',
  " let rdStage='กำลังตรวจสอบสิทธิ์และห้องเรียน';",
  " const setRdStage=value=>{rdStage=value;const el=$('#rdAttendanceLoading');if(el)el.textContent=value};",
  " mount('<section class=\"card stack\" role=\"status\" aria-live=\"polite\"><h2>กำลังเปิดเช็กชื่อ</h2><p id=\"rdAttendanceLoading\">กำลังตรวจสอบสิทธิ์และห้องเรียน</p></section>');",
  " try{"
 ].join('\n');
 js=js.replace(start,staged);
 js=js.replace(timetable,"  setRdStage('กำลังโหลดตารางสอน');\n"+timetable);
 js=js.replace(roster," setRdStage('กำลังโหลดรายชื่อนักเรียน');\n"+roster);
 js=js.replace(history," setRdStage('กำลังโหลดข้อมูลเช็กชื่อที่บันทึกไว้');\n"+history);
 js=js.replace(end,[
  " setRdStage('กำลังแสดงรายชื่อนักเรียน');",
  " renderAttendance();",
  " }catch(error){",
  "  if(requestId!==attendanceRequestId||state.tab!==tab||state.date!==date||state.kind!==kind)return;",
  "  console.error('RD_CARE_ATTENDANCE_LOAD_FAILED',{stage:rdStage,kind,tab},error);",
  "  const cause=String(error?.message||'ไม่สามารถโหลดข้อมูลได้');",
  "  mount('<section class=\"card stack\" role=\"alert\"><h2>เปิดเช็กชื่อไม่สำเร็จ</h2>'+",
  "   '<p>ขั้นตอน: '+esc(rdStage)+'</p><p class=\"warn\">'+esc(cause)+'</p>'+",
  "   '<button type=\"button\" class=\"button\" id=\"rdAttendanceRetry\">ลองโหลดเช็กชื่ออีกครั้ง</button></section>');",
  "  $('#rdAttendanceRetry')?.addEventListener('click',()=>safeRun(loadAttendance));",
  " }",
  "}",
  "function statusCounts(){"
 ].join('\n'));
 return js;
}

function patchStaffMenuDelegation(input){
 const js=String(input);
 if(js.includes('RD_CARE_STAFF_MENU_DELEGATE_V1'))return js;
 const navBinding=/^[ \t]*[^\n]*\('\[data-tab\]'\)\.forEach\(btn=>btn\.addEventListener\('click',\(\)=>safeRun\(\(\)=>showTab\(btn\.dataset\.tab\)\)\)\);/m;
 if(!navBinding.test(js)){console.warn('RD_STAFF_MENU_BINDING_ANCHOR_MISSING');return js}
 const replacement=[
  ' // RD_CARE_STAFF_MENU_DELEGATE_V1',
  ' if(!window.__rdCareStaffMenuBound){',
  '  window.__rdCareStaffMenuBound=true;',
  "  document.addEventListener('click',event=>{",
  "   const button=event.target?.closest?.('button[data-tab]');",
  "   if(!button||button.disabled)return;",
  "   const app=document.getElementById('app');",
  "   const ownNav=button.closest('.rd-mobile-bar,.rd-mobile-sheet');",
  "   const onBodyMobileNav=ownNav?.parentElement===document.body&&ownNav.dataset.rdCareFloating==='v3';",
  "   if(!(app?.contains(button)||onBodyMobileNav))return;",
  '   const tab=button.dataset.tab;',
  '   if(!tab)return;',
  '   event.preventDefault();',
  '   safeRun(()=>showTab(tab));',
  '  });',
  ' }'
 ].join('\n');
 return js.replace(navBinding,replacement);
}

function patchPortalUi(input){
 // Old RAR revisions differ slightly in whitespace and optional modules.
 // A missing optional patch must NEVER turn this JS import into an HTTP 500.
 let js=input;
 const fixes=[];
 js=js.replace(/\bawait\s+(?:guardianPush|studentPush)\.disable\s*\([^;\n]*\)/g,()=>{
  fixes.push('disable-push');return 'await Promise.resolve()';
 });
 const logout=/try\s*\{\s*if\s*\(\s*state\.token\s*\)\s*await\s+call\s*\(\s*['"]\/api\/portal\/auth\/logout['"]\s*,\s*\{\s*method\s*:\s*['"]POST['"]\s*,\s*body\s*:\s*\{\s*\}\s*\}\s*\)\s*;?\s*\}\s*catch\s*\{\s*\}/;
 if(logout.test(js)){
  js=js.replace(logout,"try{if(state.token)await call('/api/portal/auth/logout',{method:'POST',body:{}})}catch(error){if(!state.token){showLogin(state.role);return}message('ออกจากระบบยังไม่สำเร็จ: '+error.message,true);return}");
  fixes.push('logout-error');
 }
 const inbox=/state\.account\?\.role\s*===\s*['"]student['"]\s*\?\s*call\s*\(\s*['"]\/api\/portal\/messages['"]\s*\)\s*:\s*Promise\.resolve\(\s*\{\s*items\s*:\s*\[\s*\]\s*,\s*unread\s*:\s*0\s*\}\s*\)/;
 if(inbox.test(js)){
  // A partial deployment must not block the student's attendance records.
  // Show the real inbox error instead of treating it as no messages.
  js=js.replace(inbox,"state.account?.role==='student'?call('/api/portal/messages').catch(error=>({items:[],unread:0,load_error:String(error?.message||'ไม่สามารถโหลดกล่องข้อความได้')})):Promise.resolve({items:[],unread:0})");
  fixes.push('messages-graceful-real');
 }
 const render=/state\.messages\s*=\s*inbox\.items\s*\|\|\s*\[\s*\]\s*;\s*state\.messageUnread\s*=\s*Number\(\s*inbox\.unread\s*\)\s*\|\|\s*0\s*;\s*renderDashboard\(\s*\)\s*;/;
 if(render.test(js)){
  js=js.replace(render,match=>match+"\n   if(inbox.load_error)message('โหลดกล่องข้อความไม่สำเร็จ: '+inbox.load_error,true);");
  fixes.push('message-render-error');
 }
 // The first button in the login form is "show password", NOT submit.
 // Disable the real submit control to prevent two failed login POSTs.
 // Render the actual backend error as a useful Thai status, never swallow 401.
 // Put feedback beside the Submit button, not below many links off screen.
 const backBinding="   select('#portalBack')?.addEventListener('click',onStaffLogin);";
 if(js.includes(backBinding)&&!js.includes('RD_PORTAL_LOGIN_VISIBLE_STATUS_V1')){
  js=js.replace(backBinding,[
   "   // RD_PORTAL_LOGIN_VISIBLE_STATUS_V1",
   "   const submit=select('#portalLoginForm button[type=\"submit\"]');",
   "   const feedback=select('#portalMessage');",
   "   if(submit&&feedback){",
   "    submit.insertAdjacentElement('afterend',feedback);",
   "    feedback.setAttribute('role','alert');",
   "   }",
   backBinding
  ].join('\n'));
  fixes.push('login-visible-feedback');
 }
 const loginStart="select('#portalLoginForm').addEventListener('submit',async e=>{";
 const loginEnd=" function showPasswordChange(){";
 const start=js.indexOf(loginStart),end=js.indexOf(loginEnd,start);
 if(start>=0&&end>start){
  let handler=js.slice(start,end);
  const oldStart="e.preventDefault();const form=e.currentTarget,button=form.querySelector('button');button.disabled=true;";
  const newStart=[
   "e.preventDefault();const form=e.currentTarget,button=form.querySelector('button[type=\"submit\"]');",
   "if(!button||button.disabled)return;",
   "button.disabled=true;const buttonLabel=button.textContent;",
   "button.textContent='กำลังตรวจสอบบัญชี…';",
   "message('กำลังตรวจสอบบัญชี…');"
  ].join('');
  const oldEnd="}catch(error){message(error.message,true)}finally{if(button.isConnected)button.disabled=false}";
  const newEnd=[
   "}catch(error){",
   "const code=String(error?.message||'');",
   "const label=code==='invalid_credentials'?",
   "'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง หรือบัญชีนี้ยังไม่พร้อมใช้งาน กรุณาตรวจสอบบัญชีที่โรงเรียนออกให้':",
   "code==='login_temporarily_locked'?",
   "'มีการเข้าสู่ระบบผิดหลายครั้ง บัญชีถูกล็อกชั่วคราว กรุณารอประมาณ 15 นาทีแล้วลองใหม่':",
   "code==='invalid_login'?",
   "'รูปแบบชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง กรุณาตรวจสอบข้อมูลที่กรอก':",
   "code==='invalid_portal_role'?",
   "'บัญชีนี้ไม่ตรงกับหน้าประเภทผู้ใช้ที่เลือก':",
   "code==='portal_login_timeout'?",
   "'เซิร์ฟเวอร์ตอบกลับช้าเกินไป กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่':",
   "code==='Failed to fetch'?",
   "'ไม่สามารถติดต่อเซิร์ฟเวอร์ได้ กรุณาตรวจสอบการเชื่อมต่อ':",
   "code||'ไม่สามารถเข้าสู่ระบบได้ กรุณาลองใหม่';",
   "message(label,true);",
   "select('#portalMessage')?.scrollIntoView?.({block:'nearest'});",
   "}finally{if(button.isConnected){button.disabled=false;button.textContent=buttonLabel}}"
  ].join('');
  if(handler.includes(oldStart)&&handler.includes(oldEnd)){
   handler=handler.replace(oldStart,newStart).replace(oldEnd,newEnd);
   js=js.slice(0,start)+handler+js.slice(end);
   fixes.push('portal-login-submit-status');
  }
 }
 // Bound login requests only; never let a failed network call make the
 // submit button appear permanently disabled. No automatic retry or POST.
 const oldFetch="const response=await fetch(API_BASE_URL+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store'});";
 const newFetch=[
  "const loginRequest=path==='/api/portal/auth/login';",
  "const loginAbort=loginRequest?new AbortController():null;",
  "const loginTimer=loginAbort?setTimeout(()=>loginAbort.abort(),15000):null;",
  "let response;",
  "try{response=await fetch(API_BASE_URL+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',...(loginAbort?{signal:loginAbort.signal}:{})})}",
  "catch(error){if(loginAbort?.signal.aborted)throw Error('portal_login_timeout');throw error}",
  "finally{if(loginTimer!==null)clearTimeout(loginTimer)}"
 ].join('');
 if(js.includes(oldFetch)){
  js=js.replace(oldFetch,newFetch);
  fixes.push('portal-login-timeout');
 }
 return {text:js,complete:fixes.includes('logout-error')&&fixes.includes('messages-graceful-real')&&fixes.includes('message-render-error')&&fixes.filter(x=>x==='disable-push').length>=2};
}


// Optional scoring menu is an additive UI enhancement. Older RAR versions
// and partially uploaded LAB releases must keep login/attendance working.
// Apply all four insertions atomically, or none; never throw HTTP 500.

// Adjustment is an optional LAB UI adaptation. The school may be running a
// slightly different original RAR copy; never take down all ESM imports when
// the one-time code injection cannot find the expected source anchors.
// Crucially, the MariaDB API still REQUIRES a UUID for writes, so a skipped
// adaptation fails closed rather than creating duplicate adjustment credits.

function patchScoreRecordingUi(source){
 const js=String(source).replace(/\r\n?/g,'\n');
 const old="getUser()?.role==='teacher'&&Number(getUser()?.student_affairs)===1";
 const fixed="['teacher','staff'].includes(getUser()?.role)&&Number(getUser()?.student_affairs)===1";
 if(!js.includes(old))return {text:js,enabled:false,reason:'original_ui_variant'};
 return {text:js.replace(old,()=>fixed),enabled:true,reason:'installed'};
}
function patchScoreHistoryUi(source){
 const js=String(source).replace(/\r\n?/g,'\n');
 const old='scoreDate(row.created_at)';
 const warningMarker='Number(row.warning_no)>0';
 if(!js.includes(old)||!js.includes(warningMarker))
  return {text:js,enabled:false,reason:'original_ui_variant'};
 // Keep date conversion and warnings as a paired optional change.
 const fixed='row.record_date?scoreSchoolDate(row.record_date):scoreDate(row.created_at)';
 const format="const scoreSchoolDate=value=>{const d=String(value||'').slice(0,10);"+
  "if(!/^\\d{4}-\\d{2}-\\d{2}$/.test(d))return scoreDate(value);"+
  "return new Intl.DateTimeFormat('th-TH',{timeZone:'UTC',day:'numeric',month:'short',year:'numeric'}).format(new Date(d+'T00:00:00.000Z'))};\n";
 const text=format+js.replaceAll(warningMarker,'(Number(row.warning_no)>0&&Number(row.points)===0)')
  .replace(old,()=>fixed);
 return {text,enabled:true,reason:'installed'};
}

function patchAdjustmentUi(source){
 const js=String(source).replace(/\r\n?/g,'\n');
 const oldState="rules:[],picked:new Map(),reason:'',ruleId:'',preview:null";
 const newState="rules:[],picked:new Map(),reason:'',ruleId:'',preview:null,pendingFingerprint:'',pendingRequestId:null";
 const oldSubmit="    const result=await api('/api/affairs/behavior/adjust/bulk',{method:'POST',\n     body:{student_ids:ids,adjustment_rule_id:ruleId,reason:state.reason},timeoutMs:30000});";
 const newSubmit="    const fingerprint=JSON.stringify([ids.slice().sort((a,b)=>a-b),ruleId,state.reason]);\n"+
  "    if(state.pendingFingerprint!==fingerprint||!state.pendingRequestId){state.pendingFingerprint=fingerprint;state.pendingRequestId=crypto.randomUUID()}\n"+
  "    const result=await api('/api/affairs/behavior/adjust/bulk',{method:'POST',\n"+
  "     body:{student_ids:ids,adjustment_rule_id:ruleId,reason:state.reason,request_id:state.pendingRequestId},timeoutMs:30000});\n"+
  "    state.pendingFingerprint='';state.pendingRequestId=null;";
 if(!js.includes(oldState)||!js.includes(oldSubmit)){
  return {text:js,enabled:false,reason:'original_ui_variant'};
 }
 // Apply BOTH changes or NEITHER, so no unpaired UI edit breaks startup.
 const text=js.replace(oldState,()=>newState).replace(oldSubmit,()=>newSubmit);
 return {text,enabled:true,reason:'installed'};
}


function patchAdjustmentLoaderApp(source){
 // A static ES import is part of the browser's startup dependency graph.
 // It must not block Login/Daily/Period when the optional adjustment module
 // fails with 500 or was not uploaded. Load only after opening its menu.
 const js=String(source).replace(/\r\n?/g,'\n');
 const importAnchor="import {createBehaviorAdjustment} from './behavior-adjustment.js';";
 const instanceAnchor="const behaviorAdjustment=createBehaviorAdjustment({api,mount,safeRun,toast,rooms:()=>state.rooms,\n getRoomId:()=>state.roomId,setRoomId:id=>{state.roomId=id},getTab:()=>state.tab,escapeHtml:esc,scorePopup});";
 if(!js.includes(importAnchor)||!js.includes(instanceAnchor))
  return {text:js,enabled:false,reason:'original_ui_variant'};
 const safeInstance=[
  'let adjustmentInstance=null;',
  'const behaviorAdjustment={async load(){',
  ' try{',
  "  if(!adjustmentInstance){const module=await import('./behavior-adjustment.js');",
  '   adjustmentInstance=module.createBehaviorAdjustment({api,mount,safeRun,toast,rooms:()=>state.rooms,',
  '    getRoomId:()=>state.roomId,setRoomId:id=>{state.roomId=id},getTab:()=>state.tab,escapeHtml:esc,scorePopup});}',
  '  return await adjustmentInstance.load();',
  ' }catch(error){',
  "  console.error('[RD_CONNECT_LAB] adjustment module lazy load failed',error);",
  "  mount('<section class=\"card stack\"><h2>ยังไม่สามารถเปิดเมนูปรับพฤติกรรม (LAB)</h2><p>โมดูลปรับพฤติกรรมโหลดไม่สำเร็จ แต่เมนูเช็กชื่อและระบบอื่นยังใช้งานได้</p></section>');",
  "  toast('ยังไม่สามารถเปิดเมนูปรับพฤติกรรมได้ กรุณาตรวจสอบไฟล์บนเซิร์ฟเวอร์',true);",
  ' }',
  '}};'
 ].join('\n');
 return {text:js.replace(importAnchor,'').replace(instanceAnchor,()=>safeInstance),
  enabled:true,reason:'lazy'};
}

function patchScorePolicyApp(source,available=true,live=false){
 const js=String(source).replace(/\r\n?/g,'\n');
 const anchors=[
  "const adminStudentState={",
  "['adjustment','บันทึกการปรับพฤติกรรม','🌱'],['good','คะแนนความดี','⭐']",
  " if(tab==='adjustment')return behaviorAdjustment.load();"
 ];
 if(!available)return {text:js,enabled:false,reason:'module_missing'};
 if(!anchors.every(value=>js.includes(value)))
  return {text:js,enabled:false,reason:'original_ui_variant'};
 const [instanceAnchor,navAnchor,showAnchor]=anchors;
 let out=js;
 // Never add a static ESM import or execute optional policy UI during app.js
 // startup: a missing/incomplete upload must NOT strand the login screen.
 // Load the module only when an authorized user opens its menu.
 out=out.replace(instanceAnchor,value=>
  "let scorePolicyLab=null;\n"+
  "async function loadScorePolicyLab(){\n"+
  " try{\n"+
  "  if(!scorePolicyLab){const module=await import('./score-policy-lab.js');\n"+
  "   scorePolicyLab=module.createLabScorePolicy({api,mount,safeRun,toast,getTab:()=>state.tab});}\n"+
  "  return await scorePolicyLab.load();\n"+
  " }catch(error){\n"+
  "  mount('<section class=\"card stack\"><h2>ยังไม่สามารถเปิดจัดการเกณฑ์คะแนน (LAB)</h2><p>โมดูลเสริมนี้ยังโหลดไม่สำเร็จ โปรดตรวจสอบไฟล์ score-policy-lab.js แล้วลองอีกครั้ง</p></section>');\n"+
  "  console.error('[RD_CONNECT_LAB] score policy lazy load failed',error);\n"+
  " }\n"+
  "}\n"+value);
 out=out.replace(navAnchor,()=> "['adjustment','บันทึกการปรับพฤติกรรม','🌱'],...((state.user?.role==='admin'||Number(state.user?.student_affairs)===1)?[['scorePolicyLab','จัดการเกณฑ์คะแนน"+(live?'':' (LAB)')+"','⚙️']]:[]),['good','คะแนนความดี','⭐']");
 out=out.replace(showAnchor,value=>value+
  "\n if(tab==='scorePolicyLab'){\n  if(state.user?.role!=='admin'&&Number(state.user?.student_affairs)!==1){state.tab='dashboard';toast('เฉพาะฝ่ายกิจการและผู้ดูแลระบบ',true);return loadDashboard()}\n  return loadScorePolicyLab();\n }");
 return {text:out,enabled:true,reason:'installed'};
}

// Face camera is a camera-only, read-only demo. Administrators receive the
// V3 pilot by default; other authorized affairs staff require explicit opt-in.
// Set RD_FACE_PILOT_ENABLED=0 to disable the pilot completely (rollback).
function facePilotMode(env={}){
 const value=env.RD_FACE_PILOT_ENABLED;
 if(value===undefined||value==='')return 'admin';
 if(value==='1')return 'all';
 return 'off'; // unknown values fail closed
}
function preview(req,res,uri,cfg,baseHeaders,answer){
 if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1')return answer(res,404,{ok:false,error:'not_found'});
 if(req.method!=='GET'&&req.method!=='HEAD')return answer(res,405,{ok:false,error:'method_not_allowed'});
 const pathname=uri.pathname;
 // A trailing slash is needed so original relative CSS and ES module URLs stay under the preview route.
 if(pathname==='/original-ui'){res.writeHead(308,{...baseHeaders(),Location:(cfg.mount==='/'?'':cfg.mount)+'/original-ui/','Cache-Control':'no-store'});res.end();return true}
 if(pathname!=='/original-ui'&&pathname!=='/original-ui/'&&!pathname.startsWith('/original-ui/'))return false;
 let name=pathname.slice('/original-ui/'.length);
 if(pathname==='/original-ui'||pathname==='/original-ui/'||name==='')name='index.html';
 if(!/^[a-zA-Z0-9_./-]+$/.test(name)||name.split('/').some(s=>s===''||s==='.'||s==='..'||s.startsWith('.')))return answer(res,404,{ok:false,error:'not_found'});
 const compat=cfg.env.RD_LEGACY_AUTH_PREVIEW==='1';
 // The school frontend ships a CSP <meta> as well as the server's CSP
 // response header. Both policies are enforced, so both must allow WASM.
 // Limit this to LIVE V3 staff documents while the camera pilot is enabled.
 const loginQuery=new URL(req.url,'https://local.invalid').searchParams;
 const facePilotStaffDocument=name==='index.html'&&compat&&
  cfg.env.RD_OPERATION_MODE==='live'&&cfg.env.RD_CARE_UI_VERSION==='v3'&&
  facePilotMode(cfg.env)!=='off'&&
  !['student','guardian'].includes(loginQuery.get('login'))&&
  loginQuery.get('rd_safe')!=='1';
 if(name==='compat-status.json'){
  if(cfg.env.RD_OPERATION_MODE==='live')return answer(res,404,{ok:false,error:'not_found'});
  // Public LAB-only operational probe: no credentials, environment values,
  // student data, database information or paths are disclosed.
  let source='missing',adapter='unknown';
  try{
   const raw=fs.readFileSync(path.resolve(root,'behavior-adjustment.js'),'utf8');
   source='present';
   adapter=patchAdjustmentUi(raw).reason;
  }catch{adapter='unavailable'}
  const data=Buffer.from(JSON.stringify({ok:true,version:LEGACY_RECOVERY_VERSION,
   adjustment_source:source,adjustment_adapter:adapter,
   adjustment_app_dependency:'lazy'}));
  res.writeHead(200,{...baseHeaders(),'Content-Type':'application/json; charset=utf-8',
   'X-RD-Legacy-Recovery':LEGACY_RECOVERY_VERSION,
   'Cache-Control':'no-store','Content-Length':data.length});
  res.end(req.method==='HEAD'?undefined:data);return true;
 }
 // Isolated optional account password UI: not imported by the Login module.
 // Missing/failed add-on must leave the rest of RD CONNECT fully operable.
 // Separate adviser readiness/bulk assignment panel: optional classic JS.
 // A missing add-on cannot affect the mandatory school Login module.
 if(name==='advisor-coverage-addon.js'){
  if(!compat||cfg.env.RD_OPERATION_MODE!=='live')
   return answer(res,404,{ok:false,error:'not_found'});
  let data;try{data=fs.readFileSync(path.resolve(__dirname,'legacy-advisor-coverage-addon.js'))}
  catch{return answer(res,404,{ok:false,error:'not_found'})}
  res.writeHead(200,{...baseHeaders(),'Content-Type':types['.js'],
   'Cache-Control':'no-store','Content-Length':data.length});
  res.end(req.method==='HEAD'?undefined:data);return true;
 }
 // Optional enhancement to the EXISTING administrator personnel import center.
 // Failure or partial upload must never block the required Login module.
 // Optional local BIFF8 parser for the school's unchanged teacher.xls template.
 // Failure/missing partial upload returns 404 and never blocks Login.
 // Optional single personnel Excel .xls template generator with instructions.
 if(name==='personnel-template-xls.js'){
  if(!compat||cfg.env.RD_OPERATION_MODE!=='live')
   return answer(res,404,{ok:false,error:'not_found'});
  let data;try{data=fs.readFileSync(path.resolve(__dirname,'legacy-personnel-template-xls.js'))}
  catch{return answer(res,404,{ok:false,error:'not_found'})}
  res.writeHead(200,{...baseHeaders(),'Content-Type':types['.js'],
   'Cache-Control':'no-store','Content-Length':data.length});
  res.end(req.method==='HEAD'?undefined:data);return true;
 }
 // Optional presentation-only CSS overlay for the LIVE original RAR UI.
 // Reads no credentials/DB data and never executes JavaScript. A missing file
 // or interrupted upload must not break Login, Passenger or any existing menu.
 // Additive school photo manager. Missing add-on never blocks existing login.
 if(['student-photo-addon.js','student-photo-addon.css','student-photo-display.js'].includes(name)){
  if(!compat||cfg.env.RD_OPERATION_MODE!=='live')
   return answer(res,404,{ok:false,error:'not_found'});
  const asset=path.resolve(__dirname,name==='student-photo-addon.js'?
   'rd-care-student-photos-addon.js':name==='student-photo-display.js'?
   'rd-care-student-photo-display.js':'rd-care-student-photos.css');
  let data;try{data=fs.readFileSync(asset)}catch{return answer(res,404,{ok:false,error:'not_found'})}
  res.writeHead(200,{...baseHeaders(),'Content-Type':types[path.extname(asset)],
   'Cache-Control':'no-store','Content-Length':data.length});
  res.end(req.method==='HEAD'?undefined:data);return true;
 }
 // DMC student history: optional staff-only UI with independent XLSX reader.
 // Missing files never block login or the school's existing modules.
 if(['dmc-history-addon.js','dmc-history.css','dmc-xlsx-reader.js'].includes(name)){
  if(!compat||cfg.env.RD_OPERATION_MODE!=='live')
   return answer(res,404,{ok:false,error:'not_found'});
  const filename=name==='dmc-history-addon.js'?'rd-care-dmc-history-addon.js':
   name==='dmc-history.css'?'rd-care-dmc-history.css':'rd-care-dmc-xlsx-reader.js';
  const file=path.resolve(__dirname,filename);
  let data;try{data=fs.readFileSync(file)}catch{return answer(res,404,{ok:false,error:'not_found'})}
  res.writeHead(200,{...baseHeaders(),'Content-Type':types[path.extname(file)],
   'Cache-Control':'no-store','Content-Length':data.length});
  res.end(req.method==='HEAD'?undefined:data);return true;
 }
 // Visual attendance reports are optional staff UI; missing files never block Login.
 if(['attendance-report-addon.js','attendance-report.css','attendance-print.css'].includes(name)){
  if(!compat||cfg.env.RD_OPERATION_MODE!=='live')
   return answer(res,404,{ok:false,error:'not_found'});
  const reportAssets={
   'attendance-report-addon.js':'rd-care-attendance-visual-addon.js',
   'attendance-report.css':'rd-care-attendance-showcase.css',
   'attendance-print.css':'rd-care-attendance-print.css'
  };
  const asset=path.resolve(__dirname,reportAssets[name]);
  let data;try{data=fs.readFileSync(asset)}catch{return answer(res,404,{ok:false,error:'not_found'})}
  res.writeHead(200,{...baseHeaders(),'Content-Type':types[path.extname(asset)],
   'Cache-Control':'no-store','Content-Length':data.length});
  res.end(req.method==='HEAD'?undefined:data);return true;
 }
 // Modern Thai V7 visual layer. No remote fonts, database changes or UI script.
 // Sarabun reference skin: self-hosted CSS, Google Fonts Sarabun only.
 // Global theme switch assets. Additional files never block core login.
 // Optional category palettes; never interrupt login or Admin if missing.
 // Optional white theme skin, loaded only in live compatibility UI.
 // Optional lightweight LIVE launch screen. No authentication or app bootstrap changes.
 if(['launch-screen.css','launch-screen.js'].includes(name)){
  if(!compat||cfg.env.RD_OPERATION_MODE!=='live')
   return answer(res,404,{ok:false,error:'not_found'});
  const filename=name==='launch-screen.css'?
   'rd-care-launch-screen.css':'rd-care-launch-screen.js';
  let data;try{data=fs.readFileSync(path.resolve(__dirname,filename))}
  catch{return answer(res,404,{ok:false,error:'not_found'})}
  res.writeHead(200,{...baseHeaders(),'Content-Type':types[path.extname(filename)],
   'Cache-Control':'no-store','Content-Length':data.length});
  res.end(req.method==='HEAD'?undefined:data);return true;
 }
 if(name==='white-theme.css'){
  if(!compat||cfg.env.RD_OPERATION_MODE!=='live')
   return answer(res,404,{ok:false,error:'not_found'});
  let data;try{data=fs.readFileSync(path.resolve(__dirname,'rd-care-white-theme.css'))}
  catch{return answer(res,404,{ok:false,error:'not_found'})}
  res.writeHead(200,{...baseHeaders(),'Content-Type':types['.css'],
   'Cache-Control':'no-store','Content-Length':data.length});
  res.end(req.method==='HEAD'?undefined:data);return true;
 }
 // Optional LIVE mobile viewport correction; a missing add-on never
 // affects staff, guardian, student login, attendance or mobile navigation.
 if(['mobile-bottom-stability.css','mobile-bottom-stability.js'].includes(name)){
  if(!compat||cfg.env.RD_OPERATION_MODE!=='live')
   return answer(res,404,{ok:false,error:'not_found'});
  const filename=name==='mobile-bottom-stability.css'?
   'rd-care-mobile-bottom-stability.css':'rd-care-mobile-bottom-stability.js';
  let data;try{data=fs.readFileSync(path.resolve(__dirname,filename))}
  catch{return answer(res,404,{ok:false,error:'not_found'})}
  res.writeHead(200,{...baseHeaders(),'Content-Type':types[path.extname(filename)],
   'Cache-Control':'no-store','Content-Length':data.length});
  res.end(req.method==='HEAD'?undefined:data);return true;
 }
 if(['school-theme.js','school-theme.css'].includes(name)){
  if(!compat||cfg.env.RD_OPERATION_MODE!=='live')
   return answer(res,404,{ok:false,error:'not_found'});
  const filename=name==='school-theme.js'?'rd-care-school-theme-live.js':'rd-care-school-theme-live.css';
  let data;try{data=fs.readFileSync(path.resolve(__dirname,filename))}
  catch{return answer(res,404,{ok:false,error:'not_found'})}
  res.writeHead(200,{...baseHeaders(),'Content-Type':types[path.extname(filename)],
   'Cache-Control':'no-store','Content-Length':data.length});
  res.end(req.method==='HEAD'?undefined:data);return true;
 }
 // Tailwind pilot is a separate, compiled CSS asset; never change existing
 // theme routing or role-specific login paths. No browser-side CDN.
 if(name==='tailwind-ui.css'){
  if(!compat||cfg.env.RD_OPERATION_MODE!=='live')
   return answer(res,404,{ok:false,error:'not_found'});
  let data;try{data=fs.readFileSync(path.resolve(__dirname,'rd-care-tailwind-live.css'))}
  catch{return answer(res,404,{ok:false,error:'not_found'})}
  res.writeHead(200,{...baseHeaders(),'Content-Type':types['.css'],
   'Cache-Control':'no-store','Content-Length':data.length});
  res.end(req.method==='HEAD'?undefined:data);return true;
 }
 // Modern School Management Dashboard — local fonts, icon data and UI.
 // Allow only exact static assets; no database and no new API endpoints.
 if(['modern-school.css','modern-lucide-icons.js','modern-school-ui.js','modern-school-v2.css','modern-school-v2.js'].includes(name)){
  if(!compat||cfg.env.RD_OPERATION_MODE!=='live')
   return answer(res,404,{ok:false,error:'not_found'});
  const assets={
   'modern-school.css':'rd-care-modern-school.css',
   'modern-lucide-icons.js':'rd-care-modern-icons-data.js',
   'modern-school-ui.js':'rd-care-modern-school-ui.js',
   'modern-school-v2.css':'rd-care-modern-school-v2.css',
   'modern-school-v2.js':'rd-care-modern-school-v2.js'
  };
  let data;
  try{data=fs.readFileSync(path.resolve(__dirname,assets[name]))}
  catch{return answer(res,404,{ok:false,error:'not_found'})}
  res.writeHead(200,{...baseHeaders(),
   'Content-Type':types[name.endsWith('.css')?'.css':'.js'],
   'Cache-Control':'no-store','Content-Length':data.length});
  res.end(req.method==='HEAD'?undefined:data);return true;
 }
 // V3-only assets: fail closed when the runtime flag is not enabled.
 const uiV3Assets={
  'app-shell-v3.css':'rd-care-app-shell-v3.css',
  'dashboard-v3.css':'rd-care-dashboard-v3.css',
  'components-v3.css':'rd-care-components-v3.css',
  'mobile-v3.css':'rd-care-mobile-v3.css',
  'ui-v3.js':'rd-care-ui-v3.js'
 };
 if(Object.prototype.hasOwnProperty.call(uiV3Assets,name)){
  if(!compat||cfg.env.RD_OPERATION_MODE!=='live'||cfg.env.RD_CARE_UI_VERSION!=='v3')
   return answer(res,404,{ok:false,error:'not_found'});
  let bytes;
  try{bytes=fs.readFileSync(path.resolve(__dirname,uiV3Assets[name]))}
  catch{return answer(res,404,{ok:false,error:'not_found'})}
  res.writeHead(200,{...baseHeaders(),'Content-Type':types[name.endsWith('.css')?'.css':'.js'],
   'Cache-Control':'no-store','Content-Length':bytes.length});
  res.end(req.method==='HEAD'?undefined:bytes);return true;
 }
 // Staff-only detector readiness; no school/student data is accessed.
 // JSON is useful for operator troubleshooting, ESM lets the pilot diagnose a
 // failed local WASM import without introducing any outbound camera requests.
 if(name==='face-pilot-ready.json'||name==='face-pilot-ready.mjs'){
  if(!compat||cfg.env.RD_OPERATION_MODE!=='live'||cfg.env.RD_CARE_UI_VERSION!=='v3'||
     facePilotMode(cfg.env)==='off')return answer(res,404,{ok:false,error:'not_found'});
  const ready=require('./rd-care-face-readiness.cjs').inspect(__dirname);
  const moduleMode=name.endsWith('.mjs');
  const body=Buffer.from(moduleMode?'export default Object.freeze('+JSON.stringify(ready)+');\n':
   JSON.stringify(ready)+'\n');
  res.writeHead(200,{...baseHeaders(),
   'Content-Type':moduleMode?'text/javascript; charset=utf-8':'application/json; charset=utf-8',
   'Cache-Control':'no-store','Content-Length':body.length});
  res.end(req.method==='HEAD'?undefined:body);return true;
 }
 // Explicit allowlist for the locally prepared MediaPipe runtime. Browser never
 // loads JS, WASM or the face model from a CDN or sends camera frames to a server.
 const faceVisionAssets={
  'face-pilot-mediapipe.mjs':'rd-care-face-pilot-mediapipe.mjs',
  'face-vision/vision_bundle.mjs':'vision_bundle.mjs',
  'face-vision/wasm/vision_wasm_internal.js':'vision_wasm_internal.js',
  'face-vision/wasm/vision_wasm_internal.wasm':'vision_wasm_internal.wasm',
  'face-vision/wasm/vision_wasm_module_internal.js':'vision_wasm_module_internal.js',
  'face-vision/wasm/vision_wasm_module_internal.wasm':'vision_wasm_module_internal.wasm',
  'face-vision/blaze_face_short_range.tflite':'blaze_face_short_range.tflite'
 };
 if(Object.hasOwn(faceVisionAssets,name)){
  if(!compat||cfg.env.RD_OPERATION_MODE!=='live'||cfg.env.RD_CARE_UI_VERSION!=='v3'||
     facePilotMode(cfg.env)==='off')return answer(res,404,{ok:false,error:'not_found'});
  const asset=name==='face-pilot-mediapipe.mjs'?
   path.resolve(__dirname,faceVisionAssets[name]):
   path.resolve(__dirname,'rd-care-face-assets',faceVisionAssets[name]);
  let bytes;
  try{bytes=fs.readFileSync(asset)}
  catch{return answer(res,404,{ok:false,error:'face_model_not_installed'})}
  const mime=name.endsWith('.wasm')?'application/wasm':
   name.endsWith('.tflite')?'application/octet-stream':'text/javascript; charset=utf-8';
  res.writeHead(200,{...baseHeaders(),'Content-Type':mime,
   // These version-pinned public model/runtime bytes contain no school data.
   'Cache-Control':name.startsWith('face-vision/')?'public, max-age=86400':'no-store',
   'Content-Length':bytes.length});
  res.end(req.method==='HEAD'?undefined:bytes);return true;
 }
 // Human browser model files are served from this installation ONLY.
 // Never fall back to public CDN at runtime or permit traversal/dynamic paths.
 if(name==='faceapi-ready.json'){
  if(!compat||cfg.env.RD_OPERATION_MODE!=='live'||cfg.env.RD_CARE_UI_VERSION!=='v3'||
     facePilotMode(cfg.env)==='off'||cfg.env.RD_FACE_API_CAMERA_ENABLED!=='1')
   return answer(res,404,{ok:false,error:'not_found'});
  const bytes=Buffer.from(JSON.stringify(require('./rd-care-faceapi-readiness.cjs').inspect()));
  res.writeHead(200,{...baseHeaders(),'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Content-Length':bytes.length});
  res.end(req.method==='HEAD'?undefined:bytes);return true;
 }
 const faceApiAssets={
  'faceapi-camera.js':['rd-care-faceapi-camera.js','text/javascript; charset=utf-8'],
  'faceapi-camera.css':['rd-care-faceapi-camera.css','text/css; charset=utf-8'],
  'faceapi-assets/face-api.js':['rd-care-faceapi-assets/face-api.js','text/javascript; charset=utf-8'],
  'faceapi-assets/tiny_face_detector_model-weights_manifest.json':['rd-care-faceapi-assets/tiny_face_detector_model-weights_manifest.json','application/json; charset=utf-8'],
  'faceapi-assets/tiny_face_detector_model.bin':['rd-care-faceapi-assets/tiny_face_detector_model.bin','application/octet-stream']
 };
 if(cfg.env.RD_FACE_DAILY_PILOT_ENABLED==='1'){
  faceApiAssets['school-gate.css']=['rd-school-gate.css','text/css; charset=utf-8'];
  faceApiAssets['face-daily.js']=['rd-face-daily.js','text/javascript; charset=utf-8'];
  for(const model of ['face_landmark_68_tiny_model','face_recognition_model']){
   for(const suffix of ['-weights_manifest.json','.bin']){
    const file=model+suffix;
    faceApiAssets['faceapi-assets/'+file]=['rd-care-faceapi-assets/'+file,suffix==='.bin'?'application/octet-stream':'application/json'];
   }
  }
 }
 if(Object.hasOwn(faceApiAssets,name)){
  if(!compat||cfg.env.RD_OPERATION_MODE!=='live'||cfg.env.RD_CARE_UI_VERSION!=='v3'||
     facePilotMode(cfg.env)==='off'||cfg.env.RD_FACE_API_CAMERA_ENABLED!=='1')
   return answer(res,404,{ok:false,error:'not_found'});
  const [file,mime]=faceApiAssets[name];
  let bytes;
  try{bytes=fs.readFileSync(path.resolve(__dirname,file))}
  catch{return answer(res,404,{ok:false,error:'faceapi_asset_missing'})}
  res.writeHead(200,{...baseHeaders(),'Content-Type':mime,'Cache-Control':'no-store','Content-Length':bytes.length});
  res.end(req.method==='HEAD'?undefined:bytes);return true;
 }
 const humanEnabled=cfg.env.RD_FACE_API_CAMERA_ENABLED!=='1'&&compat&&cfg.env.RD_OPERATION_MODE==='live'&&
  cfg.env.RD_CARE_UI_VERSION==='v3'&&
  cfg.env.RD_FACE_ENROLLMENT_ENABLED==='1'&&
  cfg.env.RD_FACE_RECOGNITION_ENABLED==='1'&&facePilotMode(cfg.env)!=='off';
 const humanAsset=name==='face-human/human.js'?'human.js':
  /^face-human\/models\/(blazeface|facemesh|faceres)\.(json|bin)$/.test(name)?
   name.split('/').at(-1):null;
 if(humanAsset){
  if(!humanEnabled)return answer(res,404,{ok:false,error:'not_found'});
  let bytes;
  try{bytes=fs.readFileSync(path.resolve(__dirname,'rd-care-human-assets',humanAsset))}
  catch{return answer(res,404,{ok:false,error:'face_recognition_model_not_installed'})}
  const mime=humanAsset.endsWith('.json')?'application/json; charset=utf-8':
   humanAsset.endsWith('.bin')?'application/octet-stream':'text/javascript; charset=utf-8';
  res.writeHead(200,{...baseHeaders(),'Content-Type':mime,
   'Cache-Control':'no-store','Content-Length':bytes.length});
  res.end(req.method==='HEAD'?undefined:bytes);return true;
 }
 // Explicit opt-in, read-only camera pilot: no biometric storage or write APIs.
 const facePilotFiles={
  'face-pilot.css':'rd-care-face-pilot.css',
  'face-pilot.js':'rd-care-face-pilot.js',
  'face-enrollment.js':'rd-care-face-enrollment-ui.js',
  'face-recognition.js':'rd-care-face-recognition-ui.js'
 };
 if(Object.prototype.hasOwnProperty.call(facePilotFiles,name)){
  if(name==='face-recognition.js'&&!humanEnabled)return answer(res,404,{ok:false,error:'not_found'});
  if(name==='face-enrollment.js'&&cfg.env.RD_FACE_ENROLLMENT_ENABLED!=='1')
   return answer(res,404,{ok:false,error:'not_found'});
  if(!compat||cfg.env.RD_OPERATION_MODE!=='live'||cfg.env.RD_CARE_UI_VERSION!=='v3'||
     facePilotMode(cfg.env)==='off')return answer(res,404,{ok:false,error:'not_found'});
  let bytes;
  try{bytes=fs.readFileSync(path.resolve(__dirname,facePilotFiles[name]))}
  catch{return answer(res,404,{ok:false,error:'not_found'})}
  res.writeHead(200,{...baseHeaders(),
   'Content-Type':types[name.endsWith('.css')?'.css':'.js'],
   'Cache-Control':'no-store','Content-Length':bytes.length});
  res.end(req.method==='HEAD'?undefined:bytes);return true;
 }
 // Clip-inspired RD Care visual overlay. Optional and served only in LIVE UI.
 // rd_safe=1 disables this layer for troubleshooting without affecting data.
 if(name==='kpi-reference-ui.css'){
  if(!compat||cfg.env.RD_OPERATION_MODE!=='live')
   return answer(res,404,{ok:false,error:'not_found'});
  let data;try{data=fs.readFileSync(path.resolve(__dirname,'rd-care-kpi-reference-ui-v1.css'))}
  catch{return answer(res,404,{ok:false,error:'not_found'})}
  res.writeHead(200,{...baseHeaders(),'Content-Type':types['.css'],
   'Cache-Control':'no-store','Content-Length':data.length});
  res.end(req.method==='HEAD'?undefined:data);return true;
 }
 // Reference-inspired LIVE visual overlay, scoped to existing staff/portal UI.
 // Emergency rd_safe=1 bypasses its link; no other route uses this CSS.
 if(name==='reference-layout.css'){
  if(!compat||cfg.env.RD_OPERATION_MODE!=='live')
   return answer(res,404,{ok:false,error:'not_found'});
  let data;try{data=fs.readFileSync(path.resolve(__dirname,'rd-care-reference-layout-v3.css'))}
  catch{return answer(res,404,{ok:false,error:'not_found'})}
  res.writeHead(200,{...baseHeaders(),'Content-Type':types['.css'],
   'Cache-Control':'no-store','Content-Length':data.length});
  res.end(req.method==='HEAD'?undefined:data);return true;
 }
 // Same-origin Executive Dashboard ES module (LIVE staff only).
 // Data access is separately checked on every authenticated API request.
 if(name==='executive-dashboard.css'){
  if(!compat||cfg.env.RD_OPERATION_MODE!=='live')
   return answer(res,404,{ok:false,error:'not_found'});
  let data;try{data=fs.readFileSync(path.resolve(__dirname,'rd-care-executive-dashboard.css'))}
  catch{return answer(res,404,{ok:false,error:'not_found'})}
  res.writeHead(200,{...baseHeaders(),'Content-Type':types['.css'],
   'Cache-Control':'no-store','Content-Length':data.length});
  res.end(req.method==='HEAD'?undefined:data);return true;
 }
 // LIVE-only read-only truancy report view and scoped stylesheet.
 if(['truancy-report.js','truancy-report.css'].includes(name)){
  if(!compat||cfg.env.RD_OPERATION_MODE!=='live')
   return answer(res,404,{ok:false,error:'not_found'});
  const file=name==='truancy-report.js'?'rd-care-truancy-report-ui.js':'rd-care-truancy-report.css';
  let bytes;try{bytes=fs.readFileSync(path.resolve(__dirname,file))}
  catch{return answer(res,404,{ok:false,error:'not_found'})}
  res.writeHead(200,{...baseHeaders(),'Content-Type':types[path.extname(file)],
   'Cache-Control':'no-store','Content-Length':bytes.length});
  res.end(req.method==='HEAD'?undefined:bytes);return true;
 }
 if(name==='executive-dashboard.js'){
  if(!compat||cfg.env.RD_OPERATION_MODE!=='live')
   return answer(res,404,{ok:false,error:'not_found'});
  let data;try{data=fs.readFileSync(path.resolve(__dirname,'rd-care-executive-dashboard-ui.js'))}
  catch{return answer(res,404,{ok:false,error:'not_found'})}
  res.writeHead(200,{...baseHeaders(),'Content-Type':types['.js'],
   'Cache-Control':'no-store','Content-Length':data.length});
  res.end(req.method==='HEAD'?undefined:data);return true;
 }
 // Inline SVG icon adapter used by all LIVE staff, student and guardian views.
 // Static same-origin JS; never affects the underlying feature routes or database.
 if(name==='ui-svg-icons.js'){
  if(!compat||cfg.env.RD_OPERATION_MODE!=='live')
   return answer(res,404,{ok:false,error:'not_found'});
  const file=path.resolve(__dirname,'rd-care-svg-icons.js');
  let data;try{data=fs.readFileSync(file)}
  catch{return answer(res,404,{ok:false,error:'not_found'})}
  res.writeHead(200,{...baseHeaders(),'Content-Type':types['.js'],
   'Cache-Control':'no-store','Content-Length':data.length});
  res.end(req.method==='HEAD'?undefined:data);return true;
 }
 // Role-only entry module: students and guardians do not load staff app.js.
 if(name==='portal-entry.js'){
  if(!compat||cfg.env.RD_OPERATION_MODE!=='live')
   return answer(res,404,{ok:false,error:'not_found'});
  const filename=path.resolve(__dirname,'rd-care-portal-entry.js');
  let data;try{data=fs.readFileSync(filename)}
  catch{return answer(res,404,{ok:false,error:'not_found'})}
  res.writeHead(200,{...baseHeaders(),'Content-Type':types['.js'],
   'Cache-Control':'no-store','Content-Length':data.length});
  res.end(req.method==='HEAD'?undefined:data);return true;
 }
 if(name==='reference-sarabun-v8.css'){
  if(!compat||cfg.env.RD_OPERATION_MODE!=='live')
   return answer(res,404,{ok:false,error:'not_found'});
  const asset=path.resolve(__dirname,'rd-care-reference-sarabun-v8.css');
  let data;try{data=fs.readFileSync(asset)}
  catch{return answer(res,404,{ok:false,error:'not_found'})}
  res.writeHead(200,{...baseHeaders(),'Content-Type':types['.css'],
   'Cache-Control':'no-store','Content-Length':data.length});
  res.end(req.method==='HEAD'?undefined:data);return true;
 }
 if(name==='modern-thai-v7.css'){
  if(!compat||cfg.env.RD_OPERATION_MODE!=='live')
   return answer(res,404,{ok:false,error:'not_found'});
  const asset=path.resolve(__dirname,'rd-care-modern-thai-v7.css');
  let data;try{data=fs.readFileSync(asset)}
  catch{return answer(res,404,{ok:false,error:'not_found'})}
  res.writeHead(200,{...baseHeaders(),'Content-Type':types['.css'],
   'Cache-Control':'no-store','Content-Length':data.length});
  res.end(req.method==='HEAD'?undefined:data);return true;
 }
 // Optional Emerald V6 stylesheet, after all earlier visual layers.
 if(name==='emerald-ui-v6.css'){
  if(!compat||cfg.env.RD_OPERATION_MODE!=='live')
   return answer(res,404,{ok:false,error:'not_found'});
  const asset=path.resolve(__dirname,'rd-care-emerald-ui-v6.css');
  let data;try{data=fs.readFileSync(asset)}
  catch{return answer(res,404,{ok:false,error:'not_found'})}
  res.writeHead(200,{...baseHeaders(),'Content-Type':types['.css'],
   'Cache-Control':'no-store','Content-Length':data.length});
  res.end(req.method==='HEAD'?undefined:data);return true;
 }
 if(name==='gradient-v4.css'){
  if(!compat||cfg.env.RD_OPERATION_MODE!=='live')
   return answer(res,404,{ok:false,error:'not_found'});
  let data;try{data=fs.readFileSync(path.resolve(__dirname,'rd-care-gradient-v4.css'))}
  catch{return answer(res,404,{ok:false,error:'not_found'})}
  res.writeHead(200,{...baseHeaders(),'Content-Type':types['.css'],
   'Cache-Control':'no-store','Content-Length':data.length});
  res.end(req.method==='HEAD'?undefined:data);return true;
 }
 if(name==='professional-ui.css'){
  if(!compat||cfg.env.RD_OPERATION_MODE!=='live')
   return answer(res,404,{ok:false,error:'not_found'});
  let data;try{data=fs.readFileSync(path.resolve(__dirname,'legacy-professional-ui.css'))}
  catch{return answer(res,404,{ok:false,error:'not_found'})}
  res.writeHead(200,{...baseHeaders(),'Content-Type':types['.css'],
   'Cache-Control':'no-store','Content-Length':data.length});
  res.end(req.method==='HEAD'?undefined:data);return true;
 }
 if(name==='personnel-xls-reader.js'){
  if(!compat||cfg.env.RD_OPERATION_MODE!=='live')
   return answer(res,404,{ok:false,error:'not_found'});
  let data;try{data=fs.readFileSync(path.resolve(__dirname,'legacy-personnel-xls-reader.js'))}
  catch{return answer(res,404,{ok:false,error:'not_found'})}
  res.writeHead(200,{...baseHeaders(),'Content-Type':types['.js'],
   'Cache-Control':'no-store','Content-Length':data.length});
  res.end(req.method==='HEAD'?undefined:data);return true;
 }
 if(name==='personnel-profile-addon.js'){
  if(!compat||cfg.env.RD_OPERATION_MODE!=='live')
   return answer(res,404,{ok:false,error:'not_found'});
  let data;try{data=fs.readFileSync(path.resolve(__dirname,'legacy-personnel-profile-addon.js'))}
  catch{return answer(res,404,{ok:false,error:'not_found'})}
  res.writeHead(200,{...baseHeaders(),'Content-Type':types['.js'],
   'Cache-Control':'no-store','Content-Length':data.length});
  res.end(req.method==='HEAD'?undefined:data);return true;
 }
 if(name==='personnel-import-addon.js'){
  if(!compat||cfg.env.RD_OPERATION_MODE!=='live')
   return answer(res,404,{ok:false,error:'not_found'});
  let data;try{data=fs.readFileSync(path.resolve(__dirname,'legacy-personnel-import-addon.js'))}
  catch{return answer(res,404,{ok:false,error:'not_found'})}
  res.writeHead(200,{...baseHeaders(),'Content-Type':types['.js'],
   'Cache-Control':'no-store','Content-Length':data.length});
  res.end(req.method==='HEAD'?undefined:data);return true;
 }
 if(name==='portal-profile-addon.js'){
  if(!compat||cfg.env.RD_OPERATION_MODE!=='live')
   return answer(res,404,{ok:false,error:'not_found'});
  let data;try{data=fs.readFileSync(path.resolve(__dirname,'legacy-portal-profile-addon.js'))}
  catch{return answer(res,404,{ok:false,error:'not_found'})}
  res.writeHead(200,{...baseHeaders(),'Content-Type':types['.js'],
   'Cache-Control':'no-store','Content-Length':data.length});
  res.end(req.method==='HEAD'?undefined:data);return true;
 }
 if(name==='account-password-addon.js'){
  if(!compat||cfg.env.RD_OPERATION_MODE!=='live')
   return answer(res,404,{ok:false,error:'not_found'});
  let data;try{data=fs.readFileSync(path.resolve(__dirname,'legacy-account-password-addon.js'))}
  catch{return answer(res,404,{ok:false,error:'not_found'})}
  res.writeHead(200,{...baseHeaders(),'Content-Type':types['.js'],
   'Cache-Control':'no-store','Content-Length':data.length});
  res.end(req.method==='HEAD'?undefined:data);return true;
 }
 // Optional mobile Push recovery module is isolated from all required
 // Login imports. Missing partial upload returns 404, never Passenger 500.
 if(name==='account-push-recovery.js'){
  if(!compat||cfg.env.RD_OPERATION_MODE!=='live')
   return answer(res,404,{ok:false,error:'not_found'});
  let data;try{data=fs.readFileSync(path.resolve(__dirname,'legacy-account-push-recovery.js'))}
  catch{return answer(res,404,{ok:false,error:'not_found'})}
  res.writeHead(200,{...baseHeaders(),'Content-Type':types['.js'],
   'Cache-Control':'no-store','Content-Length':data.length});
  res.end(req.method==='HEAD'?undefined:data);return true;
 }
 if(name==='score-policy-lab.js'){
  if(!compat)return answer(res,404,{ok:false,error:'not_found'});
  const policyFile=path.resolve(__dirname,'legacy-score-policy-ui.js');
  if(!fs.existsSync(policyFile))return answer(res,404,{ok:false,error:'lab_score_policy_module_not_uploaded'});
  let data=fs.readFileSync(policyFile);
  if(cfg.env.RD_OPERATION_MODE==='live')
   data=Buffer.from(LiveUI.cleanLiveUi('score-policy-lab.js',data.toString('utf8')));
  res.writeHead(200,{...baseHeaders(),'Content-Type':types['.js'],'Cache-Control':'no-store','Content-Length':data.length});
  res.end(req.method==='HEAD'?undefined:data);return true;
 }
 if(name==='compat-preview.js'||name==='compat-preview.css'){
  if(!compat)return answer(res,404,{ok:false,error:'not_found'});
  const ext=path.extname(name);
  let data=fs.readFileSync(path.resolve(__dirname,'legacy-'+name));
  if(cfg.env.RD_OPERATION_MODE==='live')
   data=Buffer.from(name.endsWith('.css')?LiveUI.liveCss(data.toString('utf8')):
    LiveUI.cleanLiveUi(name,data.toString('utf8')));
  res.writeHead(200,{...baseHeaders(),'Content-Type':types[ext],'Cache-Control':'no-store','Content-Length':data.length});
  res.end(req.method==='HEAD'?undefined:data);return true;
 }
 // Serve only exact known CSS/TTF font files from public/ first. No DB access.
 if(RD_FONT_ASSETS.has(name)){
  const asset=resolveFontAsset(name);
  if(!asset)return answer(res,404,{ok:false,error:'font_asset_missing'});
  let bytes;try{bytes=fs.readFileSync(asset.file)}
  catch{return answer(res,404,{ok:false,error:'font_asset_missing'})}
  res.writeHead(200,{...baseHeaders(),'Content-Type':types[path.extname(asset.file).toLowerCase()],
   'Cache-Control':'no-store','X-RD-Font-Source':asset.source,'Content-Length':bytes.length});
  res.end(req.method==='HEAD'?undefined:bytes);return true;
 }
 const file=path.resolve(root,name);
 if(!file.startsWith(root+path.sep)||!Object.hasOwn(types,path.extname(file).toLowerCase()))return answer(res,404,{ok:false,error:'not_found'});
 let st,real;try{st=fs.statSync(file);real=fs.realpathSync(file)}catch{return answer(res,404,{ok:false,error:'legacy_source_not_imported'})}
 if(!st.isFile()||(!real.startsWith(root+path.sep)))return answer(res,404,{ok:false,error:'not_found'});
 let data=fs.readFileSync(real);
 // A single .xls workflow is authoritative for personnel. Remove the
 // obsolete CSV/XLSX/encoding/mode importer from the served LIVE module;
 // keep RAR source immutable, and show a clear fallback if the optional
 // enhancement script is missing (not a second import workflow).
 if(compat&&cfg.env.RD_OPERATION_MODE==='live'&&name==='personnel-import.js'){
  data=Buffer.from([
   "export function createPersonnelImport(){",
   " return {render(container){",
   "  if(!container)return;",
   "  container.innerHTML='<section class=\"card stack\"><h3>นำเข้าบุคลากร — Excel .xls</h3><p class=\"muted\">กำลังเปิดระบบนำเข้าบุคลากรแบบเดียวของโรงเรียน หากหน้านี้ไม่เปลี่ยน กรุณารีเฟรชและตรวจว่าติดตั้งส่วนเสริมศูนย์นำเข้าข้อมูลครบแล้ว</p><form id=\"personnelImportForm\"></form></section>';",
   " },clear(){}};",
   "}"
  ].join('\n'));
 }
 if(compat&&name==='index.html'){
  let html=data.toString('utf8');
  if(facePilotStaffDocument){
   // Original index.html has a restrictive CSP <meta>; a permissive HTTP
   // header cannot override it. Add *only* WebAssembly compilation permission
   // without enabling general JavaScript eval or changing the original file.
   html=html.replace(
    /(<meta\s+http-equiv="Content-Security-Policy"\s+content=")([^"]+)(">)/i,
    (full,prefix,policy,suffix)=>prefix+
     policy.replace("script-src 'self';","script-src 'self' 'wasm-unsafe-eval';")+
     suffix);
  }
  const entry='<script type="module" src="./app.js"></script>';
  if(!html.includes(entry))throw Error('legacy_html_entry_changed');
  const overlay='<link rel="stylesheet" href="./compat-preview.css">';
  const shim='<script src="./compat-preview.js"></script>';
  const live=cfg.env.RD_OPERATION_MODE==='live';
  const requestedRole=live?new URL(req.url,'https://local.invalid').searchParams.get('login'):null;
  const portalRoute=requestedRole==='student'||requestedRole==='guardian';
  // Emergency read-only presentation fallback for staff. The API and permissions
  // stay unchanged; only optional DOM observers and visual add-ons are skipped.
  const staffSafe=live&&!portalRoute&&
   new URL(req.url,'https://local.invalid').searchParams.get('rd_safe')==='1';
  // V3 is explicitly enabled per deployment. No public query-string override.
  const v3=live&&!portalRoute&&!staffSafe&&cfg.env.RD_CARE_UI_VERSION==='v3';
  const facePilot=v3&&facePilotMode(cfg.env)!=='off';
  const faceApiCamera=facePilot&&cfg.env.RD_FACE_API_CAMERA_ENABLED==='1';
  const professionalCss=live&&fs.existsSync(path.resolve(__dirname,'legacy-professional-ui.css'))?
   '<link rel="stylesheet" href="./professional-ui.css?rd_visual=20261109_dashboard_v3">':'';
  let output=html.replace('</head>',overlay+'\n'+professionalCss+'\n'+(live?'<link rel="stylesheet" href="./student-photo-addon.css?rd_photo=20261115_page80">':'')+
   (live?'<link rel="stylesheet" href="./dmc-history.css?rd_dmc=20261115_picker_v7">':'')+
   (live&&!v3?'<link rel="stylesheet" href="./gradient-v4.css?rd_visual=20261115v4">':'')+
   (live?'<link rel="stylesheet" href="./attendance-report.css?rd_visual=20261115_showcase_v1">':'')+
   (live&&!v3?'<link rel="stylesheet" href="./emerald-ui-v6.css?rd_visual=20261115_emerald_v6_4">':'')+
   (live&&!v3?'<link rel="stylesheet" href="./modern-thai-v7.css?rd_visual=20261116_v7_initial">':'')+
   (live?'<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;500;600;700;800&amp;display=swap">':'')+
   (live&&!v3?'<link rel="stylesheet" data-rd-theme="burgundy" media="not all" href="./reference-sarabun-v8.css?rd_visual=20261116_sarabun_ref_v8">':'')+
   (live?'<link rel="stylesheet" href="./school-theme.css?rd_theme=20261116_v13_responsive&white=1">':'')+
   (live&&!v3&&!portalRoute&&!staffSafe?'<link rel="stylesheet" href="./tailwind-ui.css?rd_tw=20261117_dashboard_v1">':'')+
   (live&&!v3&&!staffSafe?'<link rel="stylesheet" href="./reference-layout.css?rd_visual=20261117_reference_v6_executive">':'')+
   (live&&!portalRoute&&!staffSafe?'<link rel="stylesheet" href="./executive-dashboard.css?rd_exec=20261117_v1">':'')+
   (live&&!v3?'<link rel="stylesheet" href="./white-theme.css?rd_white=20261117_v1">':'')+
   (live&&!staffSafe?'<link rel="stylesheet" href="./mobile-bottom-stability.css?rd_mobile_bottom=20261127_v3_sync">':'')+
   (live?'<link rel="stylesheet" href="./launch-screen.css?rd_launch=20261127_v1">':'')+
   (live&&!v3&&!staffSafe?'<link rel="stylesheet" href="./kpi-reference-ui.css?rd_visual=20261129_kpi_v1">':'')+
   (live&&!portalRoute&&!staffSafe?'<link rel="stylesheet" href="./truancy-report.css?rd_report=20261129_v1">':'')+
   (live&&!v3&&!staffSafe?'<link rel="stylesheet" href="./modern-school.css?rd_design=20261130_v1">':'')+
   (live&&!v3&&!staffSafe?'<link rel="stylesheet" href="./modern-school-v2.css?rd_design=20261130_v2_login2">':'')+
   (v3?'<link rel="stylesheet" href="./app-shell-v3.css?rd_design=20261130_v3_04_search">':'')+
   (v3?'<link rel="stylesheet" href="./dashboard-v3.css?rd_design=20261130_v3_05_mobile">':'')+
   (v3?'<link rel="stylesheet" href="./components-v3.css?rd_design=20261130_v3_01">':'')+
   (v3?'<link rel="stylesheet" href="./mobile-v3.css?rd_design=20261130_v3_05_mobile">':'')+
   (faceApiCamera?'<link rel="stylesheet" href="./faceapi-camera.css?rd_faceapi=6">'+(cfg.env.RD_FACE_ENROLLMENT_ENABLED==='1'?'<link rel="stylesheet" href="./face-pilot.css?rd_face=pilot_14_single_overlay">':''):facePilot?'<link rel="stylesheet" href="./face-pilot.css?rd_face=pilot_14_single_overlay">':'')+
   (live&&!portalRoute&&!staffSafe?'<script defer src="./ui-svg-icons.js?rd_icons=20261116_svg_perf_contrast_v3"></script>':'')+
   (live?'<script defer src="./school-theme.js?rd_theme=20261116_v9&white=1"></script>':'')+
   (live?'<script defer src="./launch-screen.js?rd_launch=20261127_v1"></script>':'')+
   (live&&!staffSafe?'<script defer src="./modern-lucide-icons.js?rd_design=20261130_v1"></script>':'')+
   (live&&!v3&&!staffSafe?'<script defer src="./modern-school-ui.js?rd_design=20261130_v1"></script>':'')+
   (live&&!v3&&!staffSafe?'<script defer src="./modern-school-v2.js?rd_design=20261130_v2"></script>':'')+
   (v3?'<script defer src="./ui-v3.js?rd_design=20261130_v3_01"></script>':'')+
   (faceApiCamera&&cfg.env.RD_FACE_DAILY_PILOT_ENABLED==='1'?'<link rel="stylesheet" href="./school-gate.css?v=20261202"><script src="./face-daily.js"></script>':'')+
   (faceApiCamera?'<script defer src="./faceapi-camera.js?rd_faceapi=6"></script>':facePilot?'<script defer src="./face-pilot.js?rd_face=pilot_14_single_overlay"></script>':'')+
   (facePilot&&cfg.env.RD_FACE_ENROLLMENT_ENABLED==='1'?'<script defer src="./face-enrollment.js?rd_face=enroll_06_compact"></script>':'')+
   (facePilot&&!faceApiCamera&&cfg.env.RD_FACE_ENROLLMENT_ENABLED==='1'&&cfg.env.RD_FACE_RECOGNITION_ENABLED==='1'?'<script defer src="./face-recognition.js?rd_face=recognition_11_single_overlay"></script>':'')+
   (live?'\n<meta name="rd-connect-release" content="'+WebRelease.version+'">':'')+'\n</head>')
   .replace(entry,shim+'\n'+entry+(live?"\n<script defer src=\"./account-password-addon.js?rd_pwd=20261106_iso1\"></script>\n<script defer src=\"./portal-profile-addon.js?rd_portal_profile=20261109_v1\"></script>\n<script defer src=\"./account-push-recovery.js?rd_push=20261127_compact_v1\"></script>"+(portalRoute?'':"\n<script defer src=\"./advisor-coverage-addon.js?rd_advisors=20261107_v63\"></script>\n<script defer src=\"./personnel-import-addon.js?rd_personnel=20261117_admin_levels_v2\"></script>\n<script defer src=\"./personnel-profile-addon.js?rd_profile=20261117_stay_editor_v3\"></script>"):''));
  if(v3)output=output.replace('<html','<html data-rd-ui="v3"');
  // Only replace the initial placeholder while app.js/portal-entry.js loads.
  // Both modules replace #app normally; no timed splash delay is added.
  if(live){
   const loading='<div id="app"><p class="loading">กำลังเตรียม RD CONNECT…</p></div>';
   const splash='<div id="app"><section id="rdLaunchScreen" class="rd-launch" role="status" aria-live="polite" aria-label="กำลังเปิด RD Care">'+
    '<div class="rd-launch-center">'+
     '<div class="rd-launch-emblem" aria-hidden="true"><span class="rd-launch-mark">RD</span></div>'+
     '<p class="rd-launch-school">โรงเรียนรัษฎา</p>'+
     '<h1 class="rd-launch-title">RD Care</h1>'+
     '<p class="rd-launch-desc">ระบบสารสนเทศเพื่อการติดตาม ดูแล และส่งเสริมนักเรียน</p>'+
     '<div class="rd-launch-progress" aria-hidden="true"></div>'+
     '<p class="rd-launch-status"><span class="rd-launch-status-dot" aria-hidden="true"></span>'+
      '<span data-rd-launch-status>กำลังเปิดระบบ…</span></p>'+
     '<button type="button" class="rd-launch-retry" hidden>ลองโหลดอีกครั้ง</button>'+
    '</div>'+
    '<p class="rd-launch-foot">เชื่อมทุกความห่วงใย ดูแลทุกก้าวของนักเรียน</p>'+
   '</section></div>';
   if(output.includes(loading))output=output.replace(loading,splash);
   else console.warn('RD_CARE_LAUNCH_PLACEHOLDER_CHANGED');
  }
  // A PWA may retain a previously loaded ES module across launches. Force a
  // fresh module graph per deployed code fingerprint, without changing PWA identity.
  if(live){
   const originalEntry='<script type="module" src="./app.js"></script>';
   const freshEntry='<script type="module" src="./app.js?rd_build='+WebRelease.version+'"></script>';
   if(!output.includes(originalEntry))throw Error('live_app_entry_changed');
   output=output.replace(originalEntry,freshEntry);
   // Students/guardians enter through a small independent module.
   // Staff, QR gate links and LAB continue using the original app.js.
   if(portalRoute){
    output=output.replace(freshEntry,
     '<script type="module" src="./portal-entry.js?rd_build='+WebRelease.version+'"></script>');
   }
  }
  // Student and guardian dashboards reuse the existing private, read-only
  // photo presenter. Its /api/student-photos routes enforce account links,
  // and it shows a neutral avatar if a pupil has no uploaded portrait.
  // Load only in LIVE portal mode; never mount staff photo-management tools.
  if(live&&portalRoute&&output.includes('</body>')){
   output=output.replace('</body>',
    '<script defer src="./student-photo-display.js?rd_photo_display=20261117_portal_v1"></script></body>');
  }
  // Show only a short opaque code fingerprint; no source paths, secrets or PII.
  // Keep original index.html bytes untouched; this is server-side LIVE output.
  if(live&&!portalRoute&&!staffSafe&&output.includes('</body>')){
   output=output.replace('</body>','<script defer src="./student-photo-addon.js?rd_photo=20261115_page80"></script><script defer src="./student-photo-display.js?rd_photo_display=20261116_no_svg_loop_v2"></script><script defer src="./dmc-history-addon.js?rd_dmc=20261115_search_v8"></script></body>');
   output=output.replace('</body>',
    '<script defer src="./attendance-report-addon.js?rd_visual=20261115_print_v2"></script></body>');

  }
  // Build fingerprint remains in the nonvisual rd-connect-release meta tag.
  // No version string is displayed to users on loading, login or dashboards.
  if(!live){
   const label=cfg.env.RD_LEGACY_PERIOD_WRITE_LAB==='1'?
    'LAB • รายวัน/รายคาบบันทึกลงฐานทดสอบได้ • รายคาบยังไม่ส่ง Push':
    cfg.env.RD_LEGACY_DAILY_WRITE_LAB==='1'?
    'LAB • เช็กชื่อรายวันบันทึกลงฐานทดสอบได้ • เมนูอื่นยังไม่ครบ':
    'LAB • UI ต้นฉบับ • อ่านข้อมูลเท่านั้น • ฟังก์ชันยังไม่ครบ';
   output=output.replace('<body>','<body><aside class="rd-compat-banner" role="status">'+label+'</aside>');
  }
  data=Buffer.from(output);
 }
 // The school's original XLSX/CSV import page is kept intact on disk.
 // For live MariaDB, batch efficiently and show the real backend labels.
 if(compat&&name==='unified-import.js'&&cfg.env.RD_OPERATION_MODE==='live'){
  let js=data.toString('utf8');
  js=js.replace('export const ROSTER_PREVIEW_CHUNK=25;','export const ROSTER_PREVIEW_CHUNK=200;')
       .replace('export const ROSTER_COMMIT_CHUNK=1;','export const ROSTER_COMMIT_CHUNK=20;')
       .replace('values.password.length<4','values.password.length<8')
       .replace('Password ต้องยาว 4–128 ตัว','Password ต้องยาว 8–128 ตัว')
       .replaceAll('Worker/D1','MariaDB')
       .replaceAll('Worker Free','MariaDB')
       .replaceAll('Cloudflare Worker Logs / Service Binding','DirectAdmin Node.js Logs')
       .replaceAll('Worker และโครงสร้างฐานข้อมูล','MariaDB และโครงสร้างฐานข้อมูล')
       .replaceAll('Worker/Pages','MariaDB')
       .replaceAll('Worker Logs','Node.js Logs');
  data=Buffer.from(js);
 }
 let scoreCompatStatus='not_applicable';
 if(compat&&(name==='score-recording.js'||name==='score-history.js')){
  const result=name==='score-recording.js'?patchScoreRecordingUi(data.toString('utf8')):
   patchScoreHistoryUi(data.toString('utf8'));
  scoreCompatStatus=result.reason;
  if(!result.enabled)console.warn('[RD_CONNECT_LAB] optional '+name+' patch skipped: '+result.reason);
  data=Buffer.from(result.text);
 }
 let adjustmentCompatStatus='not_applicable';
 if(compat&&name==='behavior-adjustment.js'){
  const result=patchAdjustmentUi(data.toString('utf8'));
  adjustmentCompatStatus=result.reason;
  if(!result.enabled)
   console.warn('[RD_CONNECT_LAB] optional adjustment UI adapter skipped: '+result.reason);
  data=Buffer.from(result.text);
 }

 let appAdjustmentLoaderStatus='not_applicable';
 let appPolicyStatus='not_applicable';
 if(compat&&name==='app.js'){
  // Adapt the served module without changing the archived app.js.
  let js=data.toString('utf8');
  const adjustmentLoader=patchAdjustmentLoaderApp(js);
  js=adjustmentLoader.text;
  appAdjustmentLoaderStatus=adjustmentLoader.reason;
  if(!adjustmentLoader.enabled)
   console.warn('[RD_CONNECT_LAB] adjustment lazy loader skipped: '+adjustmentLoader.reason);
  const policy=patchScorePolicyApp(js,fs.existsSync(path.resolve(__dirname,'legacy-score-policy-ui.js')),cfg.env.RD_OPERATION_MODE==='live');
  js=policy.text;
  appPolicyStatus=policy.reason;
  if(!policy.enabled)console.warn('[RD_CONNECT_LAB] optional score policy menu skipped: '+policy.reason);
  // RAR app.js uses $=querySelector (one element), while the save handler
  // iterates all inputs. The original typo throws before entering try/finally:
  // no POST is sent and the Save button stays disabled. Patch served LAB JS
  // only, using the existing $=querySelectorAll helper.
  const controlsSource="const controls=$('#room,#day,#periodDay,#slot,#markAll,#teachingNote,[data-student]');";
  const controlsFixed="const controls="+ '$'+'$'+"('#room,#day,#periodDay,#slot,#markAll,#teachingNote,[data-student]');";
  if(!js.includes(controlsSource))throw Error('legacy_attendance_controls_anchor_changed');
  js=js.replace(controlsSource,()=>controlsFixed); // Literal double-dollar must not be interpreted as JS replace token.
  const attach=" $('#saveAttendance')?.addEventListener('click',()=>safeRun(saveAttendance));";
  if(!js.includes(attach))throw Error('legacy_period_save_anchor_changed');
  const live=cfg.env.RD_OPERATION_MODE==='live';
  const periodWriteEnabled=live||cfg.env.RD_LEGACY_PERIOD_WRITE_LAB==='1';
  if(!periodWriteEnabled)js=js.replace(attach,
   " if(state.kind==='period'){const btn=$('#saveAttendance');if(btn){btn.disabled=true;btn.textContent='LAB • รายคาบดูข้อมูลอย่างเดียว';}}else $('#saveAttendance')?.addEventListener('click',()=>safeRun(saveAttendance));");
  else if(!live){
   // Apply the delivery restrictions shown by the opted-in LAB UI only.
   js=js.replace('และระบบจะตรวจอุปกรณ์ของครูที่ปรึกษาและผู้ปกครองที่เปิดรับ Push แล้ว และแสดงผลตรวจสอบหลังบันทึก',
    'ยังไม่ส่ง Push ไปยังผู้ปกครองหรือครูที่ปรึกษา');
   js=js.replace('พร้อมแจ้ง Push ไปยังอุปกรณ์ที่เปิดรับ',
    'แต่ยังไม่ส่ง Push ไปยังอุปกรณ์');
   js=js.replace("state.pushFeedback=state.kind==='period'?result.push||null:null;",
    "state.pushFeedback=state.kind==='period'&&result.push?.reason!=='lab_push_disabled'?result.push||null:null;");
  }
  const oldLogout="async function logout(){if(!confirmAttendanceExit())return;try{await pwaTools.disable({silent:true})}catch{}try{await api('/api/auth/logout',{method:'POST'})}catch{}unifiedImport.clear();advisorImporter.clear();referenceCache.clear();state.token='';state.user=null;clearAuthSession('rd_token');renderLogin();}";
  const labLogout=[
   'async function logout(){',
   ' if(!confirmAttendanceExit())return;',
   ' const button=$(\'#logout\');',
   " if(button){button.disabled=true;button.textContent='กำลังออกจากระบบ...'}",
   ' try{',
   "  await api('/api/auth/logout',{method:'POST'});",
   ' }catch(error){',
   '  if(error?.httpStatus===401){',
   "   clearAuthSession('rd_token');state.token='';state.user=null;renderLogin();return;",
   '  }',
   "  toast('ยังออกจากระบบไม่สำเร็จ กรุณาลองอีกครั้ง: '+String(error?.message||error),true);",
   '  return;',
   ' }finally{',
   "  if(button?.isConnected){button.disabled=false;button.textContent='ออกจากระบบ'}",
   ' }',
   " unifiedImport.clear();advisorImporter.clear();referenceCache.clear();",
   " state.token='';state.user=null;clearAuthSession('rd_token');renderLogin();",
   '}'
  ].join('\n');
  // In preview Push is never registered. Awaiting navigator.serviceWorker.ready
  // in the old logout can hang indefinitely before the session is revoked.
  if(!js.includes(oldLogout))throw Error('legacy_logout_anchor_changed');
  js=js.replace(oldLogout,labLogout);
  // Pass the active tab into the notification panel; late network results
  // must not overwrite a different menu. Live-mode source receives the
  // same change in cleanLiveUi without modifying the RAR source file.
  js=js.replace("getAlerts:()=>state.stats?.alerts||0});",
   "getAlerts:()=>state.stats?.alerts||0,getTab:()=>state.tab});");
  data=Buffer.from(js);
 }
 let portalCompat='not_applicable';
 if(compat&&name==='portal-ui.js'){
  const patched=patchPortalUi(data.toString('utf8'));
  data=Buffer.from(patched.text);
  portalCompat=patched.complete?'complete':'partial';
 }
 if(compat&&name==='auth-session.js'){
  let js=data.toString('utf8');
  // Critical isolation: never overwrite/restore original rd-connect-fast auth tokens in this origin.
  js=js.replace("const persistentKey=name=>name+'_remember_v1';",
   "const previewKey=name=>'rd_preview_'+name;\nconst persistentKey=name=>previewKey(name)+'_remember_v1';")
   .replace(/sessionStorage\.(getItem|setItem|removeItem)\(name\b/g,'sessionStorage.$1(previewKey(name)')
   .replaceAll("'rd_last_login_area'","'rd_preview_last_login_area'");
  data=Buffer.from(js);
 }
 if(compat&&name==='pwa-role.js'){
  data=Buffer.from(data.toString('utf8').replace("'rd_connect_last_app_role'","'rd_preview_last_app_role'"));
 }
 // PWA release checks must run in LIVE even when Push delivery is disabled.
 // Only the read-only LAB preview suppresses service-worker installation.
 if(compat&&name==='pwa-updates.js'&&cfg.env.RD_OPERATION_MODE!=='live'){
  data=Buffer.from(data.toString('utf8').replace(
   "if(!navigatorRef?.serviceWorker||!windowRef||!documentRef)return null;",
   "return null; // Disable service-worker installation inside the read-only LAB preview."));
 }
 // A LIVE first-use consent invitation must not depend on dispatcher
 // enablement. Delivery readiness is checked separately after user consent.
 // LAB remains fully prompt-free and never enrolls a device.
 if(compat&&name==='push-intro.js'&&cfg.env.RD_OPERATION_MODE!=='live'){
  data=Buffer.from(data.toString('utf8').replace(
   "export async function offerPushIntro({role,id,check,enable,isCurrent=()=>true}){",
   "export async function offerPushIntro({role,id,check,enable,isCurrent=()=>true}){ return false; // No push prompts in LAB preview."));
 }
 // Keep notification checks non-blocking even in compatibility/LAB mode,
 // where SW installation is intentionally disabled. The live router applies
 // the same served UI adapter below.
 if(compat&&cfg.env.RD_OPERATION_MODE!=='live'&&
    ['pwa-client.js','notification-settings.js'].includes(name))
  data=Buffer.from(LiveUI.cleanLiveUi(name,data.toString('utf8')));
 // The original staff app cannot silently hang on a notification click.
 // Also use a fresh versioned ES-module URL after the previous live updates.
 if(compat&&cfg.env.RD_OPERATION_MODE!=='live'&&name==='app.js')
  data=Buffer.from(LiveUI.patchNotificationOpenInStaffApp(data.toString('utf8')));
 // The exact RAR UI is immutable. Ensure the already existing notification
 // center is visible on both desktop and mobile menus in LAB and live mode.
 if(compat&&['app.js','navigation-ui.js','mobile-nav.js'].includes(name))
  data=Buffer.from(LiveUI.addNotificationsNavigation(name,data.toString('utf8')));
 // Account form passwords must match MariaDB's policy in both LAB and live modes.
 // Live mode applies this adapter below to all original JS modules.
 if(compat&&cfg.env.RD_OPERATION_MODE!=='live'&&
    ['portal-admin.js','portal-roster-import.js'].includes(name))
  data=Buffer.from(LiveUI.cleanLiveUi(name,data.toString('utf8')));
 // Install native photo/DMC pages BEFORE the live navigation guard captures
 // the role-filtered menu expression. Reversing this order rejects admins
 // with "บัญชีนี้ไม่มีสิทธิ์หรือไม่มีเมนูที่เลือก" even though the menu is visible.
 if(compat&&cfg.env.RD_OPERATION_MODE==='live'&&
    ['app.js','navigation-ui.js'].includes(name))
  data=Buffer.from(patchStudentPhotoNavigation(name,data.toString('utf8')));
 if(cfg.env.RD_OPERATION_MODE==='live'&&path.extname(file).toLowerCase()==='.js')
  data=Buffer.from(LiveUI.cleanLiveUi(name,data.toString('utf8')));
 // Keep the native People editor open after saving, with fresh row/role data.
 // Opt-in LIVE module patch only; never modify archived original files.
 if(compat&&cfg.env.RD_OPERATION_MODE==='live'&&name==='admin-settings.js'){
  // This is an optional visual adapter. A partial FTP/WinSCP deployment
  // must never cause HTTP 500 for the school's core Admin/People menu.
  try{
   data=Buffer.from(require('./rd-care-personnel-inplace-refresh.cjs')
    .patch(name,data.toString('utf8')));
  }catch(error){
   console.warn('RD_CARE_OPTIONAL_PERSONNEL_UI_SKIPPED',
    String(error?.code||'patch_failed'));
  }
 }
 if(compat&&cfg.env.RD_OPERATION_MODE==='live'&&name==='app.js')
  data=Buffer.from(patchStaffMenuDelegation(data.toString('utf8')));
 if(compat&&cfg.env.RD_OPERATION_MODE==='live'&&name==='app.js')
  data=Buffer.from(patchStaffAttendanceLoad(data.toString('utf8')));
 // Fetch the two independent, authorized attendance GETs concurrently.
 // Apply after staged-loading instrumentation, without mutating RAR source.
 if(compat&&cfg.env.RD_OPERATION_MODE==='live'&&name==='app.js')
  data=Buffer.from(require('./rd-care-attendance-parallel.cjs').patch(name,data.toString('utf8')));
 if(compat&&cfg.env.RD_OPERATION_MODE==='live'&&name==='app.js')
  data=Buffer.from(patchStaffDuplicateRollNotice(data.toString('utf8')));
 // Tailwind phase 2 changes attendance presentation only. Keep legacy .pill
 // status classes, draft protection, teachers' saved data and all handlers.
 if(compat&&cfg.env.RD_OPERATION_MODE==='live'&&name==='app.js')
  data=Buffer.from(require('./rd-care-tailwind-attendance.cjs').patch(name,data.toString('utf8')));
 // Visual-only Tailwind refresh for the existing role-filtered staff shell.
 // Keep all menu, header and mobile navigation events intact.
 if(compat&&cfg.env.RD_OPERATION_MODE==='live'&&name==='app.js')
  data=Buffer.from(require('./rd-care-tailwind-shell.cjs').patch(name,data.toString('utf8')));
 // Restore the viewport only when staff navigation really changes tabs.
 // This runs after attendance/nav guards are patched; never affects LAB.
 if(compat&&cfg.env.RD_OPERATION_MODE==='live'&&name==='app.js')
  data=Buffer.from(require('./rd-care-navigation-scroll.cjs').patch(name,data.toString('utf8')));
 // Dedicated read-only executive view; apply after the existing UI adapters.
 if(compat&&cfg.env.RD_OPERATION_MODE==='live'&&name==='app.js')
  data=Buffer.from(require('./rd-care-executive-navigation.cjs').patch(name,data.toString('utf8')));
 // The report tab is present only when the authenticated report access API
 // confirms either an assigned classroom or an Admin-controlled schoolwide duty.
 // Staff navigation guard was already compiled from this conditional menu.
 // Organize the served staff navigation AFTER existing route and role patches.
 // Optional UI-only module: a partial WinSCP upload must not break any menu.
 if(compat&&cfg.env.RD_OPERATION_MODE==='live'&&
    ['navigation-ui.js','mobile-nav.js','app.js','admin-settings.js'].includes(name)){
  try{
   data=Buffer.from(require('./rd-care-navigation-categories.cjs')
    .patch(name,data.toString('utf8')));
  }catch(error){
   console.warn('RD_CARE_MENU_CATEGORIES_SKIPPED',String(error?.code||'patch_failed'));
  }
 }
 // Admin Center reorganizes the existing five tabs into four task categories.
 // UI-only, after personnel in-place and navigation label patches.
 if(compat&&cfg.env.RD_OPERATION_MODE==='live'&&
    ['admin-settings.js','admin-settings.css'].includes(name)){
  try{
   data=Buffer.from(require('./rd-care-admin-center.cjs').patch(name,data.toString('utf8')));
  }catch(error){
   console.warn('RD_CARE_ADMIN_CENTER_SKIPPED',String(error?.code||'patch_failed'));
  }
 }
 if(cfg.env.RD_OPERATION_MODE==='live'&&name==='portal-mobile.css')
  data=Buffer.from(require('./rd-care-student-dashboard-v3-ui.cjs').patchCss(require('./rd-care-portal-dashboard-ui.cjs').patchPortalMobileCss(data.toString('utf8'))));
 // Adapt the original Excel criteria UI in memory, without changing archived sources.
 if(compat&&['student-affairs.js','criteria-excel-import.js','template-xlsx.js'].includes(name))
  data=Buffer.from(require('./rd-care-criteria-import-ui.cjs').patch(name,data.toString('utf8')));
 // Mount the LIVE staff bottom nav synchronously after its buttons bind.
 // This supersedes the earlier observer-based footer moving script.
 if(compat&&cfg.env.RD_OPERATION_MODE==='live'&&name==='app.js'){
  try{
   data=Buffer.from(require('./rd-care-mobile-nav-mount.cjs').patch(name,data.toString('utf8')));
  }catch(error){
   // A partial upload must not make login or existing attendance routes fail.
   console.warn('RD_CARE_MOBILE_NAV_V3_SKIPPED',String(error?.code||'patch_failed'));
  }
 }
 // V3 presentation adapter runs last, after existing attendance/navigation and
 // Safari fixed-menu bindings; the archived original app stays unmodified.
 if(compat&&cfg.env.RD_OPERATION_MODE==='live'&&cfg.env.RD_CARE_UI_VERSION==='v3'&&name==='app.js'){
  const original=data.toString('utf8');
  data=Buffer.from(require('./rd-care-app-shell-v3.cjs').patch(original));
 }
 // The pilot is deliberately opt-in and only patches the authenticated staff
 // navigation page, leaving original source, database and all write APIs intact.
 if(compat&&cfg.env.RD_OPERATION_MODE==='live'&&
    cfg.env.RD_CARE_UI_VERSION==='v3'&&facePilotMode(cfg.env)!=='off'&&name==='app.js'){
  data=Buffer.from(require('./rd-care-face-pilot-adapter.cjs')
   .patch(name,data.toString('utf8'),facePilotMode(cfg.env),
    cfg.env.RD_FACE_ENROLLMENT_ENABLED==='1',
    cfg.env.RD_FACE_ENROLLMENT_ENABLED==='1'&&cfg.env.RD_FACE_RECOGNITION_ENABLED==='1',
    cfg.env.RD_FACE_API_CAMERA_ENABLED==='1',
    cfg.env.RD_FACE_DAILY_PILOT_ENABLED==='1'&&cfg.env.RD_FACE_DAILY_STORE_ENABLED==='1',cfg.env.RD_GATE_CAMERA_STAFF_IDS));
 }
 if(compat&&cfg.env.RD_OPERATION_MODE==='live'&&cfg.env.RD_CARE_UI_VERSION==='v3'&&
    facePilotMode(cfg.env)!=='off'&&cfg.env.RD_FACE_API_CAMERA_ENABLED==='1'&&
    cfg.env.RD_FACE_DAILY_PILOT_ENABLED==='1'&&name==='app.js'){
  data=Buffer.from(require('./rd-face-daily-patch.cjs')(data.toString('utf8')));
 }
 // Presentation-only admin daily-attendance clarity: API remains authoritative.
 if(compat&&cfg.env.RD_OPERATION_MODE==='live'&&
    cfg.env.RD_CARE_UI_VERSION==='v3'&&name==='app.js'){
  data=Buffer.from(require('./rd-care-admin-attendance-label.cjs')
   .patch(name,data.toString('utf8')));
 }
 // Apply display branding AFTER the original UI compatibility patches.
 // Internal IDs/cookies/manifest scopes remain unchanged.
 if(compat){
  const text=data.toString('utf8');
  const output=require('./rd-care-branding.cjs').branding(name,text);
  if(output!==text)data=Buffer.from(output);
 }
 if(compat&&cfg.env.RD_OPERATION_MODE==='live'&&name==='sw.js')
  data=Buffer.concat([data,Buffer.from('\n/* RD_CARE_BUILD '+WebRelease.version+' */\n')]);
 const headers=baseHeaders();
 // Match the narrow staff-document exception used for the HTML CSP <meta>.
 // This is NOT 'unsafe-eval' and does not permit arbitrary JS string eval.
 if(facePilotStaffDocument){
  headers['Content-Security-Policy']=headers['Content-Security-Policy']
   .replace("script-src 'self';","script-src 'self' 'wasm-unsafe-eval';");
 }
 // The exact old login points to the school crest on the school's separate WWW host.
 // Restrict the exception to this read-only LAB preview; do not loosen the main app CSP.
 headers['Content-Security-Policy']=headers['Content-Security-Policy'].replace("img-src 'self' data:","img-src 'self' data: https://www.ratsada.ac.th");
 const diagnostics=cfg.env.RD_OPERATION_MODE==='live'?{}:{
  ...(name==='portal-ui.js'?{'X-RD-Portal-Compat':portalCompat}:{}),
  ...(name==='app.js'?{'X-RD-App-Policy':appPolicyStatus,'X-RD-Adjustment-Loader':appAdjustmentLoaderStatus}:{}),
  ...(name==='behavior-adjustment.js'?{'X-RD-Adjustment-Compat':adjustmentCompatStatus}:{}),
  ...(['score-recording.js','score-history.js'].includes(name)?{'X-RD-Score-Compat':scoreCompatStatus}:{}),
  'X-RD-Legacy-Recovery':LEGACY_RECOVERY_VERSION};
 res.writeHead(200,{...headers,...diagnostics,'Content-Type':types[path.extname(file).toLowerCase()],
  'Cache-Control':'no-store','Content-Length':data.length});
 res.end(req.method==='HEAD'?undefined:data);
 return true;
}
module.exports={preview,resolveFontAsset,patchStudentPhotoNavigation,patchPortalUi,patchStaffMenuDelegation,patchStaffAttendanceLoad,patchStaffDuplicateRollNotice,patchScorePolicyApp,patchAdjustmentUi,patchAdjustmentLoaderApp,patchScoreRecordingUi,patchScoreHistoryUi,LEGACY_RECOVERY_VERSION};

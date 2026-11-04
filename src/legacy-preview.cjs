'use strict';
// Optional LAB-only static reference viewer for the exact UI from rd-care.rar.
// This does NOT make the old Worker/SQLite API compatible with MariaDB.
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../legacy-original-web');
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.webmanifest':'application/manifest+json','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.csv':'text/csv; charset=utf-8','.txt':'text/plain; charset=utf-8','.ico':'image/x-icon','.woff2':'font/woff2','.woff':'font/woff'};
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
 if(name==='compat-preview.js'||name==='compat-preview.css'){
  if(!compat)return answer(res,404,{ok:false,error:'not_found'});
  const ext=path.extname(name),data=fs.readFileSync(path.resolve(__dirname,'legacy-'+name));
  res.writeHead(200,{...baseHeaders(),'Content-Type':types[ext],'Cache-Control':'no-store','Content-Length':data.length});
  res.end(req.method==='HEAD'?undefined:data);return true;
 }
 const file=path.resolve(root,name);
 if(!file.startsWith(root+path.sep)||!Object.hasOwn(types,path.extname(file).toLowerCase()))return answer(res,404,{ok:false,error:'not_found'});
 let st,real;try{st=fs.statSync(file);real=fs.realpathSync(file)}catch{return answer(res,404,{ok:false,error:'legacy_source_not_imported'})}
 if(!st.isFile()||(!real.startsWith(root+path.sep)))return answer(res,404,{ok:false,error:'not_found'});
 let data=fs.readFileSync(real);
 if(compat&&name==='index.html'){
  const html=data.toString('utf8');
  const entry='<script type="module" src="./app.js"></script>';
  if(!html.includes(entry))throw Error('legacy_html_entry_changed');
  const overlay='<link rel="stylesheet" href="./compat-preview.css">';
  const shim='<script src="./compat-preview.js"></script>';
  const dailyWrite=cfg.env.RD_LEGACY_DAILY_WRITE_LAB==='1';
  const label=dailyWrite?'LAB • เช็กชื่อรายวันบันทึกลงฐานทดสอบได้ • เมนูอื่นยังไม่ครบ':
   'LAB • UI ต้นฉบับ • อ่านข้อมูลเท่านั้น • ฟังก์ชันยังไม่ครบ';
  data=Buffer.from(html.replace('</head>',overlay+'\n</head>')
   .replace(entry,shim+'\n'+entry)
   .replace('<body>','<body><aside class="rd-compat-banner" role="status">'+label+'</aside>'));
 }
 if(compat&&name==='app.js'){
  // Only the LAB-served copy changes. Keep original-web/app.js immutable.
  // Period reading is available, but legacy save has not passed behavior/push parity.
  let js=data.toString('utf8');
  const attach=" $('#saveAttendance')?.addEventListener('click',()=>safeRun(saveAttendance));";
  if(!js.includes(attach))throw Error('legacy_period_save_anchor_changed');
  js=js.replace(attach,
   " if(state.kind==='period'){const btn=$('#saveAttendance');if(btn){btn.disabled=true;btn.textContent='LAB • รายคาบดูข้อมูลอย่างเดียว';}}else $('#saveAttendance')?.addEventListener('click',()=>safeRun(saveAttendance));");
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
  data=Buffer.from(js);
 }
 if(compat&&name==='portal-ui.js'){
  // LAB-served copy only: old student/guardian Push registration is disabled.
  let js=data.toString('utf8');
  const skip=['guardianPush','studentPush'];
  for(const id of skip){
   const original="if(state.account?.role==='"+(id==='guardianPush'?'guardian':'student')+"')try{await "+id+".disable({silent:true})}catch{}";
   if(!js.includes(original))throw Error('legacy_portal_push_anchor_changed');
   js=js.replace(original,'/* No original Push worker in MariaDB bridge */');
  }
  const logout="try{if(state.token)await call('/api/portal/auth/logout',{method:'POST',body:{}})}catch{}";
  if(!js.includes(logout))throw Error('legacy_portal_logout_anchor_changed');
  js=js.replace(logout,"try{if(state.token)await call('/api/portal/auth/logout',{method:'POST',body:{}})}catch(error){if(!state.token){showLogin(state.role);return}message('ออกจากระบบยังไม่สำเร็จ: '+error.message,true);return}");
  const inbox="state.account?.role==='student'?call('/api/portal/messages'):Promise.resolve({items:[],unread:0})";
  if(!js.includes(inbox))throw Error('legacy_portal_messages_anchor_changed');
  js=js.replace(inbox,"state.account?.role==='student'?call('/api/portal/messages').catch(()=>({items:[],unread:0,not_supported:true})):Promise.resolve({items:[],unread:0})");
  const original="state.messages=inbox.items||[];state.messageUnread=Number(inbox.unread)||0;\n   renderDashboard();";
  if(!js.includes(original))throw Error('legacy_portal_message_status_anchor_changed');
  js=js.replace(original,original+"\n   if(inbox.not_supported)message('ระบบข้อความนักเรียนยังไม่รองรับใน MariaDB รุ่นนี้',true);");
  data=Buffer.from(js);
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
 if(compat&&name==='pwa-updates.js'){
  data=Buffer.from(data.toString('utf8').replace(
   "if(!navigatorRef?.serviceWorker||!windowRef||!documentRef)return null;",
   "return null; // Disable service-worker installation inside the read-only LAB preview."));
 }
 if(compat&&name==='push-intro.js'){
  data=Buffer.from(data.toString('utf8').replace(
   "export async function offerPushIntro({role,id,check,enable,isCurrent=()=>true}){",
   "export async function offerPushIntro({role,id,check,enable,isCurrent=()=>true}){ return false; // No push prompts in LAB preview."));
 }
 const headers=baseHeaders();
 // The exact old login points to the school crest on the school's separate WWW host.
 // Restrict the exception to this read-only LAB preview; do not loosen the main app CSP.
 headers['Content-Security-Policy']=headers['Content-Security-Policy'].replace("img-src 'self' data:","img-src 'self' data: https://www.ratsada.ac.th");
 res.writeHead(200,{...headers,'Content-Type':types[path.extname(file).toLowerCase()],'Cache-Control':'no-store','Content-Length':data.length});
 res.end(req.method==='HEAD'?undefined:data);
 return true;
}
module.exports={preview};

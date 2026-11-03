'use strict';
const app=document.getElementById('app');
const state={me:null,csrf:null,rooms:[],page:'home',date:null,roomId:null,timetableId:null,rules:[],lastRecords:null};
const ui={sidebarCollapsed:false,loginRole:'choose'};
try{if(localStorage.getItem('rd-rebuild-theme')==='dark')document.documentElement.dataset.theme='dark'}catch{}
const parityCtx=()=>({state,API,render,shell,notify,parseCSV});
const opsCtx=()=>({state,API,render,shell,notify});
function affairsShell(body){
 const admin=state.me?.role==='admin';
 const available=[['affairsMonitor','📋','ติดตามเช็กชื่อ'],
  ...(admin?[['advisorManagement','👥','หัวหน้าระดับ/ที่ปรึกษา']]:[]),
  ...(admin?[['criteriaManagement','⭐','เกณฑ์พฤติกรรม']]:[]),
  ['scoreMonitor','📊','ติดตามคะแนน'],
  ['adjustment','📈','ติดตามการปรับพฤติกรรม']];
 const tabs='<nav class="rd-affairs-tabs" aria-label="ส่วนงานฝ่ายกิจการนักเรียน">'+
  available.map(([id,ico,label])=>'<button type="button" data-page="'+id+'" class="'+(state.page===id?'active':'')+'">'+ico+' '+label+'</button>').join('')+'</nav>';
 shell('<section class="rd-affairs"><header class="rd-affairs-hero"><div>'+
  '<span>RD CONNECT • STUDENT AFFAIRS</span><h2>ฝ่ายกิจการนักเรียน</h2>'+
  '<p>ติดตาม สนับสนุนการทำงานของครู และดูแลข้อมูลนักเรียนตามสิทธิ์</p></div>'+
  '<span aria-hidden="true" class="rd-affairs-hero-icon">🏫</span></header>'+
  tabs+'<div class="rd-affairs-content">'+body+'</div></section>');
}
const affairsCtx=()=>({state,API,render,shell:affairsShell,notify});
const advisorCtx=()=>({state,API,render,shell,notify});
const E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const H=s=>E(s);
const today=()=>Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).filter(x=>x.type!=='literal').map(x=>[x.type,x.value]));
const dateNow=()=>{const a=today();return `${a.year}-${a.month}-${a.day}`};
const dateText=s=>{try{return new Date(`${String(s).slice(0,10)}T00:00:00Z`).toLocaleDateString('th-TH',{year:'numeric',month:'short',day:'numeric',timeZone:'UTC'})}catch{return H(s)}};
const roles={admin:'ผู้ดูแลระบบ',teacher:'ครูผู้สอน',affairs:'ฝ่ายกิจการนักเรียน',student:'นักเรียน',guardian:'ผู้ปกครอง'};
const statusText={present:'มา',absent:'ขาด/หนีเรียน',leave:'ลา',late:'สาย'};
const roomOptions=(selected)=>state.rooms.map(r=>`<option value="${H(r.id)}" ${String(r.id)===String(selected)?'selected':''}>${H(r.label)}</option>`).join('');
const field=(label,html)=>`<label class="field">${label}${html}</label>`;
const input=(name,placeholder='',type='text',value='')=>`<input name="${name}" type="${type}" placeholder="${E(placeholder)}" value="${E(value)}">`;
const btn=(text,action,extra='')=>`<button class="btn ${extra}" data-action="${action}">${text}</button>`;
const section=(title,body)=>`<section class="section"><h2>${title}</h2>${body}</section>`;
const table=(head,rows)=>`<div class="table-wrap"><table class="table"><thead><tr>${head.map(x=>`<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
let toastTimer;
function notify(msg,err=false){document.querySelector('.toast')?.remove();const x=document.createElement('div');x.className='toast'+(err?' err':'');x.textContent=msg;document.body.append(x);clearTimeout(toastTimer);toastTimer=setTimeout(()=>x.remove(),5600)}
function ROOT(){return location.pathname.endsWith('/')?location.pathname:location.pathname.replace(/\/[^/]*$/,'/')}
async function API(path,options={}){const config={credentials:'same-origin',headers:{'Accept':'application/json'},...options};if(options.body&&typeof options.body!=='string')config.body=JSON.stringify(options.body);if(config.body){config.headers={...config.headers,'Content-Type':'application/json','X-RD-CSRF':state.csrf||''}}const response=await fetch(ROOT()+path.replace(/^\//,''),config);let data;try{data=await response.json()}catch{throw Error('invalid_response')}if(!response.ok||data.ok===false)throw Error(data.error||`HTTP_${response.status}`);return data}
function loginView(){
 const school='ระบบสารสนเทศเพื่อการติดตาม ดูแล และส่งเสริมนักเรียน โรงเรียนรัษฎา';
 const crest='https://www.ratsada.ac.th/images/symbol.png';
 const rolesList=[
  ['staff','👩‍🏫','ครูและบุคลากร','ครูที่ปรึกษา ครูผู้สอน ครูเวร และผู้ดูแลระบบ'],
  ['student','🎒','นักเรียน','ลงชื่อมาสาย ตรวจสอบการมาเรียนและข้อมูลของตนเอง'],
  ['guardian','👨‍👩‍👧','ผู้ปกครอง','ติดตามการมาเรียนและรับแจ้งเตือนของนักเรียนในความดูแล']
 ];
 if(ui.loginRole==='choose'){
  app.innerHTML='<div class="login-wrap login-choice-wrap"><main class="login-choice-layout">'+
   '<header class="login-choice-heading"><span class="brand-code">RD CONNECT • RATSADA SCHOOL</span>'+
   '<img class="login-crest rd-school-crest" src="'+crest+'" alt="ตราโรงเรียนรัษฎา" width="150" height="140">'+
   '<h1>RD CONNECT</h1><p class="brand-system-name">'+school+'</p>'+
   '<p class="brand-choice-prompt">เชื่อมทุกความห่วงใย ดูแลทุกก้าวของนักเรียน</p>'+
   '<p class="brand-choice-prompt">เลือกประเภทผู้เข้าใช้งาน</p></header>'+
   '<nav class="login-choice-grid" aria-label="เลือกประเภทบัญชี">'+rolesList.map(x=>
    '<button type="button" class="login-choice-card" data-action="login-role:'+x[0]+'">'+
    '<span class="login-choice-icon" aria-hidden="true">'+x[1]+'</span>'+
    '<span class="login-choice-body"><strong>'+x[2]+'</strong><small>'+x[3]+'</small></span>'+
    '<span class="login-choice-arrow" aria-hidden="true">›</span></button>').join('')+'</nav>'+
   '<div class="login-choice-foot"><p>พัฒนาโดย ครูยุทธนา บุญจันทร์</p>'+
   '<p>RD CONNECT MariaDB • ระบบทดสอบแยกจากระบบเดิม</p></div></main></div>';
  return;
 }
 const choice=rolesList.find(x=>x[0]===ui.loginRole)||rolesList[0];
 const caption={staff:'ผู้บริหาร ครู และฝ่ายกิจการนักเรียน',student:'สำหรับบัญชีนักเรียนที่โรงเรียนจัดให้',guardian:'สำหรับบัญชีผู้ปกครองที่โรงเรียนจัดให้'};
 app.innerHTML='<div class="login-wrap"><section class="card login-card" aria-label="เข้าสู่ระบบ RD CONNECT">'+
  '<header class="login-brand"><span class="brand-code">RD CONNECT • RATSADA SCHOOL</span>'+
  '<img class="login-crest rd-school-crest" src="'+crest+'" alt="ตราโรงเรียนรัษฎา" width="200" height="185">'+
  '<h1>RD CONNECT</h1><p class="brand-system-name">'+school+'</p>'+
  '<p class="brand-subtitle">เชื่อมทุกความห่วงใย ดูแลทุกก้าวของนักเรียน</p></header>'+
  '<div class="login-content"><h2 class="login-heading">เข้าสู่ระบบ'+choice[2]+'</h2>'+
  '<form class="form-grid" data-form="login">'+
  field('ชื่อผู้ใช้',input('username','กรอกชื่อผู้ใช้'))+
  field('รหัสผ่าน',input('password','กรอกรหัสผ่าน','password'))+
  '<label class="check-row"><input type="checkbox" name="remember" checked> จดจำการเข้าสู่ระบบ 30 วันบนอุปกรณ์นี้</label>'+
  '<button class="button btn full" type="submit">เข้าสู่ระบบ RD CONNECT</button></form>'+
  '<p id="login-role-caption" class="login-note">'+caption[ui.loginRole]+'</p>'+
  '<div class="login-links"><button type="button" class="button ghost" data-action="login-role:choose">← เลือกประเภทบัญชี</button></div>'+
  '<p class="hint login-help">หากลืมรหัสผ่าน กรุณาติดต่อผู้ดูแลระบบโรงเรียน</p></div>'+
  '<footer class="login-footer">พัฒนาโดย ครูยุทธนา บุญจันทร์ • LAB MariaDB</footer></section></div>';
}
function navItems(){
 const u=state.me,r=u.role,staff=['admin','teacher','affairs'].includes(r);
 const a=[['home','ภาพรวม','◈']];
 if(staff)a.push(
  ['daily','เช็กชื่อรายวัน','📅'],
  ['period','เช็กชื่อรายคาบ','✅'],
  ['timetable','ตารางสอนของฉัน','📚'],
  ['advisorReview','ศูนย์ครูที่ปรึกษา','🧑‍🏫'],
  ['late','มาสาย','⏰'],
  ['behavior','คะแนนพฤติกรรม','⚖️'],
  ['scoreMonitor','ติดตามคะแนนพฤติกรรม','📊'],
  ['merit','คะแนนความดี','⭐'],
  ['report','ติดตามเช็กชื่อรายวัน','📋']
 );
 if(staff&&(r==='admin'||r==='affairs'||u.affairs_duty))a.push(
  ['adjustment','บันทึกการปรับพฤติกรรม','🌱'],
  ['affairsMonitor','ฝ่ายกิจการนักเรียน','🏫']);
 if(staff&&(r==='admin'||r==='affairs'||u.affairs_duty||u.head_grades?.length))a.push(
  ['gradeHead','รายงานหัวหน้าระดับ','▥']);
 if(['student','guardian'].includes(r))a.push(['history','ประวัติของฉัน','▤']);
 if(r==='student')a.push(['lateSelf','สแกนลงชื่อมาสาย','📷']);
 if(r==='admin')a.push(
  ['studentStatistics','สถิติจำนวนนักเรียน','📊'],
  ['adminStudents','จัดการนักเรียน','🎓'],
  ['staffAccounts','ครูและบุคลากร','👩‍🏫'],
  ['advisorManagement','จัดการครูที่ปรึกษา','👥'],
  ['portalAccounts','บัญชีนักเรียน/ผู้ปกครอง','🔗'],
  ['importData','นำเข้าข้อมูล','📥'],
  ['criteriaManagement','เกณฑ์พฤติกรรม','⭐'],
  ['schoolSettings','ตั้งค่าระบบโรงเรียน','⚙️'],
  ['admin','จัดการระบบ','▦']
 );
 a.push(['notify','แจ้งเตือน','🔔']);return a;
}
const descriptions={home:'ภาพรวมการดูแลช่วยเหลือนักเรียน',daily:'บันทึกสถานะการมาเรียนประจำวัน',period:'ตรวจสอบการเข้าเรียนตามคาบ',timetable:'จัดการตารางสอนและชั่วโมงเรียน',behavior:'บันทึกและติดตามคะแนนพฤติกรรม',merit:'บันทึกและติดตามคะแนนความดี',report:'ติดตามความครบถ้วนของการเช็คชื่อรายวัน',advisorReview:'ตรวจสอบรายคาบที่บันทึกขาดโดยไม่ได้ขาดรายวัน',gradeHead:'รายงานเฉพาะระดับชั้นที่ได้รับมอบหมาย',affairsMonitor:'ติดตามการเช็คชื่อรายวัน แจ้งเตือนครูที่ปรึกษา และตั้งเวลาตรวจ',late:'ตรวจสอบรายชื่อและ QR นักเรียนมาสาย',lateSelf:'ลงชื่อมาสายด้วยบัญชีของนักเรียน',history:'ประวัติการเข้าเรียนและการดูแลนักเรียน',admin:'จัดการบัญชี ครูที่ปรึกษา และข้อมูลโรงเรียน',notify:'รายการและการตั้งค่าการแจ้งเตือน',scoreMonitor:'ตรวจสอบความดี ความผิด และการปรับพฤติกรรมของนักเรียน',adjustment:'ปรับคะแนนความผิดตามเกณฑ์',studentStatistics:'สรุปจำนวนนักเรียนรายห้อง',adminStudents:'จัดการทะเบียนนักเรียน',staffAccounts:'บริหารบัญชีครูและบุคลากร',advisorManagement:'จัดการครูที่ปรึกษารายห้อง',portalAccounts:'จัดการบัญชีนักเรียนและผู้ปกครอง',importData:'นำเข้าข้อมูลนักเรียนและบัญชี',criteriaManagement:'จัดการเกณฑ์พฤติกรรม',schoolSettings:'ตั้งค่าระบบโรงเรียน'};
const navButton=(x,where)=>{
 const active=state.page===x[0];
 if(where==='sidebar')return '<button type="button" class="rd-sidebar-link side-link '+(active?'active':'')+
  '" data-page="'+x[0]+'" '+(active?'aria-current="page"':'')+' title="'+H(x[1])+'">'+
  '<span class="rd-sidebar-symbol" aria-hidden="true">'+x[2]+'</span>'+
  '<span class="rd-sidebar-label">'+H(x[1])+'</span></button>';
 const primary=x[0]==='daily'||x[0]==='lateSelf';
 return '<button type="button" class="rd-mobile-link mobile-link '+(primary?'rd-mobile-primary ':'')+(active?'active':'')+
  '" data-page="'+x[0]+'" '+(active?'aria-current="page"':'')+' title="'+H(x[1])+'">'+
  '<span class="rd-mobile-icon mobile-icon" aria-hidden="true">'+x[2]+'</span>'+
  '<span class="rd-mobile-label mobile-label">'+H(x[1])+'</span></button>';
};
function portalShell(body){
 // Original RD CONNECT student/guardian layout; API calls remain MariaDB.
 const u=state.me,role=u.role,nav=navItems();
 const crest='https://www.ratsada.ac.th/images/symbol.png';
 const label=role==='guardian'?'ผู้ปกครอง':'นักเรียน';
 const active=id=>state.page===id?'active':'';
 app.innerHTML='<div class="rd-portal-mobile" data-role="'+role+'">'+
  '<header class="rd-portal-bar"><div class="rd-portal-school">'+
   '<img class="rd-school-crest" src="'+crest+'" alt="ตราโรงเรียนรัษฎา" width="45" height="45">'+
   '<div><strong>RD CONNECT</strong><small>โรงเรียนรัษฎา</small></div></div>'+
   '<span class="rd-portal-role">'+label+'</span></header>'+
  '<main class="rd-portal-content" id="portalMain" tabindex="-1">'+
   '<div class="rd-portal-panel">'+(state.page==='home'?'':('<header class="rd-portal-page-title"><span class="rd-portal-kicker">RD CONNECT</span>'+
    '<h1>'+H(nav.find(x=>x[0]===state.page)?.[1]||'ข้อมูลของฉัน')+'</h1>'+
    '<p>'+H(descriptions[state.page]||'ดูแลและติดตามการเรียน')+'</p></header>'))+
   body+'</div></main>'+
  '<nav class="rd-portal-bottom '+(role==='guardian'?'rd-portal-bottom-guardian':'rd-portal-bottom-student')+'" aria-label="เมนูหลัก">'+
   nav.map(x=>'<button type="button" data-page="'+x[0]+'" class="'+active(x[0])+'" '+(active(x[0])?'aria-current="page"':'')+'>'+
    '<span class="rd-portal-nav-icon" aria-hidden="true">'+x[2]+'</span><span>'+H(x[1])+'</span></button>').join('')+
   '<button type="button" class="mobile-more" data-action="mobile-more" aria-label="เมนูบัญชี">'+
    '<span class="rd-portal-nav-icon" aria-hidden="true">☷</span><span>บัญชี</span></button></nav>'+
  '<div class="rd-mobile-shade mobile-shade" hidden data-action="mobile-close"></div>'+
  '<section class="rd-mobile-sheet mobile-sheet" hidden role="dialog" aria-modal="true" aria-label="บัญชีผู้ใช้งาน">'+
   '<div class="rd-mobile-sheet-heading sheet-header"><strong>บัญชี '+H(u.display_name)+'</strong>'+
    '<button type="button" data-action="mobile-close" aria-label="ปิดเมนู">✕</button></div>'+
   '<div class="rd-mobile-account sheet-user"><span class="rd-user-avatar avatar">'+H(String(u.display_name||'ค').charAt(0))+'</span>'+
    '<div><strong>'+H(u.display_name)+'</strong><p>'+label+'</p></div></div>'+
   '<div class="rd-mobile-sheet-actions sheet-actions"><button type="button" data-action="password">เปลี่ยนรหัสผ่าน</button>'+
    '<button type="button" data-action="logout">ออกจากระบบ</button></div>'+
   '<p class="rd-portal-help">RD CONNECT MariaDB • ระบบ LAB</p></section></div>';
}
function shell(body){
 if(state.me?.role==='student'||state.me?.role==='guardian')return portalShell(body);
 const u=state.me,nav=navItems(),current=nav.find(x=>x[0]===state.page)||nav[0];
 const crest='https://www.ratsada.ac.th/images/symbol.png';
 const groups=[
  ['ภาพรวม',['home'],'◈'],
  ['การเช็กชื่อและติดตาม',['daily','period','timetable','advisorReview','late','lateSelf','report'],'◷'],
  ['ดูแลและส่งเสริม',['behavior','scoreMonitor','merit','adjustment','history','affairsMonitor','gradeHead'],'✦'],
  ['งานบริหารระบบ',['studentStatistics','adminStudents','staffAccounts','advisorManagement','portalAccounts','importData','criteriaManagement','schoolSettings','admin','notify'],'▦']
 ].map(([title,ids,icon])=>({title,icon,items:nav.filter(x=>ids.includes(x[0]))})).filter(x=>x.items.length);
 const baseMenu=['home','daily','period',u.role==='admin'?'admin':'behavior'];
 if(['student','guardian'].includes(u.role))baseMenu.splice(0,baseMenu.length,...(u.role==='student'?['home','history','lateSelf','notify']:['home','history','notify']));
 const pinned=baseMenu.map(id=>nav.find(x=>x[0]===id)).filter(Boolean).slice(0,4);
 const moreActive=!pinned.some(x=>x[0]===state.page);
 const dark=document.documentElement.dataset.theme==='dark';
 const menu=groups.map(group=>'<section class="rd-sidebar-group nav-group">'+
  '<p class="rd-sidebar-group-heading nav-group-label"><span aria-hidden="true">'+group.icon+'</span> '+H(group.title)+'</p>'+
  group.items.map(x=>navButton(x,'sidebar')).join('')+'</section>').join('');
 const heading=state.page==='home'?'':'<header class="rd-content-head page-heading"><div class="rd-content-heading">'+
  '<div class="rd-breadcrumb breadcrumb"><span>RD CONNECT</span> <span aria-hidden="true">›</span> <span>'+H(current[1])+'</span></div>'+
  '<h2>'+H(current[1])+'</h2><p>'+H(descriptions[state.page]||'ระบบดูแลช่วยเหลือนักเรียน')+'</p></div>'+
  '<div class="rd-page-mark page-mark" aria-hidden="true">'+current[2]+'</div></header>';
 app.innerHTML='<main class="rd-shell shell">'+
  '<header class="top"><div class="brand"><img class="brand-logo rd-school-crest" src="'+crest+'" alt="ตราโรงเรียนรัษฎา" width="56" height="56">'+
  '<div><h1>RD CONNECT</h1><p>ระบบสารสนเทศเพื่อการติดตาม ดูแล และส่งเสริมนักเรียน โรงเรียนรัษฎา</p></div></div>'+
  '<div class="rd-mobile-header-actions"><button type="button" data-page="notify" aria-label="ศูนย์แจ้งเตือน">🔔</button>'+
  '<button type="button" data-action="mobile-more" aria-label="เปิดเมนู">☰</button></div>'+
  '<div class="user"><span class="rd-date-chip">📅 '+H(dateText(state.date||dateNow()))+'</span>'+
  '<span class="rd-user-avatar" aria-hidden="true">'+H(String(u.display_name||'ค').charAt(0))+'</span>'+
  '<div><strong>'+H(u.display_name)+'</strong><span>'+H(roles[u.role]||u.role)+'</span></div>'+
  '<button type="button" class="button ghost theme-switch" data-action="theme-toggle">เปลี่ยนธีม</button>'+
  '<button type="button" class="button ghost" data-action="password">เปลี่ยนรหัสผ่าน</button>'+
  '<button type="button" class="button ghost" data-action="logout">ออกจากระบบ</button></div></header>'+
  '<div class="rd-layout '+(ui.sidebarCollapsed?'sidebar-collapsed':'')+'">'+
  '<aside class="rd-sidebar" aria-label="เมนูหลัก"><div class="rd-sidebar-title">'+
  '<div class="rd-side-brand"><img class="rd-school-crest" src="'+crest+'" alt="" width="38" height="38">'+
  '<span><strong>RD CONNECT</strong><small>RATSADA SCHOOL</small></span></div>'+
  '<button type="button" id="sidebarToggle" class="button ghost sidebar-collapse" data-action="sidebar-collapse" title="ย่อหรือขยายเมนู">☰</button></div>'+
  '<label class="rd-sidebar-search sidebar-search"><span class="rd-sidebar-search-symbol" aria-hidden="true">⌕</span>'+
  '<input type="search" data-nav-search maxlength="40" autocomplete="off" placeholder="ค้นหาเมนู..." aria-label="ค้นหาเมนู"></label>'+
  '<nav class="rd-sidebar-nav" aria-label="เมนูหลัก">'+menu+'</nav></aside>'+
  '<div class="rd-workspace content">'+heading+body+'</div></div>'+
  '<footer class="foot">RD CONNECT — เชื่อมทุกความห่วงใย ดูแลทุกก้าวของนักเรียน · พัฒนาโดย ครูยุทธนา บุญจันทร์ · MariaDB LAB</footer>'+
  '<nav class="rd-mobile-bar mobile-bar" aria-label="เมนูมือถือ">'+pinned.map(x=>navButton(x,'mobile')).join('')+
  '<button type="button" class="mobile-more '+(moreActive?'active':'')+'" data-action="mobile-more" aria-label="เมนูเพิ่มเติม">'+
  '<span class="rd-mobile-icon mobile-icon">☷</span><span class="rd-mobile-label mobile-label">เพิ่มเติม</span></button></nav>'+
  '<div class="rd-mobile-shade mobile-shade" hidden data-action="mobile-close"></div>'+
  '<section class="rd-mobile-sheet mobile-sheet" hidden role="dialog" aria-modal="true" aria-label="เมนูทั้งหมด">'+
  '<div class="rd-mobile-sheet-heading sheet-header"><strong>เมนู RD CONNECT</strong>'+
  '<button type="button" data-action="mobile-close" aria-label="ปิดเมนู">✕</button></div>'+
  '<div class="rd-mobile-sheet-grid sheet-menu">'+nav.map(x=>'<button type="button" data-page="'+x[0]+'" class="'+(state.page===x[0]?'active':'')+'">'+
  '<span aria-hidden="true">'+x[2]+'</span><span>'+H(x[1])+'</span></button>').join('')+'</div>'+
  '<div class="rd-mobile-account sheet-user"><span class="rd-user-avatar avatar">'+H(String(u.display_name||'ค').charAt(0))+'</span>'+
  '<div><strong>'+H(u.display_name)+'</strong><p>'+H(roles[u.role]||u.role)+'</p></div></div>'+
  '<div class="rd-mobile-sheet-actions sheet-actions"><button type="button" data-action="password">เปลี่ยนรหัสผ่าน</button>'+
  '<button type="button" data-action="logout">ออกจากระบบ</button></div></section></main>';
}
function metric(label,value){
 const colors={
  'นักเรียนทั้งหมด':['🎓','stat-cyan'],
  'มาเรียนวันนี้':['✅','stat-green'],
  'ขาดเรียน':['🔎','stat-rose'],
  'มาสาย':['⏰','stat-amber'],
  'ลาป่วย/ลากิจ':['📝','stat-violet'],
  'นักเรียนในความดูแล':['👥','stat-blue'],
  'สถานะระบบ':['◈','stat-green']
 };
 const [icon,tone]=colors[label]||['📊','stat-blue'];
 return '<div class="card stats '+tone+'"><span class="stat-icon" aria-hidden="true">'+icon+'</span>'+
  '<small>'+H(label)+'</small><strong>'+H(value)+'</strong></div>';
}
function quickCard(label,action,icon,tone='',sub=''){
 return '<button type="button" class="quick-action '+H(tone)+'" data-action="'+H(action)+'" title="'+H(sub||label)+'">'+
  '<span class="quick-symbol" aria-hidden="true">'+icon+'</span>'+
  '<span class="quick-text"><strong>'+H(label)+'</strong><small>'+H(sub)+'</small></span></button>';
}
async function home(){
 const d=await API('/api/dashboard'),role=state.me.role;
 if(role==='student'||role==='guardian'){
  // The original student/guardian portal uses a separate mobile-first presentation.
  const count=Array.isArray(d.students)?d.students.length:0;
  const name=H(state.me.display_name);
  const label=role==='student'?'นักเรียน':'ผู้ปกครอง';
  const quick=[
   ['history','📘','ประวัติการเข้าเรียน','ดูการมาเรียนและข้อมูลของนักเรียน'],
   ...(role==='student'?[['lateSelf','📷','สแกนลงชื่อมาสาย','เปิดแบบลงชื่อมาสาย']]:[]),
   ['notify','🔔','แจ้งเตือน','ตรวจสอบและเปิดรับ Push Notification']
  ];
  const content='<div class="rd-portal-hero">'+
   '<div class="rd-portal-hero-top"><span class="rd-portal-overline">RD CONNECT • RATSADA SCHOOL</span>'+
   '<span class="rd-portal-hero-mark" aria-hidden="true">✦</span></div>'+
   '<p class="rd-portal-eyebrow">ยินดีต้อนรับ '+label+'</p><h1>'+name+'</h1>'+
   '<p>เชื่อมทุกความห่วงใย ดูแลทุกก้าวของนักเรียน</p>'+
   '<div class="rd-portal-hero-footer"><span>โรงเรียนรัษฎา</span>'+
   '<span>'+H(dateText(state.date||dateNow()))+'</span></div></div>'+
   '<section class="rd-portal-card"><div class="rd-portal-section-heading">'+
    '<div><span class="rd-portal-kicker">ข้อมูลในความดูแล</span><h2>ข้อมูลภาพรวม</h2></div>'+
    '<span class="rd-portal-section-symbol" aria-hidden="true">🎓</span></div>'+
    '<div class="rd-portal-metrics"><div class="rd-portal-metric"><span class="rd-portal-metric-symbol">👤</span>'+
    '<strong>'+H(count)+'</strong><span>นักเรียน</span></div></div>'+
    '<p class="rd-portal-help">ข้อมูลการเข้าเรียนและคะแนนอยู่ในเมนูประวัติของฉัน</p></section>'+
   '<section class="rd-portal-card"><div class="rd-portal-section-heading">'+
    '<div><span class="rd-portal-kicker">บริการสำหรับ'+label+'</span><h2>เมนูใช้งานด่วน</h2></div>'+
    '<span class="rd-portal-section-symbol" aria-hidden="true">✦</span></div>'+
    '<div class="rd-portal-quick-grid">'+quick.map(x=>
     '<button type="button" class="rd-portal-quick" data-page="'+x[0]+'">'+
     '<span class="rd-portal-quick-icon" aria-hidden="true">'+x[1]+'</span>'+
     '<strong>'+H(x[2])+'</strong><small>'+H(x[3])+'</small></button>').join('')+'</div></section>';
  shell(content);return;
 }
 let content='<section class="stack"><div class="dashboard-hero">'+
  '<div class="rd-hero-greeting"><span class="rd-hero-avatar" aria-hidden="true">👤</span><div>'+
  '<span class="hero-chip">✦ RD CONNECT • Smart Student Care</span>'+
  '<h2>ยินดีต้อนรับ '+H(state.me.display_name)+'</h2>'+
  '<p>ภาพรวมการดูแลช่วยเหลือนักเรียน • วันที่ '+H(dateText(state.date||dateNow()))+'</p></div></div>'+
  '<button type="button" class="button" data-action="reload-dashboard">↻ ดูข้อมูลล่าสุด</button></div>';
 if(role==='student'||role==='guardian'){
  content+='<h3 class="dashboard-section-title">📊 สถิติภาพรวม</h3>'+
   '<div class="grid four">'+metric('นักเรียนในความดูแล',d.students?.length||0)+metric('สถานะระบบ','LAB')+'</div>'+
   '<h3 class="dashboard-section-title">🌈 แอปพลิเคชัน (Smart Apps)</h3>'+
   '<div class="card smart-apps-card"><div class="grid quick-actions">'+
    quickCard('ดูประวัติการเรียน','nav-history','📘','quick-blue','ประวัติการเข้าเรียนและดูแล')+
    (role==='student'?quickCard('สแกนลงชื่อมาสาย','nav-lateSelf','📷','quick-orange','QR ลงชื่อมาสาย'):'')+
    quickCard('แจ้งเตือน','nav-notify','🔔','quick-pink','รับข่าวสารและ Push')+
   '</div></div>';
 }else{
  const t=d.attendance||{};
  const available=new Set(navItems().map(x=>x[0]));
  const cards=[
   ['daily','📅','เช็คชื่อรายวัน','สำหรับครูที่ปรึกษา','quick-purple'],
   ['period','✅','เช็คชื่อรายคาบ','สำหรับครูผู้สอน','quick-teal'],
   ['timetable','📚','ตารางสอนของฉัน','จัดการคาบเรียน','quick-blue'],
   ['advisorReview','🧑‍🏫','ศูนย์ครูที่ปรึกษา','ติดตามนักเรียนขาดรายคาบ','quick-purple'],
   ['late','⏰','มาสาย','ตรวจสอบรายการมาสาย','quick-teal'],
   ['behavior','⚖️','คะแนนพฤติกรรม','ดูแลพฤติกรรม','quick-orange'],
   ['merit','⭐','คะแนนความดี','ส่งเสริมความดี','quick-blue'],
   ['report','📊','รายงานเช็คชื่อ','ติดตามสถานะ','quick-pink'],
   ['affairsMonitor','🏫','ฝ่ายกิจการนักเรียน','ติดตามการเช็คชื่อ','quick-teal'],
   ['notify','🔔','ศูนย์แจ้งเตือน','อุปกรณ์และตั้งค่า Push','quick-pink'],
   ['admin','⚙️','จัดการระบบ','ข้อมูลโรงเรียน','quick-blue']
  ];
  content+='<h3 class="dashboard-section-title">🌈 แอปพลิเคชัน (Smart Apps)</h3>'+
   '<div class="card smart-apps-card"><div class="grid quick-actions">'+cards.filter(x=>available.has(x[0])).map(x=>
    quickCard(x[2],'nav-'+x[0],x[1],x[4],x[3])).join('')+'</div></div>'+
   '<h3 class="dashboard-section-title">📊 สถิติภาพรวม</h3>'+
   '<div class="grid four">'+metric('นักเรียนทั้งหมด',d.students||0)+
    metric('มาเรียนวันนี้',t.present||0)+metric('ขาดเรียน',t.absent||0)+metric('มาสาย',t.late||0)+'</div>'+
   '<div class="grid three">'+metric('ลาป่วย/ลากิจ',t.leave||0)+'</div>';
  const total=Number(t.present||0)+Number(t.absent||0)+Number(t.late||0)+Number(t.leave||0);
  if(total>0){
   const series=[['มาเรียน',Number(t.present||0),'present'],['ขาดเรียน',Number(t.absent||0),'absent'],['มาสาย',Number(t.late||0),'late'],['ลา',Number(t.leave||0),'leave']];
   content+='<h3 class="dashboard-section-title">📈 สัดส่วนการมาเรียนวันนี้</h3><div class="card rd-attendance-chart">'+
    '<p class="muted">ข้อมูลสรุปเฉพาะวันที่เลือก ไม่ใช่กราฟย้อนหลัง</p>'+
    series.map(x=>'<div class="rd-attendance-row"><span>'+H(x[0])+'</span><div class="rd-attendance-track"><i class="rd-attendance-fill '+x[2]+'" style="width:'+Math.max(0,Math.min(100,Math.round(x[1]/total*100)))+'%"></i></div><strong>'+H(x[1])+'</strong></div>').join('')+'</div>';
  }
 }
 shell(content+'</section>');
}
function selection(date=true){return '<div class="card stack"><div class="row">'+
 field('ห้องที่รับผิดชอบ','<select id="room">'+roomOptions(state.roomId)+'</select>')+
 (date?field('วันที่','<input id="date" type="date" value="'+H(state.date)+'">'):'')+
 '<button type="button" class="button secondary" data-action="reload">แสดงข้อมูล</button></div></div>'}
const statusLabels={present:'มา',absent:'ขาด',late:'สาย',leave:'ลา',truancy:'หนีเรียน'};
function attendanceStudents(items,allowed,periodMode=false){
 if(!items.length)return '<div class="empty">ยังไม่มีรายชื่อนักเรียนในห้องนี้</div>';
 return '<div class="attendance-list">'+items.map(student=>{
  const selected=String(student.status||'');
  const name=H(student.full_name),sid=H(student.student_id),roll=H(student.roll_no),number=H(student.student_no||'');
  const daily=periodMode?'<span class="daily-student-badge daily-ref-'+H(student.daily_status||'unrecorded')+'">'+
   'รายวัน: '+H(statusLabels[student.daily_status]||'ยังไม่บันทึก')+'</span>':'';
  return '<div class="student" data-student-row="'+sid+'" data-selected="'+H(selected)+'">'+
   '<div><div class="student-name">'+roll+'. '+name+'</div>'+
   '<div class="student-sub">รหัส '+number+'</div>'+daily+'</div>'+
   '<div class="pills" role="group" aria-label="สถานะการเข้าเรียนของ '+name+'">'+
    allowed.map(code=>'<button type="button" class="pill '+(selected===code?code:'')+'" data-student="'+sid+'" data-status="'+code+
    '" aria-pressed="'+(selected===code)+'">'+H(statusLabels[code])+'</button>').join('')+
   '</div></div>';
 }).join('')+'</div>';
}
async function daily(){
 if(!state.roomId)return shell('<div class="empty">ยังไม่มีห้องเรียนที่ได้รับมอบหมาย</div>');
 const q=new URLSearchParams({classroom_id:state.roomId,date:state.date});
 const {items}=await API('/api/attendance/daily?'+q);
 const body='<section class="stack"><div><h2>📅 เช็กชื่อรายวัน</h2>'+
  '<p class="muted">สำหรับครูที่ปรึกษา • เช็กชื่อห้องที่รับผิดชอบ</p></div>'+
  selection()+'<div class="card stack"><div class="row between"><h3>รายชื่อนักเรียน</h3>'+
  '<span class="tag">'+H(items.length)+' คน</span></div>'+
  attendanceStudents(items,['present','absent','late','leave'])+
  '<div class="row">'+
   '<button type="button" class="button secondary" data-action="all-present">✓ ตั้งทั้งหมดเป็น มา</button>'+
   '<button type="button" class="button" data-action="save-daily">บันทึกการเช็กชื่อ</button></div></div></section>';
 shell(body);
}
function mondayOf(s){
 const d=new Date(String(s).slice(0,10)+'T00:00:00Z');
 if(Number.isNaN(d.getTime()))return dateNow();
 const delta=(d.getUTCDay()+6)%7;
 d.setUTCDate(d.getUTCDate()-delta);
 return d.toISOString().slice(0,10);
}
function schoolDateForDay(day){
 const start=new Date(mondayOf(state.date||dateNow())+'T00:00:00Z');
 start.setUTCDate(start.getUTCDate()+Number(day)-1);
 return start.toISOString().slice(0,10);
}
async function periodCenterPage(){
 const {items}=await API('/api/timetable');
 const lessons=items.filter(x=>String(x.teacher_id)===String(state.me.id)||state.me.role==='admin');
 const weekdays=['จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์'];
 const first=mondayOf(state.date||dateNow());
 const last=schoolDateForDay(5);
 const periodRange=Array.from({length:10},(_,i)=>i+1);
 const rows=weekdays.map((day,j)=>{
  const number=j+1,selected=lessons.filter(x=>Number(x.day_of_week)===number);
  const cells=periodRange.map(period=>{
   const lesson=selected.find(x=>Number(x.period_start)<=period&&Number(x.period_end)>=period);
   if(!lesson)return '<td class="period-empty"><span>–</span></td>';
   return '<td class="period-occupied"><button type="button" class="period-slot" data-action="period-open:'+H(lesson.id)+':'+number+'"'+
    ' title="เช็คชื่อวิชา '+H(lesson.subject)+' ห้อง '+H(lesson.classroom_label)+'">'+
    '<strong>'+H(lesson.subject)+'</strong><span>'+H(lesson.classroom_label)+'</span>'+
    '<small>คาบ '+H(lesson.period_start)+'-'+H(lesson.period_end)+'</small></button></td>';
  }).join('');
  return '<tr><th scope="row" class="period-day period-day-'+number+'">'+day+
   '<small>'+H(dateText(schoolDateForDay(number)))+'</small></th>'+cells+'</tr>';
 }).join('');
 const week='<div class="period-grid-scroll"><table class="period-week-grid">'+
  '<thead><tr><th>วัน/คาบ</th>'+periodRange.map(period=>
   '<th class="period-column-head"><span class="period-column-number">คาบ '+period+'</span></th>').join('')+
  '</tr></thead><tbody>'+rows+'</tbody></table></div>';
 const title='<div class="period-top"><div><span class="period-eyebrow">RD CONNECT • PERIOD ATTENDANCE</span>'+
  '<h2>✅ เช็กชื่อรายคาบ</h2><p>ตารางเรียนรายสัปดาห์ • เลือกวิชาและคาบเพื่อเช็คชื่อได้ทันที</p></div>'+
  '<button type="button" class="button" data-action="nav-timetable">📚 จัดการตารางสอน</button></div>';
 const buttons='<div class="period-week-controls">'+
  '<button type="button" class="button ghost" data-action="period-week-prev">‹</button>'+
  '<strong>'+H(dateText(first))+' – '+H(dateText(last))+'</strong>'+
  '<button type="button" class="button ghost" data-action="period-week-next">›</button>'+
  '<label class="period-jump-label">เลือกวันที่ <input id="date" type="date" value="'+H(state.date)+'"></label>'+
  '<button type="button" class="button secondary" data-action="reload">แสดง</button></div>';
 shell('<section class="stack period-center">'+title+
  '<div class="period-stats"><div class="period-stat"><span>📚</span><div><strong>'+H(lessons.length)+'</strong><small>รายการตารางสอน</small></div></div>'+
  '<div class="period-stat"><span>🏫</span><div><strong>'+H(new Set(lessons.map(x=>x.classroom_id)).size)+'</strong><small>ห้องเรียนที่สอน</small></div></div>'+
  '<div class="period-stat"><span>📅</span><div><strong>5</strong><small>วันเรียนในสัปดาห์</small></div></div></div>'+
  '<div class="period-tabs"><button type="button" class="active">ตารางสอนรายสัปดาห์</button>'+
  '<button type="button" data-action="nav-timetable">จัดการตารางสอนของฉัน</button></div>'+
  '<div class="card period-week-panel"><div class="period-panel-title"><div><h3>ตารางสอนประจำสัปดาห์</h3>'+
   '<p>เลือกคาบเพื่อเข้าสู่หน้าบันทึกการเข้าเรียน</p></div>'+buttons+'</div>'+week+
   '</div></section>');
}
async function periodCheckin(){
 const {items}=await API('/api/timetable');
 const filtered=items.filter(x=>String(x.teacher_id)===String(state.me.id)||state.me.role==='admin');
 if(!state.timetableId&&filtered[0])state.timetableId=filtered[0].id;
 const selectedLesson='<div class="card stack">'+
  field('วันที่สอน','<input id="date" type="date" value="'+H(state.date)+'">')+
  field('รายวิชาและคาบเรียน','<select id="lesson">'+filtered.map(x=>
   '<option value="'+H(x.id)+'" '+(String(state.timetableId)===String(x.id)?'selected':'')+'>'+
    'คาบ '+H(x.period_start)+'-'+H(x.period_end)+' • '+H(x.classroom_label)+' • '+H(x.subject)+'</option>').join('')+'</select>')+
  '<div class="row"><button type="button" class="button secondary" data-action="nav-timetable">📚 จัดการตารางสอนของฉัน</button>'+
  '<button type="button" class="button ghost" data-action="reload">แสดงข้อมูล</button></div></div>';
 if(!state.timetableId)return shell('<section class="stack"><h2>✅ เช็กชื่อรายคาบ</h2>'+
  selectedLesson+'<div class="empty">ยังไม่มีตารางสอน กรุณาเพิ่มตารางสอนก่อน</div></section>');
 const {items:students}=await API('/api/attendance/period?'+new URLSearchParams({
  timetable_id:state.timetableId,date:state.date
 }));
 const body='<section class="stack">'+
  '<div><h2>✅ เช็กชื่อรายคาบ</h2><p class="muted">สำหรับครูผู้สอน • เลือกวิชาจากตารางสอนของตนเองได้</p></div>'+
  selectedLesson+'<div class="card stack"><div class="row between"><h3>เช็กชื่อรายคาบ</h3>'+
   '<span class="tag">'+H(students.length)+' คน</span></div>'+
   '<p class="muted">แสดงสถานะเช็กชื่อรายวันเป็นข้อมูลประกอบแต่ละคน</p>'+
   attendanceStudents(students,['present','absent','leave'],true)+
   '<div class="row"><button type="button" class="button" data-action="save-period">บันทึกเช็กชื่อรายคาบ</button></div></div></section>';
 shell(body);
}
async function timetable(){
 const {items}=await API('/api/timetable');
 const days=['จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์','อาทิตย์'];
 const isAdmin=state.me.role==='admin';
 const lessons=items.filter(x=>isAdmin||String(x.teacher_id)===String(state.me.id));
 const options=Array.from({length:10},(_,i)=>{const p=i+1;return [String(p),...(p<10?[p+'-'+(p+1)]:[])]}).flat();
 const current=lessons.find(x=>String(x.id)===String(state.editLessonId));
 const value=current?(Number(current.period_start)===Number(current.period_end)?String(current.period_start):
   current.period_start+'-'+current.period_end):'1';
 const inputOptions=options.map(v=>'<option value="'+v+'" '+(v===value?'selected':'')+'>คาบ '+v+'</option>').join('');
 const form='<section class="card stack"><h3>'+(current?'แก้ไขรายการตารางสอน':'เพิ่มรายการตารางสอน')+'</h3>'+
 '<form id="myTimetableForm" data-form="timetable" class="stack teacher-timetable-form">'+
  '<input type="hidden" name="id" value="'+H(current?.id||'')+'">'+
  '<div class="grid two">'+field('ห้องที่สอน','<select name="classroom_id" required>'+
    state.rooms.map(r=>'<option value="'+H(r.id)+'" '+(String(r.id)===String(current?.classroom_id||state.roomId)?'selected':'')+
    '>'+H(r.label)+'</option>').join('')+'</select>')+
   field('วันสอน','<select name="day_of_week">'+days.map((day,i)=>'<option value="'+(i+1)+'" '+
    (Number(current?.day_of_week||1)===i+1?'selected':'')+'>'+day+'</option>').join('')+'</select>')+
  '</div><div class="grid two">'+
   field('รหัสวิชา','<input name="subject_code" maxlength="30" required placeholder="เช่น ว22103" value="'+H(current?.subject_code||'')+'">')+
   field('ชื่อวิชา','<input name="subject" maxlength="120" required placeholder="เช่น วิทยาการคำนวณ" value="'+H(current?.subject||'')+'">')+'</div>'+
  field('คาบเรียน (เดี่ยวหรือคู่ต่อเนื่อง)','<select name="period_range" required>'+inputOptions+'</select>')+
  '<p class="muted">เลือกคาบ 1, 1-2, 2, 2-3 ... 9-10, 10 ระบบจะตรวจคาบสอนซ้ำก่อนบันทึก</p>'+
  (isAdmin?field('ครูผู้สอน (ID)','<input name="teacher_id" type="number" min="1" value="'+H(current?.teacher_id||state.me.id)+'" required>'):'')+
  '<div class="row"><button class="button" type="submit">'+(current?'บันทึกการแก้ไข':'เพิ่มตารางสอน')+'</button>'+
  (current?'<button type="button" class="button secondary" data-action="timetable-cancel">ยกเลิกแก้ไข</button>':'')+
  '</div></form></section>';
 const rows=lessons.map(x=>
   '<tr><td>'+H(days[Number(x.day_of_week)-1]||'-')+'</td>'+
    '<td><strong>'+H(x.period_start===x.period_end?x.period_start:x.period_start+'-'+x.period_end)+'</strong></td>'+
    '<td>'+H(x.classroom_label)+'</td>'+
    '<td>'+H(x.subject_code||'–')+'</td>'+
    '<td>'+H(x.subject)+'</td><td><span class="tag">พร้อมเช็กชื่อ</span></td>'+
    '<td><div class="row">'+
    '<button type="button" class="button secondary" data-action="timetable-edit:'+H(x.id)+'">แก้ไข</button>'+
    '<button type="button" class="button ghost" data-action="timetable-checkin:'+H(x.id)+':'+H(x.day_of_week)+'">เช็กชื่อ</button>'+
    '<button type="button" class="button danger" data-action="archive-timetable:'+H(x.id)+'">ลบ</button>'+
    '</div></td></tr>');
 const list='<section class="card stack"><div class="row between"><h3>ตารางสอนรายสัปดาห์ ('+H(lessons.length)+' รายการ)</h3>'+
  '<span class="muted">เรียงตามวันและคาบ</span></div>'+
  table(['วัน','คาบ','ห้อง','รหัสวิชา','ชื่อวิชา','สถานะ','จัดการ'],rows)+
  '<p class="muted">เพิ่มวิชาที่สอนแล้วสามารถเช็กชื่อรายคาบได้ทันที</p></section>';
 shell('<section class="stack teacher-timetable">'+
  '<div class="period-return"><button type="button" class="button ghost" data-action="nav-period">← กลับตารางสอนรายสัปดาห์</button></div>'+
  '<div><h2>📚 ตารางสอนของฉัน</h2><p class="muted">ครูเพิ่มตารางสอนด้วยตนเองแล้วเช็กชื่อรายคาบได้ทันที ไม่ต้องรออนุมัติ</p></div>'+
  form+list+'</section>');
}
async function behavior(){
 const meritOnly=state.page==='merit';
 const {items:rules}=await API('/api/behavior/rules');
 state.rules=rules;
 const room=state.roomId;
 const roster=room?(await API('/api/behavior/monitor?classroom_id='+encodeURIComponent(room))).items:[];
 const active=roster.some(x=>String(x.id)===String(state.selectedStudentId))?state.selectedStudentId:roster[0]?.id||null;
 state.selectedStudentId=active;
 const studentList='<div class="score-student-list">'+roster.map(x=>
  '<div class="score-student-row"><button type="button" class="score-adjust-select '+(String(x.id)===String(active)?'chosen':'')+
  '" data-action="score-student:'+H(x.id)+'" aria-pressed="'+(String(x.id)===String(active))+'">'+
  '<span class="score-adjust-student-name">'+H(x.roll_no)+'. '+H(x.full_name)+
  '<small>รหัส '+H(x.student_no)+'</small></span><span class="score-adjust-pick-label">'+
   (String(x.id)===String(active)?'เลือกแล้ว':'เลือกนักเรียน')+'</span></button></div>').join('')+
  (roster.length?'':'<div class="empty">ไม่พบนักเรียนในห้องนี้</div>')+'</div>';
 const current=roster.find(x=>String(x.id)===String(active));
 const summary='<section class="card stack"><h3>ข้อมูลนักเรียนและคะแนน</h3>'+
  '<div class="row between"><strong>'+H(current?.full_name||'ยังไม่ได้เลือกนักเรียน')+'</strong>'+
  (current?'<span class="tag">เลขที่ '+H(current.roll_no)+'</span>':'')+'</div>'+
  '<div class="grid four">'+
  metric('คะแนนความดี',current?.merit||0)+metric('คะแนนความผิด',current?.conduct||0)+
  metric('คะแนนปรับพฤติกรรม',current?.adjustment||0)+
  metric('คะแนนผิดคงเหลือ',Math.max(0,Number(current?.conduct||0)-Number(current?.adjustment||0)))+
  '</div></section>';
 const ruleOptions=rules.map(x=>'<option value="'+H(x.id)+'">'+H(x.title)+' • '+H(x.category)+' • -'+H(x.points)+'</option>').join('');
 const kind=meritOnly?'merit':'incident';
 const form='<section class="card stack"><h3>'+(meritOnly?'⭐ บันทึกคะแนนความดี':'⚖️ บันทึกคะแนนพฤติกรรม')+'</h3>'+
  '<form data-form="behavior" class="stack score-entry">'+
   '<input type="hidden" name="student_id" value="'+H(active||'')+'">'+
   '<input type="hidden" name="kind" value="'+kind+'">'+
   '<div class="score-selected"><span class="score-selected-chip">'+H(current?.full_name||'กรุณาเลือกนักเรียนก่อน')+'</span></div>'+
   (meritOnly?
    field('คะแนนความดี','<input type="number" name="points" min="1" step="1" value="5" required>'):
    field('เกณฑ์ความผิด','<select name="rule_id" required>'+ruleOptions+'</select>'))+
   field('วันที่','<input type="date" name="school_date" value="'+H(state.date)+'">')+
   field('รายละเอียด','<textarea name="reason" maxlength="500" placeholder="ระบุรายละเอียดเพิ่มเติม"></textarea>')+
   '<div class="row"><button type="submit" class="button" '+(!active?'disabled':'')+'>บันทึกรายการ</button>'+
   (active?'<button type="button" class="button secondary" data-action="history:'+H(active)+'">ดูประวัติคะแนน</button>':'')+
   '</div></form></section>';
 const all='<section class="card stack"><h3>ติดตามคะแนนนักเรียนทั้งห้อง</h3>'+
  table(['เลขที่','ชื่อ–สกุล','ความดี','ความผิด','ปรับพฤติกรรม','คงเหลือ','ประวัติ'],roster.map(x=>
    '<tr><td>'+H(x.roll_no)+'</td><td>'+H(x.full_name)+'</td><td>'+H(x.merit)+'</td><td>'+H(x.conduct)+
    '</td><td>'+H(x.adjustment)+'</td><td>'+H(Math.max(0,Number(x.conduct)-Number(x.adjustment)))+
    '</td><td>'+btn('เปิด','history:'+x.id,'small ghost')+'</td></tr>'))+'</section>';
 shell('<section class="stack score-entry"><div><h2>'+(meritOnly?'⭐ คะแนนความดี':'⚖️ คะแนนพฤติกรรม')+'</h2>'+
  '<p class="muted">เลือกนักเรียนตามห้อง • แยกคะแนนความดีและความผิด • ดูประวัติได้</p></div>'+
  '<div class="card stack"><div class="score-room-bar">'+selection(false)+'</div>'+
  '<div class="row between"><h3>เลือกรายชื่อนักเรียน</h3><span class="tag">'+H(roster.length)+' คน</span></div>'+
  studentList+'</div>'+summary+form+all+'</section>');
}
async function scoreMonitorPage(){
 const room=state.roomId;
 const items=room?(await API('/api/behavior/monitor?classroom_id='+encodeURIComponent(room))).items:[];
 const total=(type)=>items.reduce((n,x)=>n+Number(x[type]||0),0);
 const content='<section class="stack teacher-score-monitor">'+
  '<header class="rd-score-monitor-hero"><div><span>RD CONNECT • SCORE MONITOR</span>'+
   '<h2>📊 ติดตามคะแนนพฤติกรรม</h2>'+
   '<p>ตรวจสอบคะแนนความดี ความผิด และการปรับพฤติกรรมของนักเรียนตามสิทธิ์ห้องเรียน</p></div></header>'+
  '<div class="card stack">'+selection(false)+'</div>'+
  '<div class="grid four">'+metric('คะแนนความดี',total('merit'))+
   metric('คะแนนความผิด',total('conduct'))+metric('คะแนนปรับพฤติกรรม',total('adjustment'))+
   metric('นักเรียนทั้งหมด',items.length)+'</div>'+
  '<section class="card stack"><h3>คะแนนนักเรียนรายคน</h3>'+
  table(['เลขที่','รหัส','ชื่อ–สกุล','ความดี','ความผิด','ปรับพฤติกรรม','คงเหลือ','ประวัติ'],
   items.map(x=>'<tr><td>'+H(x.roll_no)+'</td><td>'+H(x.student_no)+'</td><td>'+H(x.full_name)+
    '</td><td>'+H(x.merit)+'</td><td>'+H(x.conduct)+'</td><td>'+H(x.adjustment)+
    '</td><td>'+H(Math.max(0,Number(x.conduct)-Number(x.adjustment)))+
    '</td><td>'+btn('ดูประวัติ','history:'+x.id,'small ghost')+'</td></tr>'))+
  '</section></section>';
 shell(content);
}
async function adjustmentPage(){
 const room=state.roomId;
 const items=room?(await API('/api/behavior/monitor?classroom_id='+encodeURIComponent(room))).items:[];
 const selected=items.find(x=>String(x.id)===String(state.adjustStudentId))||
  items.find(x=>Number(x.conduct)>Number(x.adjustment))||null;
 state.adjustStudentId=selected?.id||null;
 const left=selected?Math.max(0,Number(selected.conduct)-Number(selected.adjustment)):0;
 const picker='<div class="score-student-list">'+items.map(x=>{
  const chosen=String(x.id)===String(state.adjustStudentId);
  return '<div class="score-student-row"><button type="button" class="score-adjust-select '+(chosen?'chosen':'')+
   '" data-action="adjust-student:'+H(x.id)+'" aria-pressed="'+chosen+'">'+
   '<span class="score-adjust-student-name">'+H(x.roll_no)+'. '+H(x.full_name)+
   '<small>ความผิดคงเหลือ '+H(Math.max(0,Number(x.conduct)-Number(x.adjustment)))+' คะแนน</small></span>'+
   '<span class="score-adjust-pick-label">'+(chosen?'เลือกแล้ว':'เลือกนักเรียน')+'</span></button></div>';
 }).join('')+'</div>';
 shell('<section class="stack score-adjust-page"><header><h2>🌱 บันทึกการปรับพฤติกรรม</h2>'+
  '<p class="muted">เฉพาะฝ่ายกิจการนักเรียนและผู้ดูแลระบบ • ไม่สามารถปรับเกินคะแนนความผิดคงเหลือ</p></header>'+
  '<section class="card stack"><h3>เลือกห้องและนักเรียน</h3>'+selection(false)+picker+'</section>'+
  '<section class="card stack"><h3>รายละเอียดการปรับพฤติกรรม</h3>'+
  '<div class="score-adjust-selected"><strong>'+H(selected?.full_name||'ยังไม่ได้เลือกนักเรียน')+'</strong>'+
  '<span>คะแนนความผิดคงเหลือ '+H(left)+'</span></div>'+
  '<form data-form="adjustment" class="stack">'+
   '<input type="hidden" name="student_id" value="'+H(state.adjustStudentId||'')+'">'+
   field('คะแนนปรับพฤติกรรม','<input type="number" name="points" min="1" max="'+H(Math.max(1,left))+'" value="'+H(Math.min(left,5)||1)+'" required>')+
   field('เหตุผล','<textarea name="reason" maxlength="255" required placeholder="อธิบายเหตุผลและกิจกรรมการปรับพฤติกรรม"></textarea>')+
   '<button type="submit" class="button" '+(left>0?'':'disabled')+'>บันทึกการปรับพฤติกรรม</button></form></section></section>');
}
async function studentStatisticsPage(){
 if(state.me.role!=='admin')throw Error('admin_only');
 const x=await API('/api/admin/student-statistics');
 const grouped=Object.groupBy?Object.groupBy(x.items,z=>String(z.grade)):x.items.reduce((o,z)=>{
  (o[z.grade]||=[]).push(z);return o},Object.create(null));
 const cards=Object.keys(grouped).sort((a,b)=>Number(a)-Number(b)).map(grade=>
  '<section class="card rd-student-stat-group"><h3>ระดับชั้น ม.'+H(grade)+'</h3>'+
  '<div class="table-wrap">'+table(['ห้องเรียน','จำนวนนักเรียน','การจัดการ'],
   grouped[grade].map(row=>'<tr><td>'+H(row.label)+'</td><td>'+H(row.students)+'</td>'+
    '<td><button type="button" class="button secondary" data-action="admin-room:'+H(row.id)+'">จัดการนักเรียน</button></td></tr>'))+
  '</div></section>').join('');
 shell('<section class="stack rd-student-statistics"><header><h2>📊 สถิติจำนวนนักเรียน</h2>'+
  '<p class="muted">สรุปทุกห้องเรียนจากฐาน MariaDB • แสดงเฉพาะบัญชีผู้ดูแลระบบ</p></header>'+
  '<div class="grid four">'+metric('นักเรียนทั้งหมด',x.total)+metric('ห้องเรียนทั้งหมด',x.classrooms)+
   metric('ห้องที่ยังไม่มีนักเรียน',x.empty)+'</div>'+cards+'</section>');
}
async function adminTabPage(tab,roomId){
 if(state.me.role!=='admin')throw Error('admin_only');
 window.RDParity.selectTab(tab,roomId);
 return window.RDParity.adminPage(parityCtx());
}
async function late(){const {items}=await API('/api/late/queue?date='+encodeURIComponent(state.date));shell(section('รายการมาสาย',`<div class="toolbar">${field('วันที่',`<input id="date" type="date" value="${H(state.date)}">`)}${btn('แสดงข้อมูล','reload','ghost')}</div>`+table(['ชื่อ','ห้อง','เวลาบันทึก'],items.map(x=>`<tr><td>${H(x.full_name)}</td><td>${H(x.classroom_label)}</td><td>${H(x.arrived_at)}</td></tr>`)))+section('QR สำหรับลงชื่อมาสาย',`<div class="check-box"><img src="./api/late/qr.svg" alt="QR ลงชื่อมาสาย" style="width:230px;max-width:100%;display:block;margin-bottom:12px">ลิงก์ถาวรสำหรับนักเรียน: <strong id="late-url">${E(location.origin+ROOT()+'?late=1')}</strong></div><div class="buttons">${btn('คัดลอกลิงก์','copy-late-url','ghost')}</div><p class="hint">นักเรียนต้องเข้าสู่ระบบก่อนลงชื่อมาสาย หลังเวลา 08.00 น. ตามเวลาไทย</p>`))}
async function lateSelf(){shell(section('ลงชื่อมาสาย',`<div class="check-box">หลังเวลา <strong>08.00 น.</strong> นักเรียนสามารถลงชื่อมาสายได้ด้วยบัญชีของตนเอง โดยระบบอนุมัติอัตโนมัติ</div>${btn('ยืนยันการมาสายวันนี้','late-self')}<p class="hint">ระบบจะบันทึกเพียงครั้งเดียวต่อวัน ไม่ต้องกรอกข้อมูลนักเรียนคนอื่น</p>`))}
async function history(studentId){let students;if(studentId){students=[studentId]}else{const x=await API('/api/dashboard');students=x.students||[];}
 if(!students.length)return shell(section('ประวัติของฉัน','<div class="empty">ยังไม่มีนักเรียนที่เชื่อมโยงกับบัญชีนี้</div>'));
 const id=studentId||students[0];state.historyStudent=id;const data=await API(`/api/students/${encodeURIComponent(id)}/records`);const s=data.score.totals;let select='';if(students.length>1)select=`<div class="toolbar">${field('เลือกนักเรียน',`<select id="history-student">${students.map(x=>`<option value="${H(x)}" ${String(x)===String(id)?'selected':''}>นักเรียน ID ${H(x)}</option>`).join('')}</select>`)}${btn('แสดงข้อมูล','history-reload','ghost')}</div>`;
 shell(section('ข้อมูลนักเรียน',select+`<h3>${H(data.student.full_name)} (${H(data.student.student_no)})</h3><div class="cards">${metric('คะแนนความดี',s.merit)}${metric('คะแนนความผิด',s.conduct)}${metric('คะแนนปรับพฤติกรรม',s.adjustment)}${metric('คะแนนผิดคงเหลือ',s.remaining)}</div>`)+section('ประวัติการมาเรียนรายวัน',table(['วันที่','สถานะ'],data.daily.map(x=>`<tr><td>${dateText(x.school_date)}</td><td>${H(statusText[x.status]||x.status)}</td></tr>`)))+section('ประวัติรายคาบ',table(['วันที่','วิชา','คาบ','สถานะ'],data.period.map(x=>`<tr><td>${dateText(x.school_date)}</td><td>${H(x.subject)}</td><td>${H(x.period_start)}</td><td>${H(statusText[x.status]||x.status)}</td></tr>`)))+section('ประวัติคะแนน',table(['วันที่','ประเภท','คะแนน','เหตุผล'],data.score.ledger.map(x=>`<tr><td>${dateText(x.created_at)}</td><td>${H(x.score_type)}</td><td>${H(x.points)}</td><td>${H(x.reason)}${x.is_void?' (ยกเลิก)':''}</td></tr>`)))+section('ประวัติพฤติกรรม',table(['วันที่','เหตุผล','ครั้งที่','คะแนนที่หัก','จัดการ'],data.score.incidents.map(x=>`<tr><td>${dateText(x.school_date)}</td><td>${H(x.reason)}${x.is_void?' (ยกเลิก)':''}</td><td>${H(x.warning_number)}</td><td>${H(x.points_applied)}</td><td>${!x.is_void&&['admin','teacher','affairs'].includes(state.me.role)&&(state.me.role==='admin'||state.me.role==='affairs'||String(x.recorded_by)===String(state.me.id))?btn('ยกเลิก','void-incident:'+x.id,'small danger'):''}</td></tr>`))))}
async function adminPage(){return window.RDParity.adminPage(parityCtx())}
async function attendanceOverviewPage(){return window.RDParity.report(parityCtx())}
async function notifications(){
 const requests=[API('/api/notifications'),API('/api/notification-preferences'),API('/api/push/devices'),API('/api/push/lab-test/status')];
 if(state.me.role==='admin'){requests.push(API('/api/admin/push/overview'));requests.push(API('/api/admin/push/auto-pilot'))}
 const [out,pref,devices,lab,overview,auto]=await Promise.all(requests);
 const current=Object.fromEntries(pref.items.map(x=>[x.event_key,Number(x.enabled)===1]));
 const names={attendance_daily:'เช็คชื่อรายวัน',attendance_reminder:'เตือนครูที่ปรึกษา',truancy:'หนีเรียนรายคาบ',late:'ลงชื่อมาสาย',behavior:'พฤติกรรม',score:'คะแนนความดีและปรับพฤติกรรม',test_push:'แจ้งเตือนทดสอบ LAB'};
 const statuses={queued:'รอส่ง',processing:'กำลังลองส่ง / รอส่งซ้ำ',sent:'Push Service รับคำขอแล้วบางอุปกรณ์',failed:'ส่งไม่สำเร็จ / ไม่มีอุปกรณ์ที่อนุญาต'};
 const items=table(['วันที่','หัวข้อ','รายละเอียด','ผลจากบริการ Push'],out.items.map(x=>'<tr><td>'+dateText(x.created_at)+'</td><td>'+H(x.title)+'</td><td>'+H(x.body)+'</td><td>'+H(statuses[x.state]||x.state)+(Number(x.accepted)?' • รับคำขอ '+Number(x.accepted)+' อุปกรณ์':'')+(Number(x.retrying)?' • รอส่งซ้ำ '+Number(x.retrying):'')+'</td></tr>'));
 const deviceTable=table(['อุปกรณ์','สถานะ','จัดการ'],devices.items.map((d,i)=>'<tr><td>อุปกรณ์ #'+H(d.id)+'</td><td>'+(d.active?'เปิดรับ':'ปิดรับ')+'</td><td>'+(d.active?btn('ปิดรับบนอุปกรณ์นี้','push-disable:'+d.id,'small danger'):'-')+'</td></tr>'));
 const preferenceList=Object.entries(names).filter(([key])=>key!=='test_push').map(([key,label])=>'<label class="check-row"><input type="checkbox" data-pref="'+H(key)+'" '+(current[key]===false?'':'checked')+'> '+H(label)+'</label>').join('');
 let aggregate='';
 if(overview){
  const chart=table(['ประเภท','สถานะคิว','จำนวน'],overview.queue.map(x=>'<tr><td>'+H(names[x.event_key]||x.event_key)+'</td><td>'+H(statuses[x.state]||x.state)+'</td><td>'+H(x.total)+'</td></tr>'));
  const receipt=table(['ผลการส่งรายอุปกรณ์','จำนวน'],overview.receipts.map(x=>'<tr><td>'+H(x.state==='accepted'?'Push Service รับคำขอ':x.state)+'</td><td>'+H(x.total)+'</td></tr>'));
  aggregate=section('สรุป Push ทั้งระบบ (Admin เท่านั้น • 7 วัน)', '<p class="hint">อุปกรณ์เปิดรับรวม '+H(overview.active_devices)+' รายการ • ไม่มีการแสดง Endpoint หรือ Key</p>'+chart+receipt);
 }
 let autoPanel='';
 if(auto){
  const counts=auto.enabled?table(['เหตุการณ์','สถานะ','คิวใหม่'],(auto.pending||[]).map(x=>'<tr><td>'+H(names[x.event_key]||x.event_key)+'</td><td>'+H(statuses[x.state]||x.state)+'</td><td>'+H(x.total)+'</td></tr>')):'';
  autoPanel=section('Push อัตโนมัติ (Phase 2E LAB)',
   '<p class="hint">'+(auto.enabled?'เปิดสิทธิ์ Pilot สำหรับ '+H(auto.recipients_in_allowlist)+' บัญชีสมมติ':'ยังปิดอยู่ — ปลอดภัยตามค่าเริ่มต้น')+'</p>'+
   '<p class="hint">เวลาอนุญาต (กรุงเทพฯ) 07:00–20:00 • รับคิวใหม่ไม่เกิน 120 นาที • ไม่ส่ง test_push หรือคิวเก่าที่ค้างอยู่</p>'+
   '<p class="hint">สถานะนี้เป็นเพียงการตั้งค่าของ LAB ไม่ได้ยืนยันว่าเปิด Cron แล้ว ต้องทดสอบก่อนเปิด Cron จริง</p>'+counts);
 }
 const labPanel=lab.enabled?section('ศูนย์ทดสอบ Push สำหรับบัญชีสมมติ',
  '<p class="hint">บัญชีนี้ได้รับอนุญาตทดสอบ • อุปกรณ์ที่ลงทะเบียน '+H(lab.active_devices)+' เครื่อง • กดเข้าคิวแล้วต้องให้ผู้ดูแลสั่งส่งทดลองแยกต่างหาก</p>'+
  '<div class="buttons">'+(lab.can_queue?btn('สร้างคิว Push ทดลองถึงบัญชีนี้','push-lab-queue','ghost'):'<span class="hint">ต้องเปิด Push บนอุปกรณ์ทดลองก่อน</span>')+btn('ตรวจสถานะคิวทดลอง','push-lab-refresh','ghost')+'</div>'+
  (lab.recent?'<p>รายการทดสอบล่าสุด #'+H(lab.recent.id)+' • '+H(statuses[lab.recent.state]||lab.recent.state)+' • '+dateText(lab.recent.created_at)+'</p>':'<p class="hint">ยังไม่มีรายการ Push ทดสอบในบัญชีนี้</p>')+
  '<p class="hint">ข้อความบนหน้าจอล็อกเป็นข้อความทั่วไป ไม่แสดงชื่อหรือข้อมูลนักเรียน • จำกัด 1 รายการต่อ 10 นาที</p>'):'';
 shell(section('รายการแจ้งเตือน',items+'<p class="hint">สถานะ sent หมายถึง Push Service รับคำขอเท่านั้น ยังไม่ยืนยันว่ามีคนเปิดอ่านหรือมือถือแสดงผล</p>')+
 section('จัดการอุปกรณ์ของฉัน','<p class="hint">รหัสบัญชีของฉันสำหรับกำหนดบัญชีทดลอง: #'+H(state.me.id)+'</p><div class="buttons">'+btn('เปิด Push บนอุปกรณ์นี้','enable-push','ghost')+btn('ตรวจสถานะ Push ในเบราว์เซอร์','push-device-status','ghost')+'</div><p class="hint">ใช้งานจริงได้เฉพาะหลังผู้ดูแลเปิดตัวส่ง Push และตรวจสิทธิ์บัญชีทดลองเท่านั้น</p>'+deviceTable)+
 labPanel+section('ตั้งค่าประเภทแจ้งเตือน',preferenceList)+aggregate+autoPanel);
}
async function render(){try{switch(state.page){case 'home':return await home();case 'daily':return await daily();case 'period':return await periodCenterPage();case 'periodCheckin':return await periodCheckin();case 'timetable':return await timetable();case 'behavior':return await behavior();case 'merit':return await behavior();case 'scoreMonitor':return await scoreMonitorPage();case 'adjustment':return await adjustmentPage();case 'studentStatistics':return await studentStatisticsPage();case 'adminStudents':return await adminTabPage('students');case 'staffAccounts':return await adminTabPage('accounts');case 'advisorManagement':return await adminTabPage('advisors');case 'portalAccounts':return await adminTabPage('portals');case 'importData':return await adminTabPage('import');case 'criteriaManagement':return await adminTabPage('rules');case 'schoolSettings':return await adminTabPage('settings');case 'report':return await attendanceOverviewPage();case 'advisorReview':return window.RDAdvisorCenter.render(advisorCtx());case 'gradeHead':return window.RDSchoolOps.gradeReport(opsCtx());case 'affairsMonitor':return window.RDSchoolOps.attendanceMonitor(affairsCtx());case 'late':return await late();case 'lateSelf':return lateSelf();case 'history':return await history();case 'admin':return await adminPage();case 'notify':return await notifications();default:return await home()}}catch(e){shell(section('ไม่สามารถโหลดข้อมูล',`<div class="empty">${H(e.message)}</div>`));notify(e.message,true)}}
const formData=f=>Object.fromEntries(new FormData(f).entries());
async function submit(f){const type=f.dataset.form;if(type?.startsWith('p:'))return window.RDParity.submit(parityCtx(),f);if(type==='advisor:filter')return window.RDAdvisorCenter.submit(advisorCtx(),f);if(type?.startsWith('ops:'))return window.RDSchoolOps.submit(opsCtx(),f);const x=formData(f);if(type==='login'){const d=await API('/api/auth/login',{method:'POST',body:{username:x.username,password:x.password,remember:Boolean(x.remember)}});state.me=d.account;state.csrf=d.csrf;await initHome();return}
 if(type==='adjustment'){const studentId=Number(x.student_id),points=Number(x.points);if(!Number.isInteger(studentId)||studentId<1||!Number.isSafeInteger(points)||points<1)throw Error('กรุณาเลือกนักเรียนและคะแนน');await API('/api/behavior/score',{method:'POST',body:{student_id:studentId,score_type:'adjustment',points,reason:x.reason}});notify('บันทึกการปรับพฤติกรรมแล้ว');return render()}
 if(type==='timetable'){const period=String(x.period_range||'1').split('-').map(Number);const lesson={...x,period_start:period[0],period_end:period[1]||period[0],teacher_id:state.me.role==='admin'?x.teacher_id:state.me.id};delete lesson.period_range;const id=x.id;await API(id?`/api/timetable/${id}/update`:'/api/timetable',{method:'POST',body:lesson});state.editLessonId=null;notify('บันทึกตารางสอนแล้ว');return render()}
 if(type==='behavior'){const body=x.kind==='incident'?{student_id:x.student_id,rule_id:x.rule_id,school_date:x.school_date,reason:x.reason||undefined}:{student_id:x.student_id,score_type:x.kind,points:Number(x.points),reason:x.reason};const p=x.kind==='incident'?'/api/behavior/incident':'/api/behavior/score';const d=await API(p,{method:'POST',body});notify('บันทึกคะแนนสำเร็จ'+(d.warning_number?' • เตือนครั้งที่ '+d.warning_number:''));return render()}
 if(type==='account'){await API('/api/admin/accounts',{method:'POST',body:{...x,update:!!x.update}});notify('บันทึกบัญชีแล้ว');return render()}
 if(type==='student'){await API('/api/admin/students',{method:'POST',body:{...x,update:!!x.update}});notify('บันทึกข้อมูลนักเรียนแล้ว');return render()}
 if(type==='link'){await API('/api/admin/links',{method:'POST',body:x});notify('เชื่อมบัญชีแล้ว');return}
 if(type==='advisors'){await API(`/api/admin/classrooms/${x.classroom_id}/advisors`,{method:'POST',body:{teacher_ids:String(x.teacher_ids).split(',').map(a=>a.trim()).filter(Boolean)}});notify('บันทึกครูที่ปรึกษาแล้ว');return}
 if(type==='rule'){await API('/api/behavior/rules',{method:'POST',body:{...x,warnings_free:Number(x.warnings_free),points:Number(x.points)}});notify('สร้างเกณฑ์แล้ว');return}
 if(type==='import'){const file=f.querySelector('[type=file]').files?.[0];if(!file)throw Error('กรุณาเลือกไฟล์ CSV');const text=await file.text();const items=parseCSV(text);if(!items.length)throw Error('ไม่มีข้อมูลนำเข้า');if(!confirm(`นำเข้า ${items.length} รายการ ลงฐานทดสอบ?`))return;let count=0;for(let i=0;i<items.length;i+=150){const d=await API('/api/admin/import',{method:'POST',body:{type:x.type,update:!!x.update,items:items.slice(i,i+150)}});count+=d.count;notify(`นำเข้า ${count}/${items.length} รายการ`)}return render()}
}
function parseCSV(txt){txt=txt.replace(/^\uFEFF/,'');const rows=[];let item='',row=[],quote=false;for(let i=0;i<txt.length;i++){const ch=txt[i];if(ch==='"'){if(quote&&txt[i+1]==='"'){item+='"';i++}else quote=!quote}else if(ch===','&&!quote){row.push(item);item=''}else if((ch==='\n'||ch==='\r')&&!quote){if(ch==='\r'&&txt[i+1]==='\n')i++;row.push(item);if(row.some(x=>x.length))rows.push(row);row=[];item=''}else item+=ch}if(quote)throw Error('CSV มีเครื่องหมายคำพูดไม่ครบ');row.push(item);if(row.some(x=>x.length))rows.push(row);const headers=rows.shift()?.map(x=>x.trim());if(!headers?.length)throw Error('CSV ไม่มีหัวตาราง');if(rows.length>10000)throw Error('ไฟล์ CSV มีข้อมูลมากเกิน');return rows.map(r=>Object.fromEntries(headers.map((h,i)=>[h,r[i]||''])))}
async function initHome(){const m=await API('/api/me');state.me=m.account;state.csrf=m.csrf;state.date=dateNow();const room=await API('/api/classrooms');state.rooms=room.items;state.roomId=state.rooms[0]?.id||null;state.page=new URL(location.href).searchParams.has('late')&&state.me.role==='student'?'lateSelf':'home';return render()}
async function action(k){
 if(k.startsWith('p:'))return window.RDParity.action(parityCtx(),k);if(k.startsWith('advisor:'))return window.RDAdvisorCenter.action(advisorCtx(),k);if(k.startsWith('ops:'))return window.RDSchoolOps.action(opsCtx(),k);
 if(k.startsWith('login-role:')){const role=k.split(':')[1];if(!['choose','staff','student','guardian'].includes(role))return;ui.loginRole=role;loginView();}

 if(k==='sidebar-collapse'){ui.sidebarCollapsed=!ui.sidebarCollapsed;app.querySelector('.rd-layout')?.classList.toggle('sidebar-collapsed',ui.sidebarCollapsed);return}
 if(k==='mobile-more'||k==='mobile-close'){const sheet=app.querySelector('.mobile-sheet'),shade=app.querySelector('.mobile-shade');if(!sheet||!shade)return;const open=k==='mobile-more'&&sheet.hidden;sheet.hidden=!open;shade.hidden=!open;if(open)sheet.querySelector('[data-action="mobile-close"]')?.focus();else app.querySelector('.mobile-more')?.focus();return}
 if(k==='theme-toggle'){const dark=document.documentElement.dataset.theme==='dark';document.documentElement.dataset.theme=dark?'light':'dark';try{localStorage.setItem('rd-rebuild-theme',dark?'light':'dark')}catch{}document.querySelectorAll('[data-action="theme-toggle"]').forEach(b=>b.textContent=dark?'☾':'☀');return}
 if(k.startsWith('nav-')){state.page=k.slice(4);return render()}
 if(k==='logout'){await API('/api/auth/logout',{method:'POST',body:{}});state.me=null;state.csrf=null;return loginView()}
 if(k==='password'){const a=prompt('รหัสผ่านปัจจุบัน');if(a===null)return;const b=prompt('รหัสผ่านใหม่ (อย่างน้อย 8 ตัว)');if(b===null)return;await API('/api/auth/change-password',{method:'POST',body:{current_password:a,new_password:b}});state.me=null;state.csrf=null;notify('เปลี่ยนรหัสผ่านสำเร็จ กรุณาเข้าสู่ระบบใหม่');return loginView()}
 if(k==='reload-dashboard'){state.date=dateNow();return home()}
 if(k==='reload'){state.date=document.getElementById('date')?.value||state.date;state.roomId=document.getElementById('room')?.value||state.roomId;state.timetableId=document.getElementById('lesson')?.value||state.timetableId;return render()}
 if(k.startsWith('period-open:')){const [,id,day]=k.split(':');state.timetableId=id;state.date=schoolDateForDay(day);state.page='periodCheckin';return periodCheckin()}
 if(k==='period-week-prev'||k==='period-week-next'){const date=new Date((state.date||dateNow())+'T00:00:00Z');date.setUTCDate(date.getUTCDate()+(k==='period-week-prev'?-7:7));state.date=date.toISOString().slice(0,10);return periodCenterPage()}
 if(k.startsWith('score-student:')){state.selectedStudentId=k.split(':')[1];return behavior()}
 if(k.startsWith('adjust-student:')){state.adjustStudentId=k.split(':')[1];return adjustmentPage()}
 if(k.startsWith('admin-room:')){state.roomId=k.split(':')[1];state.page='adminStudents';return adminTabPage('students',state.roomId)}
 if(k==='all-present'){document.querySelectorAll('[data-student-row]').forEach(row=>{row.dataset.selected='present';row.querySelectorAll('[data-status]').forEach(b=>{const active=b.dataset.status==='present';b.classList.toggle(b.dataset.status,active);b.setAttribute('aria-pressed',String(active))})});return}
 if(['save-daily','save-period'].includes(k)){const entries=[...document.querySelectorAll('[data-student-row]')].map(e=>({student_id:e.dataset.studentRow,status:e.dataset.selected})).filter(x=>x.status);if(!entries.length)throw Error('กรุณาเลือกสถานะก่อนบันทึก');const body=k==='save-daily'?{classroom_id:state.roomId,school_date:state.date,entries}:{timetable_id:state.timetableId,school_date:state.date,entries};await API(k==='save-daily'?'/api/attendance/daily':'/api/attendance/period',{method:'POST',body});notify('บันทึกการเช็คชื่อแล้ว');return render()}
 if(k.startsWith('archive-timetable:')){const id=k.split(':')[1];if(!confirm('ยกเลิกตารางสอนนี้?'))return;await API(`/api/timetable/${id}/archive`,{method:'POST',body:{}});notify('ยกเลิกตารางสอนแล้ว');return render()}
 if(k.startsWith('timetable-edit:')||k.startsWith('edit-timetable:')){state.editLessonId=k.split(':')[1];return timetable()}
 if(k==='timetable-cancel'){state.editLessonId=null;return timetable()}
 if(k.startsWith('timetable-checkin:')){const [,id,day]=k.split(':');state.timetableId=id;state.date=schoolDateForDay(day);state.page='periodCheckin';return periodCheckin()}
 if(k.startsWith('history:'))return history(k.split(':')[1]);
 if(k.startsWith('void-incident:')){const id=k.split(':')[1];if(!confirm('ยกเลิกรายการพฤติกรรมนี้?'))return;await API('/api/behavior/incident/'+id+'/void',{method:'POST',body:{}});notify('ยกเลิกรายการแล้ว');return history(state.historyStudent)}
 if(k==='history-reload')return history(document.getElementById('history-student').value);
 if(k==='late-self'){await API('/api/late/self',{method:'POST',body:{}});notify('ลงชื่อมาสายสำเร็จ');return}
 if(k==='copy-late-url'){await navigator.clipboard.writeText(location.origin+ROOT()+'?late=1');return notify('คัดลอกลิงก์แล้ว')}
 if(k.startsWith('csv-')){const samples={'csv-accounts':'username,display_name,role,password\nteacher001,คุณครูตัวอย่าง,teacher,ChangeMe123!\n','csv-students':'student_no,full_name,classroom_id,roll_no\n10001,นักเรียนตัวอย่าง,1,1\n','csv-links':'account_username,student_no,role\nguardian001,10001,guardian\n','csv-advisors':'teacher_username,grade,room\nteacher001,1,1\n'};const s=samples[k];const blob=new Blob(['\uFEFF'+s],{type:'text/csv;charset=utf-8'}),href=URL.createObjectURL(blob),a=document.createElement('a');a.href=href;a.download=k.replace('csv-','')+'-template.csv';a.click();setTimeout(()=>URL.revokeObjectURL(href),1000);return}
 if(k==='push-lab-queue'){if(!confirm('สร้างแจ้งเตือนทดสอบสำหรับบัญชีที่ล็อกอินอยู่? ระบบยังไม่ส่งทันที'))return;const result=await API('/api/push/lab-test/queue',{method:'POST',body:{}});notify(result.queued?'เข้าคิวทดลองแล้ว (ยังไม่ส่ง)':'มีคิวทดลองอยู่แล้ว • จำกัดทุก 10 นาที');return notifications()}
 if(k==='push-lab-refresh')return notifications();
 if(k==='push-device-status'){if(!('serviceWorker'in navigator)||!('PushManager'in window))throw Error('เบราว์เซอร์ไม่รองรับ Web Push');const reg=await navigator.serviceWorker.getRegistration(ROOT());const sub=reg?await reg.pushManager.getSubscription():null;const permission=('Notification'in window)?Notification.permission:'unsupported';return notify('เบราว์เซอร์: '+(sub?'มี Push Subscription':'ยังไม่ได้สมัคร Push')+' • สิทธิ์แจ้งเตือน: '+permission)}
 if(k.startsWith('push-disable:')){const id=k.split(':')[1];if(!confirm('ปิดรับ Push สำหรับอุปกรณ์นี้?'))return;await API('/api/push/devices/'+encodeURIComponent(id)+'/disable',{method:'POST',body:{}});notify('ปิดรับบนอุปกรณ์แล้ว');return notifications()}
 if(k==='enable-push'){if(!('serviceWorker'in navigator)||!('PushManager'in window))throw Error('อุปกรณ์ไม่รองรับ Push');const publicKey=(await API('/api/push/key')).key;if(!publicKey)throw Error('ยังไม่ได้ตั้งค่า VAPID บนเซิร์ฟเวอร์');const permission=await Notification.requestPermission();if(permission!=='granted')throw Error('ยังไม่ได้อนุญาตแจ้งเตือน');const reg=await navigator.serviceWorker.register(ROOT()+'sw.js',{scope:ROOT()});const key=Uint8Array.from(atob(publicKey.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));const sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});await API('/api/push/subscribe',{method:'POST',body:sub.toJSON()});notify('ลงทะเบียนแจ้งเตือนแล้ว');return notifications()}
}
app.addEventListener('click',async e=>{const statusButton=e.target.closest('button[data-status][data-student]');if(statusButton){const row=statusButton.closest('[data-student-row]');if(!row)return;row.dataset.selected=statusButton.dataset.status;row.querySelectorAll('button[data-status]').forEach(b=>{const active=b===statusButton;b.classList.toggle(b.dataset.status,active);b.setAttribute('aria-pressed',String(active))});return}const nav=e.target.closest('[data-page]');if(nav){state.page=nav.dataset.page;return render()}const b=e.target.closest('[data-action]');if(!b)return;try{await action(b.dataset.action)}catch(ex){notify(ex.message,true)}});
app.addEventListener('change',async e=>{if(e.target.dataset.pChange){try{await window.RDParity.change(parityCtx(),e.target)}catch(ex){notify(ex.message,true)}return}if(e.target.name==='category'){const v={minor:2,moderate:1,serious:0,very_serious:0}[e.target.value];const t=e.target.closest('form')?.elements.namedItem('warnings_free');if(t)t.value=v}const key=e.target.dataset.pref;if(key){try{await API('/api/notification-preferences',{method:'POST',body:{event_key:key,enabled:e.target.checked}});notify('บันทึกการตั้งค่าแล้ว')}catch(x){notify(x.message,true)}}});
app.addEventListener('input',e=>{if(e.target.dataset.pInput)return window.RDParity.input(parityCtx(),e.target);if(!e.target.matches('[data-nav-search]'))return;const term=e.target.value.toLocaleLowerCase('th-TH').trim();app.querySelectorAll('.nav-group').forEach(group=>{let count=0;group.querySelectorAll('button[data-page]').forEach(button=>{const match=button.textContent.toLocaleLowerCase('th-TH').includes(term);button.hidden=!match;if(match)count++});group.hidden=count===0})});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!app.querySelector('.mobile-sheet')?.hidden){const sheet=app.querySelector('.mobile-sheet'),shade=app.querySelector('.mobile-shade');if(sheet)sheet.hidden=true;if(shade)shade.hidden=true;app.querySelector('.mobile-more')?.focus()}});
app.addEventListener('submit',async e=>{const f=e.target.closest('[data-form]');if(!f)return;e.preventDefault();const b=f.querySelector('[type=submit],button.btn');if(b)b.disabled=true;try{await submit(f)}catch(ex){notify(ex.message,true)}finally{if(b)b.disabled=false}});
(async()=>{try{await initHome()}catch{loginView()}})();

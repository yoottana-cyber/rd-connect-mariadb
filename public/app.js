'use strict';
const app=document.getElementById('app');
const state={me:null,csrf:null,rooms:[],page:'home',date:null,roomId:null,timetableId:null,rules:[],lastRecords:null};
const ui={sidebarCollapsed:false,loginRole:'choose'};
try{if(localStorage.getItem('rd-rebuild-theme')==='dark')document.documentElement.dataset.theme='dark'}catch{}
const parityCtx=()=>({state,API,render,shell,notify,parseCSV});
const opsCtx=()=>({state,API,render,shell,notify});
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
 const u=state.me,r=u.role,a=[['home','ภาพรวม','⌂']];
 if(['admin','teacher','affairs'].includes(r)){
  a.push(['daily','เช็กชื่อรายวัน','📅'],['period','เช็กชื่อรายคาบ','✅'],
   ['timetable','ตารางสอนของฉัน','📚'],['advisorReview','ศูนย์ครูที่ปรึกษา','🧑‍🏫'],
   ['late','มาสาย','⏰']);
  if(r==='admin'||r==='affairs'||u.affairs_duty)a.push(['lateGate','QR มาสาย','📷']);
  a.push(['behavior','คะแนนพฤติกรรม','⚖️'],['scoreMonitor','ติดตามคะแนนพฤติกรรม','📊'],
   ['merit','คะแนนความดี','⭐'],['alerts','ตรวจสอบขาด','🔎'],['report','รายงานเช็คชื่อ','📈']);
  if(r==='admin'||r==='affairs'||u.affairs_duty)a.push(['adjustment','บันทึกการปรับพฤติกรรม','🌱'],
   ['studentAffairs','ฝ่ายกิจการนักเรียน','🏫']);
  if(r==='admin'||r==='affairs'||u.affairs_duty||u.head_grades?.length)
   a.push(['gradeHead','รายงานหัวหน้าระดับ','📊']);
 }
 if(['student','guardian'].includes(r))a.push(['history','ประวัติของฉัน','📘']);
 if(r==='student')a.push(['lateSelf','สแกนลงชื่อมาสาย','📷']);
 if(r==='admin'){
  a.push(['studentStatistics','สถิติจำนวนนักเรียน','📊'],
   ['adminStudents','จัดการนักเรียน','🎓'],
   ['portalStudentAccounts','บัญชีนักเรียน','🎒'],
   ['portalGuardianAccounts','บัญชีผู้ปกครอง','👥'],
   ['portalGuardianLinks','ความสัมพันธ์ผู้ปกครอง','🔗'],
   ['admin','ครูและระบบ','⚙️'],
   ['schoolSettings','ตั้งค่าระบบโรงเรียน','🏫'],
   ['timetableAudit','ตรวจสอบตารางสอน','🔍']);
 }
 a.push(['notify','แจ้งเตือน','🔔']);
 return a;
}
const descriptions={
 home:'ภาพรวมการดูแลช่วยเหลือนักเรียน',
 daily:'บันทึกสถานะการมาเรียนประจำวันโดยครูที่ปรึกษา',
 period:'ตรวจสอบการเข้าเรียนรายคาบและสถานะเช็คชื่อรายวัน',
 timetable:'จัดการตารางสอนรายสัปดาห์ของผู้สอน',
 advisorReview:'ติดตามรายการไม่เข้าคาบของนักเรียนในความดูแล',
 alerts:'ตรวจสอบข้อมูลขาดรายคาบก่อนสรุปเหตุการณ์',
 late:'ข้อมูลนักเรียนมาสายตามวันที่เลือก',
 lateGate:'จุดสแกน QR ลงชื่อมาสายของนักเรียน',
 behavior:'บันทึกคะแนนพฤติกรรมตามเกณฑ์โรงเรียน',
 scoreMonitor:'ติดตามคะแนนความดี ความผิด และคงเหลือแบบอ่านอย่างเดียว',
 adjustment:'บันทึกคะแนนการปรับพฤติกรรม',
 merit:'บันทึกคะแนนความดีแยกจากคะแนนพฤติกรรม',
 report:'ติดตามความครบถ้วนของการเช็คชื่อรายวัน',
 studentAffairs:'ดูแลกิจการนักเรียนและติดตามเช็คชื่อทั้งโรงเรียน',
 gradeHead:'รายงานเฉพาะระดับชั้นที่ได้รับมอบหมาย',
 history:'ประวัติการเข้าเรียนและพฤติกรรม',
 lateSelf:'ลงชื่อมาสายด้วยบัญชีของนักเรียน',
 studentStatistics:'ตรวจนับจำนวนผู้เรียนรายห้องและระดับชั้น',
 adminStudents:'จัดการข้อมูลทะเบียนนักเรียน',
 portalStudentAccounts:'จัดการบัญชีผู้เรียน',
 portalGuardianAccounts:'จัดการบัญชีผู้ปกครอง',
 portalGuardianLinks:'กำหนดความเชื่อมโยงนักเรียนกับผู้ปกครอง',
 admin:'ครูและบุคลากร งานที่ปรึกษา และระบบ',
 schoolSettings:'ตั้งค่าข้อมูลโรงเรียนและปีการศึกษา',
 timetableAudit:'ตรวจสอบคาบซ้อนของครูและห้องเรียน',
 notify:'รับและจัดการการแจ้งเตือน'
};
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
  ['การเช็กชื่อและติดตาม',['daily','period','timetable','advisorReview','late','lateGate','alerts','lateSelf','report'],'◷'],
  ['ดูแลและส่งเสริม',['behavior','scoreMonitor','adjustment','merit','history','studentAffairs','gradeHead'],'✦'],
  ['งานบริหารระบบ',['studentStatistics','adminStudents','portalStudentAccounts','portalGuardianAccounts','portalGuardianLinks','admin','schoolSettings','timetableAudit','notify'],'▦']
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
function selection(date=true){return `<div class="toolbar">${field('ห้องเรียน',`<select id="room">${roomOptions(state.roomId)}</select>`)}${date?field('วันที่',`<input id="date" type="date" value="${H(state.date)}">`):''}<button class="btn ghost" data-action="reload">แสดงข้อมูล</button></div>`}
function statusSelect(studentId,value,allowed){return `<select class="status" data-student="${H(studentId)}">${['',...allowed].map(x=>`<option value="${x}" ${x===(value||'')?'selected':''}>${x?statusText[x]:'ยังไม่บันทึก'}</option>`).join('')}</select>`}
async function daily(){
 if(!state.roomId)return shell('<section class="stack"><div class="empty">ยังไม่มีห้องเรียนที่ได้รับมอบหมาย</div></section>');
 const query=new URLSearchParams({classroom_id:state.roomId,date:state.date});
 const {items}=await API('/api/attendance/daily?'+query);
 window.RDOriginalMenus.daily({state,shell},items);
}
async function period(){
 const {items}=await API('/api/timetable');
 const filtered=items.filter(x=>String(x.teacher_id)===String(state.me.id)||state.me.role==='admin');
 if(!state.timetableId||!filtered.some(x=>String(x.id)===String(state.timetableId))){
  state.timetableId=filtered[0]?.id||null;
 }
 if(!filtered.length)return shell('<section class="stack"><div class="card warn">ยังไม่มีตารางสอน กรุณาเพิ่มตารางสอนก่อน</div>'+
  '<div class="card stack">'+btn('📚 จัดการตารางสอนของฉัน','nav-timetable','ghost')+'</div></section>');
 state.todayForPeriod=dateNow();
 if(state.me.role!=='admin'&&state.periodView!=='roster'){
  const week=await API('/api/timetable/week-status?start='+encodeURIComponent(state.weekStart||dateNow()));
  state.weekStart=week.start;
  return window.RDOriginalWeek.render({state,shell},filtered,week);
 }
 const {items:students}=await API('/api/attendance/period?'+new URLSearchParams({timetable_id:state.timetableId,date:state.date}));
 const rosterShell=body=>shell((state.me.role==='admin'?'':'<div class="period-return">'+
  '<button type="button" class="button ghost" data-action="period-week">← กลับตารางสอนรายสัปดาห์</button></div>')+body);
 return window.RDOriginalMenus.period({state,shell:rosterShell},students,filtered);
}
async function timetable(){
 const {items}=await API('/api/timetable');
 window.RDOriginalMenus.timetable({state,shell},items);
}
async function behavior(){
 const meritOnly=state.page==='merit',adjustmentOnly=state.page==='adjustment';
 const {items:rules}=await API('/api/behavior/rules');
 state.rules=rules;
 let students=[];
 if(state.roomId){
  const d=await API('/api/behavior/monitor?classroom_id='+encodeURIComponent(state.roomId));
  students=d.items||[];
 }
 window.RDOriginalMenus.behavior({state,shell},students,rules,meritOnly,adjustmentOnly);
}
async function scoreMonitor(){
 if(!state.roomId)return shell('<div class="card empty">ยังไม่ได้เลือกห้องเรียน</div>');
 const {items}=await API('/api/behavior/monitor?classroom_id='+encodeURIComponent(state.roomId));
 return window.RDOriginalMenus.scoreMonitor({state,shell},items);
}
async function studentStatistics(){
 const d=await API('/api/attendance/overview?date='+encodeURIComponent(state.date));
 return window.RDOriginalMenus.studentStatistics({state,shell},d.items);
}
async function timetableAudit(){
 const d=await API('/api/timetable');
 return window.RDOriginalMenus.timetableAudit({state,shell},d.items);
}
async function late(){
 const {items}=await API('/api/late/queue?date='+encodeURIComponent(state.date));
 window.RDOriginalMenus.late({state,shell,ROOT},items);
}
async function lateSelf(){shell(section('ลงชื่อมาสาย',`<div class="check-box">หลังเวลา <strong>08.00 น.</strong> นักเรียนสามารถลงชื่อมาสายได้ด้วยบัญชีของตนเอง โดยระบบอนุมัติอัตโนมัติ</div>${btn('ยืนยันการมาสายวันนี้','late-self')}<p class="hint">ระบบจะบันทึกเพียงครั้งเดียวต่อวัน ไม่ต้องกรอกข้อมูลนักเรียนคนอื่น</p>`))}
async function history(studentId){
 let ids;
 if(studentId){ids=[studentId]}
 else{const x=await API('/api/dashboard');ids=x.students||[]}
 if(!ids.length)return shell('<section class="rd-portal-card"><div class="empty">ยังไม่มีนักเรียนที่เชื่อมโยงกับบัญชีนี้</div></section>');
 const id=studentId||state.historyStudent||ids[0];
 state.historyStudent=id;
 const data=await API('/api/students/'+encodeURIComponent(id)+'/records');
 window.RDOriginalMenus.records({state,shell},data,ids);
}
async function adminPage(){
 const tabs={admin:'accounts',adminStudents:'students',
  portalStudentAccounts:'portals',portalGuardianAccounts:'portals',portalGuardianLinks:'portals',
  schoolSettings:'settings'};
 const portal={portalStudentAccounts:'student',portalGuardianAccounts:'guardian',portalGuardianLinks:'links'};
 if(state.page!=='admin'){
  window.RDParity.selectTab(tabs[state.page]||'accounts');
  window.RDParity.selectPortalRole(portal[state.page]||'all');
 }
 return window.RDParity.adminPage(parityCtx());
}
async function lateGate(){
 const qr='<section class="stack rd-original-menu-page"><div><h2>📷 จุดสแกน QR มาสาย</h2>'+
  '<p class="muted">พิมพ์ QR ถาวรติดจุดตรวจนักเรียนมาสาย ไม่ต้องสร้างรหัสใหม่ทุกครั้ง</p></div>'+
  '<section class="card stack"><h3>QR ลงชื่อมาสาย โรงเรียนรัษฎา</h3>'+
  '<div class="late-qr-card"><img src="./api/late/qr.svg" alt="QR ลงชื่อมาสาย" width="300" height="300">'+
  '<p>นักเรียนเข้าสู่ระบบก่อนลงชื่อมาสายหลังเวลา 08.00 น.</p></div>'+
  '<div class="row">'+btn('🖨️ พิมพ์ QR','print-late-qr','ghost')+
  btn('คัดลอกลิงก์','copy-late-url','ghost')+'</div></section></section>';
 shell(qr);
}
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
 const staff=['admin','teacher','affairs'].includes(state.me.role);
 const today=dateNow();
 const urgent=(out.items||[]).filter(x=>x.event_key==='truancy'&&String(x.created_at).slice(0,10)===today).length;
 const priority=staff?'<section class="rd-priority-card" aria-label="เหตุการณ์สำคัญวันนี้">'+
  '<div class="rd-priority-heading"><span aria-hidden="true">🚨</span><div>'+
  '<h3>รายการสำคัญวันนี้</h3><p>เหตุการณ์หนีเรียนที่ครูบันทึกและควรติดตามข้อเท็จจริง</p></div>'+
  '<strong class="rd-priority-count">'+urgent+'</strong></div>'+
  (urgent?'<p class="rd-priority-description">พบรายการในศูนย์แจ้งเตือนของบัญชีนี้ที่ควรติดตาม</p>':
  '<p class="rd-priority-clear">ไม่มีรายการหนีเรียนใหม่ในรายการแจ้งเตือนของบัญชีนี้วันนี้</p>')+
  '<button type="button" class="button rd-priority-action" data-page="advisorReview">เปิดศูนย์ครูที่ปรึกษา</button></section>':'';
 const browserStatus='<p class="muted">สถานะอุปกรณ์ที่บัญชีนี้สมัครรับ: '+
  H(devices.items.filter(x=>x.active).length)+' เครื่อง</p>'+
  '<div class="row">'+btn('🔔 เปิดรับ Push','enable-push')+
  btn('ตรวจสถานะ Push บนอุปกรณ์นี้','push-device-status','ghost')+'</div>'+
  '<p class="muted">การสมัครรับเป็นความสมัครใจ • ข้อความบนหน้าจอล็อกไม่แสดงข้อมูลส่วนตัวนักเรียน</p>'+
  deviceTable;
 const settings='<section class="card stack"><h3>⚙️ ตั้งค่าประเภทการแจ้งเตือน</h3>'+
  '<p class="muted">เลือกประเภทที่ต้องการเปิดรับแจ้งเตือนบนอุปกรณ์ที่สมัครไว้</p>'+
  '<div class="rd-original-pref-list">'+preferenceList+'</div></section>';
 const userQueue='<section class="card stack"><h3>📋 รายการแจ้งเตือนของฉัน</h3>'+
  '<p class="muted">รายการนี้แสดงเฉพาะบัญชีที่เข้าสู่ระบบ • ผลจาก Push Service ไม่ยืนยันว่าโทรศัพท์แสดงหรือเปิดอ่าน</p>'+
  items+'</section>';
 const html='<section class="stack rd-notification-settings rd-original-menu-page">'+
  '<div class="rd-mobile-welcome"><h2>🔔 ศูนย์แจ้งเตือน</h2>'+
  '<p>เข้าถึงงานสำคัญและตั้งค่า RD CONNECT บนโทรศัพท์ของคุณ</p></div>'+
  priority+
  (staff?'<section class="card stack"><div class="row between"><h3>งานรอการตรวจสอบ</h3>'+
   '<span class="tag">'+H(urgent)+' รายการสำคัญวันนี้</span></div>'+
   '<p class="muted">รายการขาดรายคาบต้องได้รับการตรวจสอบข้อเท็จจริงก่อนสรุป</p>'+
   '<div class="row">'+btn('ตรวจสอบการขาดเรียน','nav-alerts','secondary')+
    btn('ศูนย์ครูที่ปรึกษา','nav-advisorReview','secondary')+'</div></section>':'')+
  '<section class="card stack"><h3>📱 ติดตั้ง RD CONNECT ลงมือถือ</h3>'+
  '<p class="muted">สามารถเพิ่มเว็บแอปไปยังหน้าจอหลักอุปกรณ์</p>'+
  '<p class="muted">iPhone/iPad: เปิด Safari → แชร์ → เพิ่มไปยังหน้าจอโฮม จากนั้นเปิดผ่านไอคอน RD CONNECT</p></section>'+
  '<section class="card stack"><h3>🔔 Push Notification ของฉัน</h3>'+
  browserStatus+'</section>'+
  settings+userQueue+
  (lab.enabled?'<div class="rd-original-notification-lab">'+labPanel+'</div>':'')+
  (auto?'<div class="rd-original-notification-admin">'+aggregate+autoPanel+'</div>':aggregate)+
  '</section>';
 shell(html);
}
async function render(){try{
 switch(state.page){
 case 'home':return await home();
 case 'daily':return await daily();
 case 'period':return await period();
 case 'timetable':return await timetable();
 case 'behavior':case 'merit':case 'adjustment':return await behavior();
 case 'scoreMonitor':return await scoreMonitor();
 case 'report':return await attendanceOverviewPage();
 case 'advisorReview':case 'alerts':return window.RDAdvisorCenter.render(advisorCtx());
 case 'gradeHead':return window.RDSchoolOps.gradeReport(opsCtx());
 case 'studentAffairs':case 'affairsMonitor':return window.RDSchoolOps.attendanceMonitor(opsCtx());
 case 'late':return await late();
 case 'lateGate':return lateGate();
 case 'lateSelf':return lateSelf();
 case 'history':return await history();
 case 'studentStatistics':return await studentStatistics();
 case 'timetableAudit':return await timetableAudit();
 case 'admin':case 'adminStudents':case 'portalStudentAccounts':
 case 'portalGuardianAccounts':case 'portalGuardianLinks':case 'schoolSettings':return await adminPage();
 case 'notify':return await notifications();
 default:return await home();
 }
 }catch(e){shell(section('ไม่สามารถโหลดข้อมูล','<div class="empty">'+H(e.message)+'</div>'));notify(e.message,true)}
}
const formData=f=>Object.fromEntries(new FormData(f).entries());
async function submit(f){const type=f.dataset.form;if(type?.startsWith('p:'))return window.RDParity.submit(parityCtx(),f);if(type==='advisor:filter')return window.RDAdvisorCenter.submit(advisorCtx(),f);if(type?.startsWith('ops:'))return window.RDSchoolOps.submit(opsCtx(),f);const x=formData(f);if(type==='login'){const d=await API('/api/auth/login',{method:'POST',body:{username:x.username,password:x.password,remember:Boolean(x.remember)}});state.me=d.account;state.csrf=d.csrf;await initHome();return}
 if(type==='timetable'){const lesson={...x,teacher_id:state.me.role==='admin'?x.teacher_id:state.me.id};const id=x.id;await API(id?`/api/timetable/${id}/update`:'/api/timetable',{method:'POST',body:lesson});notify('บันทึกตารางสอนแล้ว');return render()}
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
 if(k==='period-week'){state.periodView='week';return period()}
 if(['period-week-prev','period-week-next','period-week-current'].includes(k)){
  if(k==='period-week-current')state.weekStart=dateNow();
  else {
   const base=state.weekStart||dateNow(),date=new Date(base+'T00:00:00Z');
   date.setUTCDate(date.getUTCDate()+(k==='period-week-prev'?-7:7));
   state.weekStart=date.toISOString().slice(0,10);
  }
  state.periodView='week';return period();
 }
 if(k.startsWith('monitor-sort:')){const name=k.split(':')[1];if(!['merit','conduct','adjustment','remaining'].includes(name))return;state.monitorAsc=state.monitorSort===name?!state.monitorAsc:false;state.monitorSort=name;return scoreMonitor()}
 if(k.startsWith('stats-grade:')){const grade=k.split(':')[1];if(grade!=='all'&&!/^[1-6]$/.test(grade))return;state.statsGrade=grade;return studentStatistics()}
 if(k==='reload-timetable-audit')return timetableAudit();
 if(k==='reload-dashboard'){state.date=dateNow();return home()}
 if(k==='reload'){state.date=document.getElementById('date')?.value||state.date;state.roomId=document.getElementById('room')?.value||state.roomId;state.timetableId=document.getElementById('lesson')?.value||state.timetableId;return render()}
 if(k==='all-present'){document.querySelectorAll('.status').forEach(x=>{x.value='present';const group=x.closest('.pills');group?.querySelectorAll('[data-status-option]').forEach(b=>{const pressed=b.dataset.statusOption==='present';b.setAttribute('aria-pressed',String(pressed));b.classList.toggle(b.dataset.statusOption,pressed)})});updateAttendanceSummary();return}
 if(k==='print-late-qr'){window.print();return}
 if(['save-daily','save-period'].includes(k)){const entries=[...document.querySelectorAll('[data-student]')].map(e=>({student_id:e.dataset.student,status:e.value})).filter(x=>x.status);if(!entries.length)throw Error('กรุณาเลือกสถานะก่อนบันทึก');const body=k==='save-daily'?{classroom_id:state.roomId,school_date:state.date,entries}:{timetable_id:state.timetableId,school_date:state.date,entries};await API(k==='save-daily'?'/api/attendance/daily':'/api/attendance/period',{method:'POST',body});notify('บันทึกการเช็คชื่อแล้ว');return render()}
 if(k.startsWith('archive-timetable:')){const id=k.split(':')[1];if(!confirm('ยกเลิกตารางสอนนี้?'))return;await API(`/api/timetable/${id}/archive`,{method:'POST',body:{}});notify('ยกเลิกตารางสอนแล้ว');return render()}
 if(k.startsWith('edit-timetable:')){const id=k.split(':')[1];const {items}=await API('/api/timetable');const x=items.find(a=>String(a.id)===id);if(!x)return;const f=document.querySelector('[data-form=timetable]');for(const [name,value] of Object.entries(x)){const el=f.elements.namedItem(name);if(el)el.value=value}f.elements.namedItem('id').value=id;f.scrollIntoView({behavior:'smooth'});return}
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
function updateAttendanceSummary(){
 const list=[...document.querySelectorAll('.rd-original-attendance-menu .status')].map(x=>({status:x.value}));
 const summary=document.getElementById('counts');
 if(summary&&window.RDOriginalMenus)summary.textContent=window.RDOriginalMenus.attendanceSummary(list,state.page==='period');
 const notice=document.getElementById('attendanceDraftNotice');
 if(notice)notice.textContent='มีการเลือกสถานะในหน้านี้ กรุณากด “ยืนยันและบันทึกทั้งห้อง” เพื่อจัดเก็บ';
}
app.addEventListener('click',async e=>{
 const slot=e.target.closest('[data-period-slot]');
 if(slot&&!slot.disabled){
  const [id,date]=slot.dataset.periodSlot.split(':');
  if(!/^[1-9]\d*$/.test(id)||!/^\d{4}-\d{2}-\d{2}$/.test(date))return;
  state.timetableId=id;state.date=date;state.periodView='roster';
  return render();
 }
 const pick=e.target.closest('[data-attendance-pick]');
 if(pick){
  const [id,status]=pick.dataset.attendancePick.split(':');
  const group=pick.closest('.pills'),select=group?.querySelector('select.status');
  if(select&&String(select.dataset.student)===id){
   select.value=status;
   group.querySelectorAll('[data-status-option]').forEach(b=>{
    const selected=b.dataset.statusOption===status;
    b.setAttribute('aria-pressed',String(selected));
    b.classList.toggle(b.dataset.statusOption,selected);
   });
   updateAttendanceSummary();
  }
  return;
 }
 const nav=e.target.closest('[data-page]');if(nav){state.page=nav.dataset.page;return render()}const b=e.target.closest('[data-action]');if(!b)return;try{await action(b.dataset.action)}catch(ex){notify(ex.message,true)}});
app.addEventListener('change',async e=>{
 if(e.target.matches('[data-period-week-jump]')){state.weekStart=e.target.value;state.periodView='week';return period()}
 if(e.target.matches('[data-stats-grade]')){state.statsGrade=e.target.value;return studentStatistics()}
 if(e.target.matches('[data-stats-search]')){state.statsSearch=e.target.value;return studentStatistics()}
 if(e.target.matches('[data-audit-filter]')){state.auditFilter=e.target.value;return timetableAudit()}
 if(e.target.matches('[data-audit-search]')){state.auditSearch=e.target.value;return timetableAudit()}
 if(e.target.dataset.pChange){try{await window.RDParity.change(parityCtx(),e.target)}catch(ex){notify(ex.message,true)}return}if(e.target.name==='category'){const v={minor:2,moderate:1,serious:0,very_serious:0}[e.target.value];const t=e.target.closest('form')?.elements.namedItem('warnings_free');if(t)t.value=v}const key=e.target.dataset.pref;if(key){try{await API('/api/notification-preferences',{method:'POST',body:{event_key:key,enabled:e.target.checked}});notify('บันทึกการตั้งค่าแล้ว')}catch(x){notify(x.message,true)}}});
app.addEventListener('input',e=>{
 if(e.target.matches('[data-student-search]')){
  const query=e.target.value.toLocaleLowerCase('th-TH').trim();
  const select=e.target.closest('form')?.querySelector('[data-student-select]');
  if(select){let count=0;for(const option of [...select.options].slice(1)){const hit=!query||option.dataset.search?.includes(query);option.hidden=!hit;if(hit)count++}if(query&&count===1){const found=[...select.options].find(x=>x.hidden===false&&x.value);if(found)select.value=found.value}}
  return;
 }
 if(e.target.dataset.pInput)return window.RDParity.input(parityCtx(),e.target);if(!e.target.matches('[data-nav-search]'))return;const term=e.target.value.toLocaleLowerCase('th-TH').trim();app.querySelectorAll('.nav-group').forEach(group=>{let count=0;group.querySelectorAll('button[data-page]').forEach(button=>{const match=button.textContent.toLocaleLowerCase('th-TH').includes(term);button.hidden=!match;if(match)count++});group.hidden=count===0})});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!app.querySelector('.mobile-sheet')?.hidden){const sheet=app.querySelector('.mobile-sheet'),shade=app.querySelector('.mobile-shade');if(sheet)sheet.hidden=true;if(shade)shade.hidden=true;app.querySelector('.mobile-more')?.focus()}});
app.addEventListener('submit',async e=>{const f=e.target.closest('[data-form]');if(!f)return;e.preventDefault();const b=f.querySelector('[type=submit],button.btn');if(b)b.disabled=true;try{await submit(f)}catch(ex){notify(ex.message,true)}finally{if(b)b.disabled=false}});
(async()=>{try{await initHome()}catch{loginView()}})();

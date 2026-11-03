'use strict';
const app=document.getElementById('app');
const state={me:null,csrf:null,rooms:[],page:'home',date:null,roomId:null,timetableId:null,rules:[],lastRecords:null};
const ui={sidebarCollapsed:false,loginRole:'staff'};
try{if(localStorage.getItem('rd-rebuild-theme')==='dark')document.documentElement.dataset.theme='dark'}catch{}
const parityCtx=()=>({state,API,render,shell,notify,parseCSV});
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
  const selected=ui.loginRole;
  const types=[['staff','บุคลากร'],['student','นักเรียน'],['guardian','ผู้ปกครอง']];
  const caption={staff:'ผู้บริหาร ครู และฝ่ายกิจการนักเรียน',student:'สำหรับบัญชีนักเรียนที่โรงเรียนจัดให้',guardian:'สำหรับบัญชีผู้ปกครองที่โรงเรียนจัดให้'};
  app.innerHTML=`<div class="login-wrap"><div class="login-card">
    <div class="login-brand"><img src="./brand.png" alt="ตรา RD CONNECT"><div class="school-name">ระบบสารสนเทศเพื่อการติดตาม ดูแล และส่งเสริมนักเรียน</div><h1>RD CONNECT</h1><p>เชื่อมทุกความห่วงใย ดูแลทุกก้าวของนักเรียน</p><p>โรงเรียนรัษฎา</p><span class="lab-badge">เวอร์ชันทดสอบ MariaDB • ยังไม่เปิดใช้งานจริง</span></div>
    <div class="login-panel"><h2>เข้าสู่ระบบ</h2><p class="login-desc">เลือกประเภทบัญชีของคุณ</p>
      <div class="login-roles" role="group" aria-label="ประเภทบัญชี">${types.map(([key,text])=>`<button type="button" class="login-role ${selected===key?'active':''}" data-action="login-role:${key}" aria-pressed="${selected===key}">${text}</button>`).join('')}</div>
      <form data-form="login" class="form-grid">${field('ชื่อผู้ใช้',input('username','กรอกชื่อผู้ใช้'))}${field('รหัสผ่าน',input('password','กรอกรหัสผ่าน','password'))}<label class="check-row full"><input type="checkbox" name="remember" checked> จดจำการเข้าสู่ระบบ 30 วันบนอุปกรณ์นี้</label><button type="submit" class="btn full">เข้าสู่ระบบ RD CONNECT</button></form>
      <p id="login-role-caption" class="login-note">${caption[selected]}</p><p class="hint login-help">หากลืมรหัสผ่าน กรุณาติดต่อผู้ดูแลระบบโรงเรียน</p>
    </div><div class="login-footer">RD CONNECT • โรงเรียนรัษฎา · ระบบทดสอบแยกจากระบบเดิม</div>
  </div></div>`;
}
function navItems(){
 const r=state.me.role, staff=['admin','teacher','affairs'].includes(r);
 const nav=[['home','หน้าหลัก','🏠','ภาพรวม']];
 if(staff)nav.push(
  ['daily','เช็กชื่อรายวัน','📅','การเช็กชื่อและติดตาม'],
  ['period','เช็กชื่อรายคาบ','✅','การเช็กชื่อและติดตาม'],
  ['timetable','ตารางสอนของฉัน','📚','การเช็กชื่อและติดตาม'],
  ['advisorReview','ศูนย์ครูที่ปรึกษา','🧑‍🏫','การเช็กชื่อและติดตาม'],
  ['late','มาสาย','⏰','การเช็กชื่อและติดตาม'],
  ['lateGate','QR มาสาย','📷','การเช็กชื่อและติดตาม'],
  ['report','รายงานการเช็กชื่อ','📊','การเช็กชื่อและติดตาม'],
  ['behavior','คะแนนพฤติกรรม','⚖️','ดูแลและส่งเสริม'],
  ['scoreMonitor','ติดตามคะแนนพฤติกรรม','📊','ดูแลและส่งเสริม'],
  ['merit','คะแนนความดี','⭐','ดูแลและส่งเสริม']
 );
 if(['admin','affairs'].includes(r))nav.push(['adjustment','บันทึกการปรับพฤติกรรม','🌱','ดูแลและส่งเสริม']);
 if(r==='admin')nav.push(
  ['admin:students','จัดการนักเรียน','🎓','งานบริหารระบบ'],
  ['admin:accounts','ครูและบุคลากร','👩‍🏫','งานบริหารระบบ'],
  ['admin:advisors','จัดการครูที่ปรึกษา','🧑‍🏫','งานบริหารระบบ'],
  ['admin:portal-students','บัญชีนักเรียน','🎓','งานบริหารระบบ'],
  ['admin:portal-guardians','บัญชีผู้ปกครอง','👥','งานบริหารระบบ'],
  ['admin:portal-links','ความสัมพันธ์ผู้ปกครอง','🔗','งานบริหารระบบ'],
  ['admin:import','นำเข้าข้อมูล','📥','งานบริหารระบบ'],
  ['admin:rules','เกณฑ์พฤติกรรม','⚖️','งานบริหารระบบ'],
  ['admin:settings','ตั้งค่าระบบโรงเรียน','🏫','งานบริหารระบบ']
 );
 if(r==='student')nav.push(['lateSelf','สแกนลงชื่อมาสาย','📷','การเช็กชื่อและติดตาม']);
 if(['student','guardian'].includes(r))nav.push(['history','ประวัติของฉัน','📘','ดูแลและส่งเสริม']);
 nav.push(['notify','แจ้งเตือน','🔔','การตั้งค่าและระบบ']);
 return nav;
}
const descriptions={home:'ภาพรวมการดูแลช่วยเหลือนักเรียน',daily:'บันทึกสถานะการมาเรียนประจำวัน',period:'ตรวจสอบการเข้าเรียนตามคาบ',timetable:'จัดการตารางสอนและชั่วโมงเรียน',behavior:'บันทึกและติดตามคะแนนพฤติกรรม',merit:'บันทึกและติดตามคะแนนความดี',report:'ติดตามความครบถ้วนของการเช็คชื่อรายวัน',advisorReview:'ตรวจสอบรายคาบที่บันทึกขาดโดยไม่ได้ขาดรายวัน',late:'ตรวจสอบรายชื่อและ QR นักเรียนมาสาย',lateSelf:'ลงชื่อมาสายด้วยบัญชีของนักเรียน',history:'ประวัติการเข้าเรียนและการดูแลนักเรียน',admin:'จัดการบัญชี ครูที่ปรึกษา และข้อมูลโรงเรียน',notify:'รายการและการตั้งค่าการแจ้งเตือน'};
const navButton=(x,where)=>`<button type="button" data-page="${x[0]}" aria-label="${x[1]}" title="${x[1]}" ${state.page===x[0]?'aria-current="page"':''} class="${where==='sidebar'?'side-link':'mobile-link'} ${state.page===x[0]?'active':''}"><span class="${where==='sidebar'?'nav-icon':'mobile-icon'}" aria-hidden="true">${x[2]}</span><span class="${where==='sidebar'?'nav-text':'mobile-label'}">${x[1]}</span></button>`;
function shell(body){
 const u=state.me, nav=navItems();
 const current=nav.find(x=>x[0]===state.page)||nav[0];
 const groups=['ภาพรวม','การเช็กชื่อและติดตาม','ดูแลและส่งเสริม','งานบริหารระบบ','การตั้งค่าและระบบ'].map(name=>[name,nav.filter(x=>x[3]===name)]).filter(x=>x[1].length);
 const favorites=u.role==='teacher'?['home','notify','period','advisorReview']:u.role==='admin'?['home','notify','daily','admin:students']:u.role==='affairs'?['home','notify','daily','advisorReview']:u.role==='student'?['home','notify','lateSelf','history']:['home','notify','history'];
 const pinned=favorites.map(k=>nav.find(x=>x[0]===k)).filter(Boolean).slice(0,4);
 const moreActive=!pinned.some(x=>x[0]===state.page);
 const themeDark=document.documentElement.dataset.theme==='dark';
 app.innerHTML=`<div class="shell ${ui.sidebarCollapsed?'sidebar-collapsed':''}">
  <aside class="sidebar"><div class="side-brand"><img src="./brand.png" alt="RD CONNECT"><div><strong>RD CONNECT</strong><small>โรงเรียนรัษฎา</small></div></div>
  <p class="side-info">ระบบสารสนเทศเพื่อการติดตาม ดูแล และส่งเสริมนักเรียน</p>
  <div class="sidebar-search"><span aria-hidden="true">⌕</span><input type="search" data-nav-search aria-label="ค้นหาเมนู" placeholder="ค้นหาเมนู..."></div>
  <nav class="nav" aria-label="เมนูระบบ">${groups.map(([name,items])=>`<div class="nav-group"><div class="nav-group-label">${name}</div>${items.map(x=>navButton(x,'sidebar')).join('')}</div>`).join('')}</nav>
  <div class="side-user"><div class="avatar" aria-hidden="true">${E(String(u.display_name||'R').slice(0,1))}</div><div><strong>${E(u.display_name)}</strong><small>${H(roles[u.role]||u.role)}</small></div></div>
  <button type="button" class="sidebar-collapse" data-action="sidebar-collapse" title="ย่อ/ขยายเมนู" aria-label="ย่อหรือขยายเมนู">☰</button></aside>
  <div class="main"><header class="topbar"><div class="topbar-left"><img class="topbar-logo" src="./brand.png" alt="RD CONNECT"><div><h1>RD CONNECT</h1><p>โรงเรียนรัษฎา • ระบบดูแลช่วยเหลือนักเรียน</p></div></div>
  <div class="topbar-actions"><span class="lab-badge">LAB • MariaDB</span><button type="button" class="icon-btn" data-action="theme-toggle" title="สลับโหมดสี" aria-label="สลับโหมดสี">${themeDark?'☀':'☾'}</button>
  <div class="user-chip"><div class="avatar">${E(String(u.display_name||'R').slice(0,1))}</div><div><strong>${E(u.display_name)}</strong><small>${H(roles[u.role]||u.role)}</small></div></div>
  <button type="button" class="btn small ghost" data-action="password">เปลี่ยนรหัสผ่าน</button><button type="button" class="btn small danger" data-action="logout">ออกจากระบบ</button><button type="button" class="icon-btn mobile-header-menu" data-action="mobile-more" aria-label="เปิดเมนูเพิ่มเติม">☰</button></div></header>
  <main class="content"><div class="page-heading"><div><div class="breadcrumb">โรงเรียนรัษฎา / <strong>${H(current[1])}</strong></div><h2>${H(current[1])}</h2><p>${H(descriptions[state.page]||'RD CONNECT')}</p></div><div class="page-mark" aria-hidden="true">${current[2]}</div></div>${body}</main></div>
  <nav class="mobile-bar" aria-label="เมนูหลักมือถือ" style="grid-template-columns:repeat(${pinned.length+1},minmax(0,1fr))">${pinned.map(x=>navButton(x,'mobile')).join('')}<button type="button" class="mobile-more ${moreActive?'active':''}" data-action="mobile-more" aria-label="เมนูเพิ่มเติม"><span class="mobile-icon">☷</span><span class="mobile-label">เพิ่มเติม</span></button></nav>
  <div class="mobile-shade" hidden data-action="mobile-close"></div><section class="mobile-sheet" hidden role="dialog" aria-modal="true" aria-label="เมนูทั้งหมด"><div class="sheet-header"><strong>เมนู RD CONNECT</strong><button type="button" class="icon-btn" data-action="mobile-close" aria-label="ปิดเมนู">✕</button></div>
   <div class="sheet-menu">${nav.map(x=>`<button type="button" data-page="${x[0]}" class="${state.page===x[0]?'active':''}"><span class="mobile-icon" aria-hidden="true">${x[2]}</span><span>${x[1]}</span></button>`).join('')}</div>
   <div class="sheet-user"><div class="avatar" aria-hidden="true">${E(String(u.display_name||'R').slice(0,1))}</div><div><strong>${E(u.display_name)}</strong><small>${H(roles[u.role]||u.role)}</small></div></div>
   <div class="sheet-actions"><button type="button" data-action="password">เปลี่ยนรหัสผ่าน</button><button type="button" data-action="logout">ออกจากระบบ</button></div>
   <span class="hint">ระบบทดสอบ MariaDB • ยังไม่อนุมัติให้ใช้งานจริง</span></section>
 </div>`;
}
function metric(label,value){const colors={'นักเรียนทั้งหมด':['♙','tone-blue'],'มาเรียนวันนี้':['✓',''],'ขาดเรียน':['!','tone-pink'],'มาสาย':['◷','tone-orange'],'ลาป่วย/ลากิจ':['▤','tone-violet'],'นักเรียนในความดูแล':['♙','tone-blue'],'สถานะระบบ':['◈','']};const [icon,tone]=colors[label]||['◈',''];return `<div class="metric ${tone}"><span class="metric-icon" aria-hidden="true">${icon}</span><span>${label}</span><strong>${E(value)}</strong></div>`}
function quickCard(label,action,icon,tone='',sub=''){return `<button type="button" class="quick-card ${tone}" data-action="${action}"><span class="quick-symbol" aria-hidden="true">${icon}</span><span>${label}</span>${sub?`<small>${sub}</small>`:''}</button>`}
async function home(){
 const d=await API('/api/dashboard');const x=state.me.role;
 let content=`<div class="hero"><span class="hero-eyebrow">RD CONNECT • โรงเรียนรัษฎา</span><h2>ยินดีต้อนรับ ${E(state.me.display_name)}</h2><p>เชื่อมทุกความห่วงใย ดูแลทุกก้าวของนักเรียน</p></div>`;
 if(x==='student'||x==='guardian'){
  content+=`<div class="cards">${metric('นักเรียนในความดูแล',d.students?.length||0)}${metric('สถานะระบบ','ทดสอบ')}</div>`;
  content+=section('ข้อมูลและประวัติการดูแล',`<p>เลือกเมนู “ประวัติของฉัน” เพื่อดูข้อมูลการมาเรียนและการดูแลนักเรียน</p><div class="quick-actions">${quickCard('ดูประวัติ','nav-history','▤','tone-blue')}</div>`);
 }else{
  const t=d.attendance||{};
  content+=`<div class="cards">${metric('นักเรียนทั้งหมด',d.students||0)}${metric('มาเรียนวันนี้',t.present||0)}${metric('ขาดเรียน',t.absent||0)}${metric('มาสาย',t.late||0)}${metric('ลาป่วย/ลากิจ',t.leave||0)}</div>`;
  content+=section('เมนูใช้งานด่วน',`<div class="quick-actions">${quickCard('เช็คชื่อรายวัน','nav-daily','✓','','บันทึกการมาเรียน')}${quickCard('เช็คชื่อรายคาบ','nav-period','▦','tone-blue','ตามตารางเรียน')}${quickCard('ตารางสอน','nav-timetable','▤','tone-orange','จัดการคาบเรียน')}${quickCard('คะแนนนักเรียน','nav-behavior','★','tone-violet','พฤติกรรมและความดี')}</div>`);
 }
 shell(content);
}
function selection(date=true){return `<div class="toolbar">${field('ห้องเรียน',`<select id="room">${roomOptions(state.roomId)}</select>`)}${date?field('วันที่',`<input id="date" type="date" value="${H(state.date)}">`):''}<button class="btn ghost" data-action="reload">แสดงข้อมูล</button></div>`}
function statusSelect(studentId,value,allowed){return `<select class="status" data-student="${H(studentId)}">${['',...allowed].map(x=>`<option value="${x}" ${x===(value||'')?'selected':''}>${x?statusText[x]:'ยังไม่บันทึก'}</option>`).join('')}</select>`}
async function daily(){if(!state.roomId)return shell(section('เช็คชื่อ',`<div class="empty">ยังไม่มีห้องเรียนที่ได้รับมอบหมาย</div>`));const q=new URLSearchParams({classroom_id:state.roomId,date:state.date});const {items}=await API('/api/attendance/daily?'+q);shell(section('เช็คชื่อรายวัน',selection()+table(['ลำดับ','เลขประจำตัว','ชื่อ-สกุล','สถานะ'],items.map(x=>`<tr><td>${H(x.roll_no)}</td><td>${H(x.student_no)}</td><td>${H(x.full_name)}</td><td>${statusSelect(x.student_id,x.status,['present','absent','leave','late'])}</td></tr>`))+`<div class="buttons" style="margin-top:16px">${btn('บันทึกการเช็คชื่อ','save-daily')} ${btn('ตั้งทั้งหมดเป็น มา','all-present','ghost')}</div>`))}
async function period(){const {items}=await API('/api/timetable');const filtered=items.filter(x=>[state.me.id].map(String).includes(String(x.teacher_id))||state.me.role==='admin');if(!state.timetableId&&filtered[0])state.timetableId=filtered[0].id;const selection=`<div class="toolbar">${field('คาบเรียน',`<select id="lesson">${filtered.map(x=>`<option value="${H(x.id)}" ${String(state.timetableId)===String(x.id)?'selected':''}>${H(x.classroom_label)} • ${H(x.subject)} • วัน ${H(x.day_of_week)} คาบ ${H(x.period_start)}-${H(x.period_end)}</option>`).join('')}</select>`)}${field('วันที่',`<input id="date" type="date" value="${H(state.date)}">`)}${btn('แสดงข้อมูล','reload','ghost')}</div>`;
 if(!state.timetableId)return shell(section('เช็คชื่อรายคาบ','<div class="empty">ยังไม่มีตารางสอน กรุณาเพิ่มตารางสอนก่อน</div>'));
 const {items:students}=await API('/api/attendance/period?'+new URLSearchParams({timetable_id:state.timetableId,date:state.date}));shell(section('เช็คชื่อรายคาบ',selection+table(['ลำดับ','ชื่อ-สกุล','รายวัน','รายคาบ'],students.map(x=>`<tr><td>${H(x.roll_no)}</td><td>${H(x.full_name)}</td><td>${H(statusText[x.daily_status]||'ยังไม่บันทึก')}</td><td>${statusSelect(x.student_id,x.status,['present','absent','leave'])}</td></tr>`))+`<div style="margin-top:16px">${btn('บันทึกเช็คชื่อรายคาบ','save-period')}</div><p class="hint">เมื่อบันทึก “ขาด” รายคาบและรายวันไม่ใช่ “ขาด” ระบบจะสร้างรายการหนีเรียน -10 คะแนนตามเงื่อนไข</p>`))}
async function timetable(){const {items}=await API('/api/timetable');const days=['','จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์','อาทิตย์'];shell(section('ตารางสอนของฉัน',table(['วัน','ห้อง','คาบ','วิชา','ครู','จัดการ'],items.map(x=>`<tr><td>${days[Number(x.day_of_week)]||'-'}</td><td>${H(x.classroom_label)}</td><td>${H(x.period_start)}-${H(x.period_end)}</td><td>${H(x.subject)}</td><td>${H(x.teacher_name)}</td><td>${btn('แก้ไข','edit-timetable:'+x.id,'small ghost')} ${btn('ยกเลิก','archive-timetable:'+x.id,'small danger')}</td></tr>`)))+section('เพิ่ม/แก้ไขตารางสอน',`<form data-form="timetable" class="form-grid narrow"><input type="hidden" name="id" value="">${field('ห้องเรียน',`<select name="classroom_id">${roomOptions(state.roomId)}</select>`)}${field('วัน',`<select name="day_of_week">${days.slice(1).map((d,i)=>`<option value="${i+1}">${d}</option>`).join('')}</select>`)}${field('คาบเริ่ม',`<input name="period_start" type="number" min="1" max="10" value="1">`)}${field('คาบสิ้นสุด',`<input name="period_end" type="number" min="1" max="10" value="1">`)}${field('รหัสวิชา',input('subject_code','ว10101'))}${field('ชื่อวิชา',input('subject','วิทยาศาสตร์'))}${state.me.role==='admin'?field('รหัสครู (ID)',input('teacher_id','1','number')):''}<button class="btn full">บันทึกตารางสอน</button></form><p class="hint">ตรวจคาบชนและป้องกันการแก้ไขคาบที่มีประวัติเช็คชื่อแล้ว</p>`))}
async function behavior(){const meritOnly=state.page==='merit';const rules=await API('/api/behavior/rules');state.rules=rules.items;const room=state.roomId;let list='<div class="empty">เลือกห้องเรียน</div>';if(room){const {items}=await API('/api/behavior/monitor?classroom_id='+encodeURIComponent(room));list=table(['เลขที่','ชื่อ-สกุล','ความดี','ความผิด','ปรับพฤติกรรม','คงเหลือ','ดูประวัติ'],items.map(x=>`<tr><td>${H(x.roll_no)}</td><td>${H(x.full_name)}</td><td>${H(x.merit)}</td><td>${H(x.conduct)}</td><td>${H(x.adjustment)}</td><td>${Math.max(0,Number(x.conduct)-Number(x.adjustment))}</td><td>${btn('เปิด','history:'+x.id,'small ghost')}</td></tr>`))}
 shell(section('ติดตามคะแนนนักเรียน',selection(false)+list)+section(meritOnly?'บันทึกคะแนนความดี':'บันทึกคะแนนพฤติกรรม',`<form data-form="behavior" class="form-grid narrow">${field('รหัสนักเรียนในฐานข้อมูล (ID)',input('student_id','ID ของนักเรียน','number'))}${field('ประเภท',`<select name="kind">${meritOnly?'<option value="merit">คะแนนความดี</option>':`<option value="incident">คะแนนพฤติกรรม</option>${['admin','affairs'].includes(state.me.role)?'<option value="adjustment">คะแนนปรับพฤติกรรม</option>':''}`}</select>`)}${field('เกณฑ์ความผิด',`<select name="rule_id">${rules.items.map(x=>`<option value="${H(x.id)}">${H(x.title)} • ${H(x.category)} • -${H(x.points)}</option>`).join('')}</select>`)}${field('คะแนน (ความดี/ปรับพฤติกรรม)',input('points','5','number','5'))}${field('วันที่',`<input type="date" name="school_date" value="${H(state.date)}">`)}${field('เหตุผล',input('reason','รายละเอียด'))}<button class="btn full">บันทึกรายการ</button></form>`))}
async function late(){const {items}=await API('/api/late/queue?date='+encodeURIComponent(state.date));shell(section('รายการมาสาย',`<div class="toolbar">${field('วันที่',`<input id="date" type="date" value="${H(state.date)}">`)}${btn('แสดงข้อมูล','reload','ghost')}</div>`+table(['ชื่อ','ห้อง','เวลาบันทึก'],items.map(x=>`<tr><td>${H(x.full_name)}</td><td>${H(x.classroom_label)}</td><td>${H(x.arrived_at)}</td></tr>`)))+section('QR สำหรับลงชื่อมาสาย',`<div class="check-box"><img src="./api/late/qr.svg" alt="QR ลงชื่อมาสาย" style="width:230px;max-width:100%;display:block;margin-bottom:12px">ลิงก์ถาวรสำหรับนักเรียน: <strong id="late-url">${E(location.origin+ROOT()+'?late=1')}</strong></div><div class="buttons">${btn('คัดลอกลิงก์','copy-late-url','ghost')}</div><p class="hint">นักเรียนต้องเข้าสู่ระบบก่อนลงชื่อมาสาย หลังเวลา 08.00 น. ตามเวลาไทย</p>`))}
async function lateGate(){
 shell(section('QR สำหรับลงชื่อมาสาย',`<p class="hint">พิมพ์ QR นี้ติดตั้งบริเวณจุดลงชื่อมาสาย นักเรียนเข้าสู่ระบบก่อนลงชื่อหลัง 08.00 น.</p><div class="check-box"><img src="./api/late/qr.svg" alt="QR ลงชื่อมาสาย" style="width:230px;max-width:100%;display:block;margin-bottom:12px"><span>ลิงก์ถาวร: <strong>${E(location.origin+ROOT()+'?late=1')}</strong></span></div><div class="buttons">${btn('คัดลอกลิงก์','copy-late-url','ghost')}</div>`));
}
async function scoreMonitor(){
 if(!state.roomId)return shell(section('ติดตามคะแนนพฤติกรรม','<div class="empty">ยังไม่มีห้องเรียนที่เลือก</div>'));
 const {items}=await API('/api/behavior/monitor?classroom_id='+encodeURIComponent(state.roomId));
 const rows=items.map(x=>`<tr><td>${H(x.roll_no)}</td><td>${H(x.full_name)}</td><td>${H(x.merit)}</td><td>${H(x.conduct)}</td><td>${H(x.adjustment)}</td><td>${Math.max(0,Number(x.conduct)-Number(x.adjustment))}</td><td>${btn('ประวัติ','history:'+x.id,'small ghost')}</td></tr>`);
 shell(section('ติดตามคะแนนพฤติกรรม',selection(false)+table(['เลขที่','ชื่อ-สกุล','ความดี','ความผิด','ปรับพฤติกรรม','คงเหลือ','ดูประวัติ'],rows)));
}
async function adjustment(){
 if(!['admin','affairs'].includes(state.me.role))throw Error('forbidden');
 shell(section('บันทึกการปรับพฤติกรรม',`<p class="hint">คะแนนปรับพฤติกรรมแยกจากคะแนนความดีและใช้ชดเชยคะแนนความผิดคงเหลือตามสิทธิ์ที่กำหนด</p>
 <form data-form="behavior" class="form-grid narrow"><input type="hidden" name="kind" value="adjustment">
 ${field('รหัสนักเรียนในฐานข้อมูล (ID)',input('student_id','ID ของนักเรียน','number'))}
 ${field('คะแนนที่ปรับพฤติกรรม',input('points','จำนวนคะแนน','number'))}
 ${field('เหตุผล',input('reason','รายละเอียด'))}
 <button type="submit" class="btn full">บันทึกคะแนนปรับพฤติกรรม</button></form>`));
}
async function lateSelf(){shell(section('ลงชื่อมาสาย',`<div class="check-box">หลังเวลา <strong>08.00 น.</strong> นักเรียนสามารถลงชื่อมาสายได้ด้วยบัญชีของตนเอง โดยระบบอนุมัติอัตโนมัติ</div>${btn('ยืนยันการมาสายวันนี้','late-self')}<p class="hint">ระบบจะบันทึกเพียงครั้งเดียวต่อวัน ไม่ต้องกรอกข้อมูลนักเรียนคนอื่น</p>`))}
async function history(studentId){let students;if(studentId){students=[studentId]}else{const x=await API('/api/dashboard');students=x.students||[];}
 if(!students.length)return shell(section('ประวัติของฉัน','<div class="empty">ยังไม่มีนักเรียนที่เชื่อมโยงกับบัญชีนี้</div>'));
 const id=studentId||students[0];state.historyStudent=id;const data=await API(`/api/students/${encodeURIComponent(id)}/records`);const s=data.score.totals;let select='';if(students.length>1)select=`<div class="toolbar">${field('เลือกนักเรียน',`<select id="history-student">${students.map(x=>`<option value="${H(x)}" ${String(x)===String(id)?'selected':''}>นักเรียน ID ${H(x)}</option>`).join('')}</select>`)}${btn('แสดงข้อมูล','history-reload','ghost')}</div>`;
 shell(section('ข้อมูลนักเรียน',select+`<h3>${H(data.student.full_name)} (${H(data.student.student_no)})</h3><div class="cards">${metric('คะแนนความดี',s.merit)}${metric('คะแนนความผิด',s.conduct)}${metric('คะแนนปรับพฤติกรรม',s.adjustment)}${metric('คะแนนผิดคงเหลือ',s.remaining)}</div>`)+section('ประวัติการมาเรียนรายวัน',table(['วันที่','สถานะ'],data.daily.map(x=>`<tr><td>${dateText(x.school_date)}</td><td>${H(statusText[x.status]||x.status)}</td></tr>`)))+section('ประวัติรายคาบ',table(['วันที่','วิชา','คาบ','สถานะ'],data.period.map(x=>`<tr><td>${dateText(x.school_date)}</td><td>${H(x.subject)}</td><td>${H(x.period_start)}</td><td>${H(statusText[x.status]||x.status)}</td></tr>`)))+section('ประวัติคะแนน',table(['วันที่','ประเภท','คะแนน','เหตุผล'],data.score.ledger.map(x=>`<tr><td>${dateText(x.created_at)}</td><td>${H(x.score_type)}</td><td>${H(x.points)}</td><td>${H(x.reason)}${x.is_void?' (ยกเลิก)':''}</td></tr>`)))+section('ประวัติพฤติกรรม',table(['วันที่','เหตุผล','ครั้งที่','คะแนนที่หัก','จัดการ'],data.score.incidents.map(x=>`<tr><td>${dateText(x.school_date)}</td><td>${H(x.reason)}${x.is_void?' (ยกเลิก)':''}</td><td>${H(x.warning_number)}</td><td>${H(x.points_applied)}</td><td>${!x.is_void&&['admin','teacher','affairs'].includes(state.me.role)&&(state.me.role==='admin'||state.me.role==='affairs'||String(x.recorded_by)===String(state.me.id))?btn('ยกเลิก','void-incident:'+x.id,'small danger'):''}</td></tr>`))))}
async function adminPage(){return window.RDParity.adminPage(parityCtx())}
async function attendanceOverviewPage(){return window.RDParity.report(parityCtx())}
async function notifications(){const [{items},pref]=await Promise.all([API('/api/notifications'),API('/api/notification-preferences')]);const current=Object.fromEntries(pref.items.map(x=>[x.event_key,Number(x.enabled)===1]));const names={attendance_daily:'เช็คชื่อรายวัน',truancy:'หนีเรียนรายคาบ',late:'ลงชื่อมาสาย',behavior:'พฤติกรรม',score:'คะแนนความดีและปรับพฤติกรรม'};shell(section('รายการแจ้งเตือน',`<div class="buttons">${btn('เปิดการแจ้งเตือนบนอุปกรณ์','enable-push','ghost')}</div><p class="hint">การแจ้งเตือน Push ต้องตั้งค่า VAPID และ Cron ส่งคิวบนเซิร์ฟเวอร์ก่อนใช้งานจริง</p>`+table(['วันที่','หัวข้อ','รายละเอียด','สถานะ'],items.map(x=>`<tr><td>${dateText(x.created_at)}</td><td>${H(x.title)}</td><td>${H(x.body)}</td><td>${H(x.state)}</td></tr>`)))+section('ตั้งค่าการแจ้งเตือน',Object.entries(names).map(([key,label])=>`<label class="check-row"><input type="checkbox" data-pref="${key}" ${current[key]===false?'':'checked'}> ${label}</label>`).join('')+`<p class="hint">การตั้งค่านี้ควบคุมรายการที่เลือกส่ง Push จากคิว ไม่ลบประวัติการบันทึก</p>`))}
async function render(){try{if(state.page.startsWith('admin:')){if(state.me.role!=='admin')throw Error('forbidden');return await adminPage()}switch(state.page){case 'home':return await home();case 'daily':return await daily();case 'period':return await period();case 'timetable':return await timetable();case 'behavior':return await behavior();case 'merit':return await behavior();case 'report':return await attendanceOverviewPage();case 'advisorReview':return window.RDAdvisorCenter.render(advisorCtx());case 'late':return await late();case 'lateGate':return await lateGate();case 'scoreMonitor':return await scoreMonitor();case 'adjustment':return await adjustment();case 'lateSelf':return lateSelf();case 'history':return await history();case 'admin':return await adminPage();case 'notify':return await notifications();default:return await home()}}catch(e){shell(section('ไม่สามารถโหลดข้อมูล',`<div class="empty">${H(e.message)}</div>`));notify(e.message,true)}}
const formData=f=>Object.fromEntries(new FormData(f).entries());
async function submit(f){const type=f.dataset.form;if(type?.startsWith('p:'))return window.RDParity.submit(parityCtx(),f);if(type==='advisor:filter')return window.RDAdvisorCenter.submit(advisorCtx(),f);const x=formData(f);if(type==='login'){const d=await API('/api/auth/login',{method:'POST',body:{username:x.username,password:x.password,remember:Boolean(x.remember)}});state.me=d.account;state.csrf=d.csrf;await initHome();return}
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
 if(k.startsWith('p:'))return window.RDParity.action(parityCtx(),k);if(k.startsWith('advisor:'))return window.RDAdvisorCenter.action(advisorCtx(),k);
 if(k.startsWith('login-role:')){const role=k.split(':')[1];if(!['staff','student','guardian'].includes(role))return;ui.loginRole=role;document.querySelectorAll('.login-role').forEach(b=>{const active=b.dataset.action==='login-role:'+role;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active))});const captions={staff:'ผู้บริหาร ครู และฝ่ายกิจการนักเรียน',student:'สำหรับบัญชีนักเรียนที่โรงเรียนจัดให้',guardian:'สำหรับบัญชีผู้ปกครองที่โรงเรียนจัดให้'};const cap=document.getElementById('login-role-caption');if(cap)cap.textContent=captions[role];return}
 if(k==='sidebar-collapse'){ui.sidebarCollapsed=!ui.sidebarCollapsed;const s=app.querySelector('.shell');s?.classList.toggle('sidebar-collapsed',ui.sidebarCollapsed);return}
 if(k==='mobile-more'||k==='mobile-close'){const sheet=app.querySelector('.mobile-sheet'),shade=app.querySelector('.mobile-shade');if(!sheet||!shade)return;const open=k==='mobile-more'&&sheet.hidden;sheet.hidden=!open;shade.hidden=!open;if(open)sheet.querySelector('[data-action="mobile-close"]')?.focus();else app.querySelector('.mobile-more')?.focus();return}
 if(k==='theme-toggle'){const dark=document.documentElement.dataset.theme==='dark';document.documentElement.dataset.theme=dark?'light':'dark';try{localStorage.setItem('rd-rebuild-theme',dark?'light':'dark')}catch{}document.querySelectorAll('[data-action="theme-toggle"]').forEach(b=>b.textContent=dark?'☾':'☀');return}
 if(k.startsWith('nav-')){state.page=k.slice(4);return render()}
 if(k==='logout'){await API('/api/auth/logout',{method:'POST',body:{}});state.me=null;state.csrf=null;return loginView()}
 if(k==='password'){const a=prompt('รหัสผ่านปัจจุบัน');if(a===null)return;const b=prompt('รหัสผ่านใหม่ (อย่างน้อย 8 ตัว)');if(b===null)return;await API('/api/auth/change-password',{method:'POST',body:{current_password:a,new_password:b}});state.me=null;state.csrf=null;notify('เปลี่ยนรหัสผ่านสำเร็จ กรุณาเข้าสู่ระบบใหม่');return loginView()}
 if(k==='reload'){state.date=document.getElementById('date')?.value||state.date;state.roomId=document.getElementById('room')?.value||state.roomId;state.timetableId=document.getElementById('lesson')?.value||state.timetableId;return render()}
 if(k==='all-present'){document.querySelectorAll('.status').forEach(x=>x.value='present');return}
 if(['save-daily','save-period'].includes(k)){const entries=[...document.querySelectorAll('[data-student]')].map(e=>({student_id:e.dataset.student,status:e.value})).filter(x=>x.status);if(!entries.length)throw Error('กรุณาเลือกสถานะก่อนบันทึก');const body=k==='save-daily'?{classroom_id:state.roomId,school_date:state.date,entries}:{timetable_id:state.timetableId,school_date:state.date,entries};await API(k==='save-daily'?'/api/attendance/daily':'/api/attendance/period',{method:'POST',body});notify('บันทึกการเช็คชื่อแล้ว');return render()}
 if(k.startsWith('archive-timetable:')){const id=k.split(':')[1];if(!confirm('ยกเลิกตารางสอนนี้?'))return;await API(`/api/timetable/${id}/archive`,{method:'POST',body:{}});notify('ยกเลิกตารางสอนแล้ว');return render()}
 if(k.startsWith('edit-timetable:')){const id=k.split(':')[1];const {items}=await API('/api/timetable');const x=items.find(a=>String(a.id)===id);if(!x)return;const f=document.querySelector('[data-form=timetable]');for(const [name,value] of Object.entries(x)){const el=f.elements.namedItem(name);if(el)el.value=value}f.elements.namedItem('id').value=id;f.scrollIntoView({behavior:'smooth'});return}
 if(k.startsWith('history:'))return history(k.split(':')[1]);
 if(k.startsWith('void-incident:')){const id=k.split(':')[1];if(!confirm('ยกเลิกรายการพฤติกรรมนี้?'))return;await API('/api/behavior/incident/'+id+'/void',{method:'POST',body:{}});notify('ยกเลิกรายการแล้ว');return history(state.historyStudent)}
 if(k==='history-reload')return history(document.getElementById('history-student').value);
 if(k==='late-self'){await API('/api/late/self',{method:'POST',body:{}});notify('ลงชื่อมาสายสำเร็จ');return}
 if(k==='copy-late-url'){await navigator.clipboard.writeText(location.origin+ROOT()+'?late=1');return notify('คัดลอกลิงก์แล้ว')}
 if(k.startsWith('csv-')){const samples={'csv-accounts':'username,display_name,role,password\nteacher001,คุณครูตัวอย่าง,teacher,ChangeMe123!\n','csv-students':'student_no,full_name,classroom_id,roll_no\n10001,นักเรียนตัวอย่าง,1,1\n','csv-links':'account_username,student_no,role\nguardian001,10001,guardian\n','csv-advisors':'teacher_username,grade,room\nteacher001,1,1\n'};const s=samples[k];const blob=new Blob(['\uFEFF'+s],{type:'text/csv;charset=utf-8'}),href=URL.createObjectURL(blob),a=document.createElement('a');a.href=href;a.download=k.replace('csv-','')+'-template.csv';a.click();setTimeout(()=>URL.revokeObjectURL(href),1000);return}
 if(k==='enable-push'){if(!('serviceWorker'in navigator)||!('PushManager'in window))throw Error('อุปกรณ์ไม่รองรับ Push');const publicKey=(await API('/api/push/key')).key;if(!publicKey)throw Error('ยังไม่ได้ตั้งค่า VAPID บนเซิร์ฟเวอร์');const permission=await Notification.requestPermission();if(permission!=='granted')throw Error('ยังไม่ได้อนุญาตแจ้งเตือน');const reg=await navigator.serviceWorker.register(ROOT()+'sw.js',{scope:ROOT()});const key=Uint8Array.from(atob(publicKey.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));const sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});await API('/api/push/subscribe',{method:'POST',body:sub.toJSON()});return notify('ลงทะเบียนแจ้งเตือนแล้ว')}
}
app.addEventListener('click',async e=>{const nav=e.target.closest('[data-page]');if(nav){const page=nav.dataset.page;if(page.startsWith('admin:')){if(state.me?.role!=='admin')return;window.RDParity.openTab(page.slice(6))}if(!navItems().some(x=>x[0]===page))return;state.page=page;return render()}const b=e.target.closest('[data-action]');if(!b)return;try{await action(b.dataset.action)}catch(ex){notify(ex.message,true)}});
app.addEventListener('change',async e=>{if(e.target.dataset.pChange){try{await window.RDParity.change(parityCtx(),e.target)}catch(ex){notify(ex.message,true)}return}if(e.target.name==='category'){const v={minor:2,moderate:1,serious:0,very_serious:0}[e.target.value];const t=e.target.closest('form')?.elements.namedItem('warnings_free');if(t)t.value=v}const key=e.target.dataset.pref;if(key){try{await API('/api/notification-preferences',{method:'POST',body:{event_key:key,enabled:e.target.checked}});notify('บันทึกการตั้งค่าแล้ว')}catch(x){notify(x.message,true)}}});
app.addEventListener('input',e=>{if(e.target.dataset.pInput)return window.RDParity.input(parityCtx(),e.target);if(!e.target.matches('[data-nav-search]'))return;const term=e.target.value.toLocaleLowerCase('th-TH').trim();app.querySelectorAll('.nav-group').forEach(group=>{let count=0;group.querySelectorAll('button[data-page]').forEach(button=>{const match=button.textContent.toLocaleLowerCase('th-TH').includes(term);button.hidden=!match;if(match)count++});group.hidden=count===0})});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!app.querySelector('.mobile-sheet')?.hidden){const sheet=app.querySelector('.mobile-sheet'),shade=app.querySelector('.mobile-shade');if(sheet)sheet.hidden=true;if(shade)shade.hidden=true;app.querySelector('.mobile-more')?.focus()}});
app.addEventListener('submit',async e=>{const f=e.target.closest('[data-form]');if(!f)return;e.preventDefault();const b=f.querySelector('[type=submit],button.btn');if(b)b.disabled=true;try{await submit(f)}catch(ex){notify(ex.message,true)}finally{if(b)b.disabled=false}});
(async()=>{try{await initHome()}catch{loginView()}})();

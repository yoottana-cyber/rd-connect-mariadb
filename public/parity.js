'use strict';
/* RD CONNECT MariaDB parity: administration and school attendance over the existing 21-table schema.
   No legacy D1 endpoints, credentials, data migration or browser storage of student data. */
(() => {
let searchTimer;
const ps={tab:'accounts',accountSearch:'',accountSize:60,rosterSearch:'',rosterRoom:'',rosterPage:1,rosterPageSize:40,adviceRoom:'',adviceSearch:'',linkStudent:'',portalSearch:'',portalRole:'all',importProgress:null,reportDate:null};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const roleNames={teacher:'ครู',affairs:'ฝ่ายกิจการนักเรียน',student:'นักเรียน',guardian:'ผู้ปกครอง'};
const tabs=[['accounts','ครูและบุคลากร'],['students','ทะเบียนนักเรียน'],['advisors','ครูที่ปรึกษา'],['portals','นักเรียน/ผู้ปกครอง'],['import','นำเข้าข้อมูล'],['rules','เกณฑ์พฤติกรรม'],['settings','ตั้งค่าโรงเรียน']];
const dropdown=(name,values,selected,attrs='')=>`<select name="${esc(name)}" ${attrs}>${values.map(([v,label])=>`<option value="${esc(v)}" ${String(v)===String(selected)?'selected':''}>${esc(label)}</option>`).join('')}</select>`;
const formInput=(name,label,placeholder='',type='text',extra='')=>`<label class="field">${esc(label)}<input name="${esc(name)}" type="${type}" placeholder="${esc(placeholder)}" ${extra}></label>`;
const section=(name,body)=>`<section class="section"><h2>${esc(name)}</h2>${body}</section>`;
const empty='<p class="hint">ยังไม่มีรายการที่ตรงกับเงื่อนไข</p>';
const btn=(text,action,cls='ghost')=>`<button type="button" class="btn small ${cls}" data-action="${esc(action)}">${esc(text)}</button>`;
const table=(head,body)=>`<div class="table-wrap"><table class="table"><thead><tr>${head.map(x=>`<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${body||`<tr><td colspan="${head.length}">${empty}</td></tr>`}</tbody></table></div>`;
const sForm=(type,body)=>`<form class="form-grid narrow" data-form="p:${type}">${body}<button type="submit" class="btn full">บันทึก</button></form>`;
const roomOptions=(ctx,selected,all=false)=>`${all?'<option value="">ทุกห้องเรียน</option>':''}${ctx.state.rooms.map(r=>`<option value="${esc(r.id)}" ${String(r.id)===String(selected)?'selected':''}>${esc(r.label)}</option>`).join('')}`;
const tabIcons={accounts:'👩‍🏫',students:'🎓',advisors:'🧑‍🏫',portals:'👪',import:'📥',rules:'⚖️',settings:'🏫'};
function header(ctx){
 return '<div class="rd-settings-hero"><div><span>RD CONNECT • RATSADA SCHOOL</span>'+
  '<h2>จัดการระบบและข้อมูลโรงเรียน</h2>'+
  '<p>บริหารข้อมูลนักเรียน บุคลากร ครูที่ปรึกษา บัญชีผู้ปกครอง และการตั้งค่าการดูแลช่วยเหลือนักเรียน</p></div>'+
  '<div class="rd-settings-hero-icon" aria-hidden="true">⚙️</div></div>'+
  '<nav class="rd-settings-tabs parity-tabs" aria-label="เมนูผู้ดูแลระบบ">'+
   tabs.map(([id,label])=>'<button type="button" class="'+(ps.tab===id?'active':'')+
   '" data-action="p:tab:'+id+'" aria-pressed="'+(ps.tab===id)+'">'+
   '<span aria-hidden="true">'+tabIcons[id]+'</span>'+esc(label)+'</button>').join('')+'</nav>';
}
async function accounts(ctx){const [{items},duties]=await Promise.all([ctx.API('/api/admin/accounts'),ctx.API('/api/admin/staff-duties')]);const people=items.filter(x=>['teacher','affairs'].includes(x.role));
 const filtered=people.filter(x=>(`${x.username} ${x.display_name}`.toLocaleLowerCase('th-TH')).includes(ps.accountSearch.toLocaleLowerCase('th-TH')));
 const visible=ps.accountSize===99999?filtered:filtered.slice(0,ps.accountSize);
 const body=`<div class="parity-toolbar"><label class="field">ค้นหาชื่อหรือ Username<input data-p-input="account-search" placeholder="พิมพ์ค้นหาครู..." value="${esc(ps.accountSearch)}"></label><label class="field">แสดงรายการ${dropdown('account-size',[[30,'30 คน'],[60,'60 คน'],[100,'100 คน'],[99999,'ทั้งหมด']],ps.accountSize,'data-p-change="account-size"')}</label><span class="hint">พบ ${filtered.length} จาก ${people.length} บัญชี</span></div>`+
 table(['บัญชี','ชื่อ-สกุล','หน้าที่','สถานะ','จัดการ'],visible.map(x=>`<tr data-user-row="${esc(`${x.username} ${x.display_name}`.toLocaleLowerCase('th-TH'))}"><td>${esc(x.username)}</td><td>${esc(x.display_name)}</td><td>${esc(roleNames[x.role])}</td><td>${x.active?'ใช้งาน':'ระงับ'}</td><td>${btn(x.active?'ระงับ':'เปิดใช้',`p:user-status:${x.id}:${x.active?0:1}`,x.active?'danger':'ghost')}</td></tr>`).join(''));
 return section('จัดการบัญชีครูและฝ่ายกิจการ',body)+section('เพิ่ม / อัปเดตบัญชี',sForm('account',formInput('username','Username','teacher001')+formInput('display_name','ชื่อ-สกุล','ชื่อครู')+`<label class="field">หน้าที่${dropdown('role',[['teacher','ครู'],['affairs','ฝ่ายกิจการ']], 'teacher')}</label>`+formInput('password','รหัสผ่าน','ตั้งรหัสผ่านที่ปลอดภัย','password')+`<label class="check-row full"><input type="checkbox" name="update"> อัปเดตบัญชีที่มีอยู่แล้ว</label>`))+
 section('มอบหมายงานฝ่ายกิจการและหัวหน้าระดับ',
  table(['ชื่อบุคลากร','ฝ่ายกิจการเพิ่มเติม','หัวหน้าระดับ'],duties.people.map(p=>`<tr><td>${esc(p.display_name)}</td><td>${p.role==='affairs'?'บทบาทหลัก':p.additional_affairs?'มอบหมายแล้ว':'- '}</td><td>${esc(duties.heads.filter(h=>String(h.account_id)===String(p.id)).map(h=>'ม.'+h.grade).join(', ')||'-')}</td></tr>`).join(''))+
  sForm('staff-affairs',`<label class="field">เลือกครู${dropdown('account_id',duties.people.filter(p=>p.role==='teacher'&&p.active).map(p=>[p.id,p.display_name]),'')}</label><label class="field">สิทธิ์ฝ่ายกิจการ${dropdown('enabled',[['true','มอบหมาย'],['false','เพิกถอน']],'true')}</label>`)+
  sForm('grade-head',`<label class="field">ระดับชั้น${dropdown('grade',[1,2,3,4,5,6].map(x=>[x,'ม.'+x]),1)}</label><label class="field">หัวหน้าระดับ${dropdown('account_id',[['','ยกเลิกการมอบหมาย'],...duties.people.filter(p=>p.active).map(p=>[p.id,p.display_name])],'')}</label>`)+
  '<p class="hint">หัวหน้าระดับดูเฉพาะสรุปของระดับที่ได้รับมอบหมาย ไม่เพิ่มสิทธิ์ดูข้อมูลรายบุคคลทั้งโรงเรียน</p>');
}
async function students(ctx){const qp=new URLSearchParams({page:ps.rosterPage,page_size:ps.rosterPageSize});if(ps.rosterRoom)qp.set('classroom_id',ps.rosterRoom);if(ps.rosterSearch)qp.set('search',ps.rosterSearch);
 const data=await ctx.API('/api/admin/roster?'+qp);
 const body=`<form data-form="p:roster-filter" class="parity-toolbar">${formInput('search','ค้นหาชื่อหรือเลขประจำตัว','เลขประจำตัว / ชื่อ','search',`value="${esc(ps.rosterSearch)}"`)}<label class="field">ห้อง${dropdown('classroom_id',[['','ทุกห้อง'],...ctx.state.rooms.map(x=>[x.id,x.label])],ps.rosterRoom)}</label><label class="field">หน้าละ${dropdown('page_size',[[20,'20'],[40,'40'],[80,'80'],[200,'200']],ps.rosterPageSize)}</label><button class="btn" type="submit">ค้นหา</button></form>`+
 table(['เลขที่','เลขประจำตัว','ชื่อ-สกุล','ห้อง'],data.items.map(x=>`<tr><td>${esc(x.roll_no)}</td><td>${esc(x.student_no)}</td><td>${esc(x.full_name)}</td><td>${esc(x.classroom_label)}</td></tr>`).join(''))+
 `<div class="parity-paging"><span>ทั้งหมด ${data.total} คน • หน้า ${data.page} จาก ${Math.max(1,Math.ceil(data.total/data.page_size))}</span>${btn('ก่อนหน้า','p:roster-prev')}${btn('ถัดไป','p:roster-next')}</div>`;
 return section('ทะเบียนนักเรียน — ค้นหาและแบ่งหน้า',body)+section('เพิ่ม / อัปเดตนักเรียน',sForm('student',formInput('student_no','เลขประจำตัวนักเรียน')+formInput('full_name','ชื่อ-สกุล')+`<label class="field">ห้องเรียน<select name="classroom_id">${roomOptions(ctx,ctx.state.roomId)}</select></label>`+formInput('roll_no','เลขที่','1','number','min="1" max="200"')+`<label class="check-row full"><input type="checkbox" name="update"> อัปเดตข้อมูลเลขประจำตัวเดิม</label>`));
}
async function advisors(ctx){const [{items:rooms},{items:accounts}]=await Promise.all([ctx.API('/api/admin/advisor-overview'),ctx.API('/api/admin/accounts')]);const teachers=accounts.filter(x=>['teacher','affairs'].includes(x.role)&&x.active);
 if(!ps.adviceRoom||!rooms.some(x=>String(x.classroom_id)===String(ps.adviceRoom)))ps.adviceRoom=String(rooms[0]?.classroom_id||'');
 const active=rooms.find(x=>String(x.classroom_id)===String(ps.adviceRoom));const selected=new Set((active?.advisors||[]).map(x=>String(x.id)));
 const listing=table(['ห้องเรียน','ครูที่ปรึกษา','จำนวน'],rooms.map(x=>`<tr><td>${esc(x.label)}</td><td>${esc(x.advisors.map(t=>t.display_name).join(', ')||'ยังไม่ได้กำหนด')}</td><td>${x.advisors.length}</td></tr>`).join(''));
 const controls=`<label class="field">เลือกห้อง${dropdown('advice-room',rooms.map(x=>[x.classroom_id,x.label]),ps.adviceRoom,'data-p-change="advice-room"')}</label>`;
 const items=teachers.map(t=>`<label class="parity-advisor-entry" data-advisor-name="${esc((t.username+' '+t.display_name).toLocaleLowerCase('th-TH'))}"><input type="checkbox" name="teacher_ids" value="${esc(t.id)}" ${selected.has(String(t.id))?'checked':''}><span>${esc(t.display_name)} <small>${esc(t.username)}</small></span></label>`).join('');
 const form=`<form data-form="p:advisors" class="parity-advisor-form"><input type="hidden" name="classroom_id" value="${esc(ps.adviceRoom)}"><div class="parity-toolbar">${controls}<label class="field">ค้นหาชื่อครู<input data-p-input="advisor-search" placeholder="ค้นหาชื่อครูหรือ Username" autocomplete="off"></label></div><p class="hint">เลือกครูที่ปรึกษา 1–4 คนต่อห้อง • ติ๊กได้หลายคน • เลือก 0 คนเพื่อยกเลิกการมอบหมาย</p><div class="parity-advisor-grid">${items}</div><button type="submit" class="btn">บันทึกครูที่ปรึกษาห้องนี้</button></form>`;
 return section('ครูที่ปรึกษาทั้ง 48 ห้อง',listing)+section('มอบหมายครูที่ปรึกษาแบบค้นหาชื่อ',form);
}
async function portals(ctx){
 const {items:accounts}=await ctx.API('/api/admin/accounts');
 const role=ps.portalRole,all=role==='all',linksOnly=role==='links';
 const portals=accounts.filter(x=>['student','guardian'].includes(x.role));
 const hits=portals.filter(x=>(!['student','guardian'].includes(role)||x.role===role)&&
  (x.username+' '+x.display_name).toLocaleLowerCase('th-TH').includes(ps.portalSearch.toLocaleLowerCase('th-TH')));
 const parts=[];
 if(!linksOnly){
  const label=role==='student'?'บัญชีนักเรียน':role==='guardian'?'บัญชีผู้ปกครอง':'บัญชีนักเรียนและผู้ปกครอง';
  const page=role==='student'?'🎒':role==='guardian'?'👪':'👥';
  parts.push('<section class="rd-settings-panel rd-original-portal-roster">'+
   '<header class="rd-settings-panel-head"><span class="rd-settings-panel-symbol">'+page+'</span>'+
   '<div><h3>จัดการ'+label+'</h3><p>ค้นหาบัญชีผู้ใช้และเลือกแสดงรายการได้สะดวก</p></div></header>'+
   '<div class="parity-toolbar"><label class="field">ค้นหาบัญชีหรือชื่อ'+
   '<input data-p-input="portal-search" type="search" placeholder="ค้นหาชื่อหรือ Username" value="'+esc(ps.portalSearch)+'"></label>'+
   '<span class="rd-settings-counter">ทั้งหมด '+hits.length+' จาก '+portals.length+' บัญชี</span></div>'+
   table(['Username','ชื่อ-สกุล','ประเภท','สถานะ','จัดการ'],hits.slice(0,60).map(x=>
    '<tr><td>'+esc(x.username)+'</td><td><strong>'+esc(x.display_name)+'</strong></td>'+
    '<td>'+esc(roleNames[x.role])+'</td><td>'+ (x.active?'ใช้งาน':'ระงับ')+'</td>'+
    '<td>'+btn(x.active?'ระงับ':'เปิดใช้','p:user-status:'+x.id+':'+(x.active?0:1),x.active?'danger':'ghost')+
    '</td></tr>').join(''))+
   '<p class="muted">แสดงรายการสูงสุด 60 บัญชีในหน้าปัจจุบัน</p></section>');
  const roleInput=['student','guardian'].includes(role)?
   '<input type="hidden" name="role" value="'+role+'">':
   '<label class="field">ประเภท'+dropdown('role',[['student','นักเรียน'],['guardian','ผู้ปกครอง']],'student')+'</label>';
  parts.push('<section class="rd-settings-panel rd-original-portal-form">'+
   '<header class="rd-settings-panel-head"><span class="rd-settings-panel-symbol">➕</span>'+
   '<div><h3>เพิ่ม / อัปเดต'+label+'</h3><p>ชื่อบัญชีและรหัสผ่านใช้เฉพาะระบบ LAB</p></div></header>'+
   sForm('account',formInput('username','Username')+formInput('display_name','ชื่อ-สกุล')+
    roleInput+formInput('password','รหัสผ่าน','','password')+
    '<label class="check-row full"><input type="checkbox" name="update"> อัปเดตบัญชีที่มีอยู่แล้ว</label>')+
   '</section>');
 }
 if(all||linksOnly){
  let linked='';
  if(ps.linkStudent){
   const x=await ctx.API('/api/admin/portal-links?student_no='+encodeURIComponent(ps.linkStudent));
   linked=x.student?'<p>นักเรียน: <strong>'+esc(x.student.full_name)+'</strong> ('+esc(x.student.student_no)+')</p>'+
    table(['Username','ชื่อ','บทบาท','สถานะ'],x.links.map(a=>
     '<tr><td>'+esc(a.username)+'</td><td>'+esc(a.display_name)+'</td><td>'+esc(roleNames[a.role])+
     '</td><td>'+(a.active?'ใช้งาน':'ระงับ')+'</td></tr>').join('')):'<p class="hint">ไม่พบเลขประจำตัวนักเรียนนี้</p>';
  }
  const linkForm='<form data-form="p:portal-links" class="form-grid narrow">'+
   formInput('student_no','เลขประจำตัวนักเรียน')+
   formInput('account_username','Username ของบัญชีนักเรียน/ผู้ปกครอง')+
   '<label class="field">บทบาท'+dropdown('role',[['student','นักเรียน'],['guardian','ผู้ปกครอง']],'guardian')+'</label>'+
   '<label class="field">ดำเนินการ'+dropdown('operation',[['link','เชื่อมบัญชี'],['unlink','ถอนสิทธิ์']], 'link')+'</label>'+
   '<button class="btn full" type="submit">บันทึกความสัมพันธ์</button></form>';
  const lookup='<form data-form="p:portal-lookup" class="parity-toolbar">'+
   formInput('student_no','ตรวจสอบผู้ปกครองของนักเรียน','เลขประจำตัว','text','value="'+esc(ps.linkStudent)+'"')+
   '<button class="btn ghost" type="submit">ตรวจสอบ</button></form>';
  parts.push('<section class="rd-settings-panel">'+
   '<header class="rd-settings-panel-head"><span class="rd-settings-panel-symbol">🔗</span>'+
   '<div><h3>ความสัมพันธ์นักเรียนและผู้ปกครอง</h3>'+
   '<p>เชื่อมบัญชีด้วยเลขประจำตัวนักเรียนและ Username ตามสิทธิ์ที่อนุญาต</p></div></header>'+
   linkForm+'<hr>'+lookup+linked+'</section>');
 }
 return '<div class="rd-original-portal-admin rd-settings-content">'+parts.join('')+'</div>';
}
async function importer(ctx){const progress=ps.importProgress;const controls=`<div class="buttons">${btn('ตัวอย่าง CSV รวมทุกอย่าง','p:csv-unified')}${[['accounts','บัญชี'],['students','นักเรียน'],['links','เชื่อมบัญชี'],['advisors','ครูที่ปรึกษา']].map(([id,label])=>btn('ตัวอย่าง CSV '+label,'csv-'+id)).join('')}</div>`;
 const form=`<form class="form-grid narrow" data-form="p:import"><label class="field">ประเภท${dropdown('type',[['unified','นักเรียน + บัญชีนักเรียน + ผู้ปกครอง (ไฟล์เดียว)'],['accounts','บัญชีผู้ใช้'],['students','นักเรียน'],['links','เชื่อมบัญชี'],['advisors','ครูที่ปรึกษาหลายห้อง']],'students')}</label><label class="field">เลือกไฟล์ CSV UTF-8<input name="file" type="file" accept=".csv,text/csv" required></label><label class="check-row full"><input type="checkbox" name="update"> อัปเดตข้อมูลเดิม (แนะนำเมื่อต้องนำเข้าซ้ำ)</label><button type="submit" class="btn full">ตรวจสอบและนำเข้า</button></form>`;
 const status=progress?`<div class="parity-progress" id="parity-import-status" role="status"><strong>ผลการนำเข้าล่าสุด: ${progress.completed}/${progress.total}</strong><p>${esc(progress.reason||'')}</p>${progress.resume?btn('ดำเนินการต่อ','p:import-resume'):''}</div>`:'';
 return section('นำเข้า CSV หลายห้องในไฟล์เดียว',`<p class="hint">รับไฟล์ได้สูงสุด 10,000 แถว; โหมดรวมทุกอย่างแบ่ง 10 คนต่อคำขอ เพื่อไม่ให้การเข้ารหัสรหัสผ่านใช้เวลานาน การบันทึกแต่ละชุดเป็น Transaction แยกกัน: หากหยุดกลางทาง ให้ตรวจข้อมูลก่อนนำเข้าต่อ อย่าอ้างว่าสำเร็จทั้งหมดเมื่อเกิดข้อผิดพลาด</p>${controls}${form}${status}<p class="hint">ขั้นตอนนี้ใช้ข้อมูลทดลองบนฐาน LAB เท่านั้น ห้ามนำข้อมูลนักเรียนจริงเข้าระบบก่อนผ่านการทดสอบด้านความปลอดภัยและกู้คืนข้อมูล</p>`);
}
async function rules(ctx){const {items}=await ctx.API('/api/behavior/rules');return section('เกณฑ์พฤติกรรมที่มีอยู่',table(['รหัส','ชื่อเกณฑ์','ระดับ','คะแนน','ยกเว้นครั้ง'],items.map(x=>`<tr><td>${esc(x.code)}</td><td>${esc(x.title)}</td><td>${esc(x.category)}</td><td>${esc(x.points)}</td><td>${esc(x.warnings_free)}</td></tr>`).join('')))+
 section('เพิ่มเกณฑ์พฤติกรรม',sForm('rule',formInput('code','รหัสเกณฑ์','R001')+formInput('title','ชื่อเกณฑ์')+`<label class="field">ระดับ${dropdown('category',[['minor','เล็กน้อย (เตือน 2 ครั้ง)'],['moderate','ปานกลาง (เตือน 1 ครั้ง)'],['serious','ร้ายแรง'],['very_serious','ร้ายแรงมาก']],'minor')}</label>`+formInput('points','คะแนนที่หัก','10','number','min="0"')+formInput('warnings_free','จำนวนครั้งยกเว้น','2','number','min="0" max="2" value="2"')));
}
async function settings(ctx){
 const {items}=await ctx.API('/api/admin/settings');
 const values=Object.fromEntries(items.map(x=>[x.setting_key,x.setting_value]));
 const fields=[
  ['school_name','ชื่อโรงเรียน','ชื่อโรงเรียน','โรงเรียนรัษฎา','🏫'],
  ['school_year','ปีการศึกษา','ปีการศึกษา พ.ศ.','2570','📅'],
  ['school_term','ภาคเรียน','ภาคเรียน 1 หรือ 2','1','📚'],
  ['school_director','ผู้อำนวยการ','ชื่อผู้อำนวยการโรงเรียน','','👨‍🏫']
 ];
 const forms=fields.map(([key,label,hint,placeholder,icon])=>
  '<section class="rd-school-setting-field rd-settings-panel">'+
  '<header class="rd-settings-panel-head"><span class="rd-settings-panel-symbol" aria-hidden="true">'+icon+'</span>'+
  '<div><h3>'+label+'</h3><p>'+hint+'</p></div></header>'+
  '<form data-form="p:settings" class="rd-settings-form">'+
  '<input type="hidden" name="key" value="'+key+'">'+
  '<label class="field">ค่าปัจจุบัน<input name="value" value="'+esc(values[key]||'')+
  '" placeholder="'+esc(placeholder)+'" maxlength="400" required></label>'+
  '<button type="submit" class="button full">บันทึก'+label+'</button></form></section>'
 ).join('');
 return '<div class="rd-original-school-settings rd-settings">'+
  '<header class="rd-settings-hero"><div><span>RD CONNECT • SCHOOL SETTINGS</span>'+
  '<h2>🏫 ตั้งค่าระบบโรงเรียน</h2>'+
  '<p>ข้อมูลโรงเรียน ปีการศึกษา ภาคเรียน และผู้บริหารที่ใช้ในระบบ</p></div>'+
  '<div class="rd-settings-hero-icon" aria-hidden="true">🏫</div></header>'+
  '<div class="rd-settings-fields-two">'+forms+'</div>'+
  '<section class="rd-settings-panel"><div class="rd-settings-panel-head"><span class="rd-settings-panel-symbol">⚙️</span>'+
  '<div><h3>การตั้งค่าอื่นที่มีอยู่</h3><p>รายการเก็บใน MariaDB แบบอ่านอย่างเดียว</p></div></div>'+
  table(['รหัสการตั้งค่า','ค่าปัจจุบัน'],items.filter(x=>!fields.some(y=>y[0]===x.setting_key)&&
   !/secret|token|key|password|vapid/i.test(x.setting_key)).map(x=>
    '<tr><td>'+esc(x.setting_key)+'</td><td>'+esc(x.setting_value)+'</td></tr>').join(''))+
  '</section></div>';
}
async function adminPage(ctx){if(ctx.state.me?.role!=='admin')throw Error('forbidden');let panel='';switch(ps.tab){case 'accounts':panel=await accounts(ctx);break;case 'students':panel=await students(ctx);break;case 'advisors':panel=await advisors(ctx);break;case 'portals':panel=await portals(ctx);break;case 'import':panel=await importer(ctx);break;case 'rules':panel=await rules(ctx);break;case 'settings':panel=await settings(ctx);break;default:ps.tab='accounts';panel=await accounts(ctx)}ctx.shell('<div class="rd-settings">'+header(ctx)+'<div class="rd-settings-content">'+panel+'</div></div>');}
async function report(ctx){if(!['admin','teacher','affairs'].includes(ctx.state.me.role))throw Error('forbidden');if(!ps.reportDate)ps.reportDate=ctx.state.date;
 const data=await ctx.API('/api/attendance/overview?date='+encodeURIComponent(ps.reportDate));const sums=data.items.reduce((a,x)=>{for(const k of ['total','checked','present','absent','leave','late'])a[k]+=x[k];return a},{total:0,checked:0,present:0,absent:0,leave:0,late:0});
 const bar=`<form data-form="p:report-filter" class="parity-toolbar"><label class="field">วันที่<input type="date" name="date" value="${esc(ps.reportDate)}"></label><button type="submit" class="btn">ดูรายงาน</button></form>`;
 const cards=`<div class="cards"><div class="metric"><span>นักเรียน</span><strong>${sums.total}</strong></div><div class="metric"><span>เช็คชื่อแล้ว</span><strong>${sums.checked}</strong></div><div class="metric"><span>ยังไม่ได้เช็ค</span><strong>${Math.max(0,sums.total-sums.checked)}</strong></div><div class="metric"><span>มาเรียน</span><strong>${sums.present}</strong></div><div class="metric"><span>ขาด</span><strong>${sums.absent}</strong></div></div>`;
 ctx.shell(section('ติดตามการเช็คชื่อรายวัน — สรุปตามห้อง',bar+cards+table(['ห้อง','นักเรียน','บันทึกแล้ว','คงเหลือ','มา','ขาด','ลา','สาย','สถานะ'],data.items.map(x=>`<tr><td>${esc(x.label)}</td><td>${x.total}</td><td>${x.checked}</td><td>${Math.max(0,x.total-x.checked)}</td><td>${x.present}</td><td>${x.absent}</td><td>${x.leave}</td><td>${x.late}</td><td>${x.total===x.checked?'ครบ':'ไม่ครบ'}</td></tr>`).join(''))+`<p class="hint">รายงานจากฐาน MariaDB ตามสิทธิ์ที่ได้รับ: ครูเห็นเฉพาะห้องที่ปรึกษา ส่วนผู้ดูแลและฝ่ายกิจการเห็นทั้งโรงเรียน</p>`));
}
async function runImport(ctx,job){if(job.running)throw Error('มีงานนำเข้าอยู่แล้ว');job.running=true;ps.importProgress={completed:job.next,total:job.items.length,reason:'กำลังนำเข้า...',resume:false};
 try{for(let i=job.next;i<job.items.length;i+=job.batch){const batch=job.items.slice(i,i+job.batch);const result=await ctx.API(job.type==='unified'?'/api/admin/import-unified':'/api/admin/import',{method:'POST',body:{type:job.type,update:job.update,items:batch}});job.next=i+result.count;ps.importProgress={completed:job.next,total:job.items.length,reason:'กำลังบันทึก',resume:false};const progress=document.querySelector('#parity-import-status');if(progress)progress.textContent=`กำลังนำเข้า ${job.next}/${job.items.length} รายการ`;}
 ps.importProgress={completed:job.next,total:job.items.length,reason:'บันทึกสำเร็จครบทุกชุด',resume:false};ps.importJob=null;ctx.notify(`นำเข้าสำเร็จ ${job.next} รายการ`);}
 catch(e){ps.importProgress={completed:job.next,total:job.items.length,reason:`หยุดหลังข้อผิดพลาด ${e.message} ตรวจข้อมูลก่อนดำเนินการต่อ`,resume:job.update};ps.importJob=job;throw e}
 finally{job.running=false;await ctx.render()}}
async function submit(ctx,f){const k=f.dataset.form.slice(2);const data=Object.fromEntries(new FormData(f));
 if(k==='roster-filter'){ps.rosterSearch=String(data.search||'').trim();ps.rosterRoom=data.classroom_id||'';ps.rosterPageSize=Number(data.page_size);ps.rosterPage=1;return ctx.render()}
 if(k==='report-filter'){ps.reportDate=data.date;return ctx.render()}
 if(k==='portal-lookup'){ps.linkStudent=data.student_no?.trim()||'';return ctx.render()}
 if(k==='import'){const file=f.elements.namedItem('file')?.files?.[0];if(!file)throw Error('เลือกไฟล์ CSV');const items=ctx.parseCSV(await file.text());if(!items.length)throw Error('ไฟล์ว่าง');if(data.type==='unified'){const cols=['student_no','full_name','grade','room','roll_no'];if(cols.some(key=>!Object.hasOwn(items[0],key)))throw Error('คอลัมน์นำเข้าไม่ครบ: '+cols.filter(key=>!Object.hasOwn(items[0],key)).join(', '));if(new Set(items.map(x=>String(x.student_no).trim())).size!==items.length)throw Error('เลขประจำตัวนักเรียนซ้ำในไฟล์');}if(!window.confirm(`ยืนยันนำเข้า ${items.length} รายการ ในฐาน LAB?`))return;const job={items,next:0,batch:data.type==='unified'?10:data.type==='accounts'?30:100,type:data.type,update:Boolean(data.update)};ps.importJob=job;return runImport(ctx,job)}
 if(k==='staff-affairs'){await ctx.API('/api/admin/staff-duties/affairs',{method:'POST',body:{account_id:data.account_id,enabled:data.enabled==='true'}});ctx.notify('บันทึกสิทธิ์ฝ่ายกิจการแล้ว');return ctx.render()}
  if(k==='grade-head'){await ctx.API('/api/admin/staff-duties/grade-head',{method:'POST',body:{grade:Number(data.grade),account_id:data.account_id||null}});ctx.notify('บันทึกหัวหน้าระดับแล้ว');return ctx.render()}
  if(k==='advisors'){const ids=new FormData(f).getAll('teacher_ids');if(ids.length>4)throw Error('เลือกได้ไม่เกิน 4 คน');await ctx.API(`/api/admin/classrooms/${data.classroom_id}/advisors`,{method:'POST',body:{teacher_ids:ids}});ctx.notify('บันทึกครูที่ปรึกษาแล้ว');return ctx.render()}
 if(k==='portal-links'){await ctx.API('/api/admin/portal-links',{method:'POST',body:data});ps.linkStudent=data.student_no;ctx.notify('บันทึกความสัมพันธ์แล้ว');return ctx.render()}
 const endpoints={account:'/api/admin/accounts',student:'/api/admin/students',rule:'/api/behavior/rules',settings:'/api/admin/settings'};const target=endpoints[k];if(!target)throw Error('unknown_form');const body=k==='account'?{...data,update:Boolean(data.update)}:k==='student'?{...data,update:Boolean(data.update)}:k==='rule'?{...data,points:Number(data.points),warnings_free:Number(data.warnings_free)}:data;
 await ctx.API(target,{method:'POST',body});ctx.notify('บันทึกสำเร็จ');return ctx.render();}
async function action(ctx,action){const a=action.split(':');const name=a[1];if(name==='tab'){ps.tab=a[2];ctx.state.page='admin';return ctx.render()}
 if(name==='csv-unified'){
  const s='student_no,full_name,grade,room,roll_no,student_username,student_password,guardian_username,guardian_password,guardian_display_name\nTEST001,นักเรียนตัวอย่าง,1,1,1,teststudent01,ChangeMe123!,testguardian01,ChangeMe123!,ผู้ปกครองตัวอย่าง\n';
  const blob=new Blob(['\uFEFF'+s],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),el=document.createElement('a');el.href=url;el.download='rd-connect-unified-template.csv';el.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return;
 }
 if(name==='roster-prev'){ps.rosterPage=Math.max(1,ps.rosterPage-1);return ctx.render()}
 if(name==='roster-next'){ps.rosterPage++;return ctx.render()}
 if(name==='user-status'){if(!window.confirm(a[3]==='0'?'ยืนยันระงับบัญชีและออกจากทุกอุปกรณ์?':'เปิดใช้งานบัญชีนี้อีกครั้ง?'))return;await ctx.API(`/api/admin/accounts/${a[2]}/status`,{method:'POST',body:{active:a[3]==='1'}});ctx.notify('เปลี่ยนสถานะบัญชีแล้ว');return ctx.render()}
 if(name==='import-resume'){if(!ps.importJob?.update)throw Error('ไม่สามารถทำต่ออัตโนมัติหากไม่ได้เลือกอัปเดตซ้ำ');if(!window.confirm('ยืนยันว่าได้ตรวจสอบข้อมูลที่บันทึกสำเร็จไปแล้ว และต้องการทำต่อ?'))return;return runImport(ctx,ps.importJob)}
}
async function change(ctx,el){if(el.dataset.pChange==='account-size'){ps.accountSize=Number(el.value);return ctx.render()}
 if(el.dataset.pChange==='advice-room'){ps.adviceRoom=el.value;return ctx.render()}}
function input(ctx,el){
 if(el.dataset.pInput==='advisor-search'){const value=el.value.toLocaleLowerCase('th-TH').trim();document.querySelectorAll('[data-advisor-name]').forEach(x=>x.hidden=!x.dataset.advisorName.includes(value));return}
 if(el.dataset.pInput==='account-search')ps.accountSearch=el.value;
 else if(el.dataset.pInput==='portal-search')ps.portalSearch=el.value;
 else return;
 // Debounced redraw ensures a search searches ALL accounts, not just rows on the current page.
 const name=el.dataset.pInput,position=el.selectionStart;clearTimeout(searchTimer);
 searchTimer=setTimeout(async()=>{try{await ctx.render();const match=document.querySelector(`[data-p-input="${name}"]`);if(match){match.focus();if(position!=null)match.setSelectionRange(position,position)}}catch(e){ctx.notify(e.message,true)}},280);
}

function selectTab(tab){if(!tabs.some(x=>x[0]===tab))throw Error('unknown_admin_tab');ps.tab=tab;return tab}
function selectPortalRole(role){if(!['all','student','guardian','links'].includes(role))throw Error('unknown_portal_role');ps.portalRole=role;return role}
window.RDParity={adminPage,report,submit,action,change,input,selectTab,selectPortalRole,tabs};
})();

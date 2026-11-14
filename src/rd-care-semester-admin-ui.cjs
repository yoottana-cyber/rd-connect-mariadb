'use strict';
// A small LIVE-only editor for confirmed historical semester ranges.
const MARK='RD_CARE_SEMESTER_ADMIN_UI_V1';
const PATCHES=[[" let current=null,history=[],busy=false;"," let current=null,history=[],busy=false,semesters=[],semesterHistoryReady=false;"],[" function render(){"," function semesterHistoryMarkup(){\n  return `<section class=\"card stack\" aria-label=\"ทะเบียนช่วงภาคเรียนย้อนหลัง\">\n   <h3>📚 กำหนดช่วงวันที่ของภาคเรียนย้อนหลัง</h3>\n   <p class=\"muted\">ใช้แสดงสถิติของนักเรียนแยกตามภาคเรียน • ช่วงวันที่ต้องตรงตามปฏิทินโรงเรียนจริง ไม่แก้ประวัติข้อมูลเดิม</p>\n   ${semesterHistoryReady?\n    (semesters.length?'<div class=\"table-wrap\"><table class=\"table\"><thead><tr><th>ปีการศึกษา</th><th>ภาคเรียน</th><th>วันเปิด–ปิด</th><th>จัดการ</th></tr></thead><tbody>'+\n     semesters.map((x,i)=>'<tr><td>'+escape(x.academic_year)+'</td><td>'+escape(x.semester)+'</td><td>'+escape(displayDate(x.start))+' – '+escape(displayDate(x.end))+'</td><td><button type=\"button\" class=\"button secondary\" data-semester-remove=\"'+i+'\">ลบช่วงภาคเรียน</button></td></tr>').join('')+'</tbody></table></div>':\n     '<p class=\"muted\">ยังไม่มีภาคเรียนย้อนหลังที่กำหนดวันที่ไว้</p>'):\n     '<p class=\"warn\" role=\"status\">ยังโหลดรายการภาคเรียนย้อนหลังไม่สำเร็จ กรุณาลองใหม่</p>'}\n   <form id=\"rdSemesterHistoryForm\" class=\"stack\">\n    <div class=\"rd-school-settings-grid\">\n     <div class=\"field\"><label for=\"rdHistoryYear\">ปีการศึกษา พ.ศ.</label><input id=\"rdHistoryYear\" type=\"number\" name=\"academic_year\" min=\"2500\" max=\"2700\" required></div>\n     <div class=\"field\"><label for=\"rdHistorySemester\">ภาคเรียน</label><select id=\"rdHistorySemester\" name=\"semester\"><option value=\"1\">ภาคเรียนที่ 1</option><option value=\"2\">ภาคเรียนที่ 2</option></select></div>\n     <div class=\"field\"><label for=\"rdHistoryStart\">วันเปิดภาคเรียน</label><input id=\"rdHistoryStart\" type=\"date\" name=\"start\" required></div>\n     <div class=\"field\"><label for=\"rdHistoryEnd\">วันสิ้นสุดภาคเรียน</label><input id=\"rdHistoryEnd\" type=\"date\" name=\"end\" required></div>\n    </div>\n    <button type=\"submit\" class=\"button\" ${semesterHistoryReady?'':'disabled'}>เพิ่มภาคเรียนย้อนหลัง</button>\n   </form>\n   <p class=\"muted\">เมื่อเปลี่ยนภาคเรียนปัจจุบันผ่านการตั้งค่าโรงเรียน ระบบจะเก็บช่วงวันที่ภาคเรียนเดิมให้อัตโนมัติ หากมีวันที่ที่กำหนดไว้</p>\n  </section>`;\n }\n function render(){"],["   </form>\n   <section class=\"card stack\">","   </form>\n   ${semesterHistoryMarkup()}\n   <section class=\"card stack\">"],["  document.getElementById('schoolSettingsReload')?.addEventListener('click',()=>safeRun(load));","  document.getElementById('schoolSettingsReload')?.addEventListener('click',()=>safeRun(load));\n  document.getElementById('rdSemesterHistoryForm')?.addEventListener('submit',event=>{\n   event.preventDefault();const form=event.currentTarget;\n   safeRun(async()=>{\n    if(!semesterHistoryReady)return;\n    const x=Object.fromEntries(new FormData(form));\n    const updated=[...semesters,{academic_year:Number(x.academic_year),semester:Number(x.semester),start:x.start,end:x.end}];\n    await api('/api/admin/semester-history',{method:'POST',body:{history:updated}});\n    toast('เพิ่มภาคเรียนย้อนหลังแล้ว');await load();\n   });\n  });\n  document.querySelectorAll('[data-semester-remove]').forEach(button=>button.addEventListener('click',()=>{\n   safeRun(async()=>{\n    if(!semesterHistoryReady||!window.confirm('ยืนยันลบช่วงภาคเรียนนี้จากตัวกรอง? ไม่มีการลบข้อมูลเช็กชื่อหรือคะแนน'))return;\n    const index=Number(button.dataset.semesterRemove);\n    if(!Number.isSafeInteger(index)||index<0||index>=semesters.length)return;\n    await api('/api/admin/semester-history',{method:'POST',body:{history:semesters.filter((_,i)=>i!==index)}});\n    toast('นำช่วงภาคเรียนออกจากตัวกรองแล้ว');await load();\n   });\n  }));"],["  const response=await api('/api/admin/school-settings');","  const [response,termData]=await Promise.all([api('/api/admin/school-settings'),api('/api/admin/semester-history').catch(()=>null)]);\n  semesterHistoryReady=!!termData;\n  semesters=Array.isArray(termData?.history)?termData.history:[];"]];
function patch(original){
 let s=String(original);
 if(s.includes(MARK))return s;
 for(const [from,to] of PATCHES){
  if(s.split(from).length!==2){console.warn('RD_CARE_SEMESTER_ADMIN_LAYOUT_VARIANT',from.slice(0,70));return original;}
  s=s.replace(from,to);
 }
 return s+'\n/* '+MARK+' */\n';
}
const CURRENT_MARK='RD_CARE_CURRENT_SEMESTER_ADMIN_V2';
// Keep using the original admin school-settings POST and existing app_settings:
// no duplicated table, separate API, or silent change to other school settings.
const CURRENT_HELPER=[
 " function currentSemesterPanel(){",
 "  if(!current)return '';",
 "  const start=current.semester_start_date,end=current.semester_end_date;",
 "  const values=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(p=>[p.type,p.value]));",
 "  const today=values.year+'-'+values.month+'-'+values.day;",
 "  const state=!start||!end?'unset':start>today?'upcoming':end<today?'ended':'active';",
 "  const labels={unset:'ยังไม่ได้กำหนดวันเปิด–ปิดภาคเรียน',upcoming:'ภาคเรียนนี้ยังไม่เริ่ม',ended:'ภาคเรียนที่กำหนดสิ้นสุดแล้ว',active:'กำลังอยู่ในภาคเรียนปัจจุบัน'};",
 "  const notice=state==='active'?'หน้าแรกนักเรียนและผู้ปกครองจะเริ่มต้นที่ภาคเรียนนี้ ตั้งแต่วันเปิดภาคเรียนถึงวันนี้':",
 "   'หน้าแรกนักเรียนและผู้ปกครองจะไม่แสดงยอดภาคเรียนปัจจุบันจนกว่าจะกำหนดวันที่ให้ตรงกับปฏิทินจริง';",
 "  return `<section class=\"card stack\" aria-label=\"สถานะปีการศึกษาและภาคเรียนปัจจุบัน\">",
 "   <h3>📚 ปีการศึกษาและภาคเรียนปัจจุบัน</h3>",
 "   <strong>ภาคเรียนที่ ${escape(current.semester)} / ${escape(current.academic_year)}</strong>",
 "   <p role=\"status\" class=\"${state==='active'?'muted':'warn'}\">${escape(labels[state])}</p>",
 "   <p>วันเปิดภาคเรียน: ${escape(displayDate(start))} • วันสิ้นสุด: ${escape(displayDate(end))}</p>",
 "   <p class=\"muted\">${escape(notice)} ไม่แก้ไขรายการเช็กชื่อหรือคะแนนย้อนหลัง</p>",
 "   <button type=\"button\" class=\"button secondary\" id=\"rdCurrentSemesterEdit\">กำหนดปีการศึกษา ภาคเรียน และวันเปิด–ปิด</button>",
 "  </section>`;",
 " }"
].join('\n');
function patchCurrent(original){
 let s=String(original);
 if(s.includes(CURRENT_MARK))return s;
 if(!s.includes(' function render(){')||
    !s.includes('   <form id="schoolSettingsForm" class="stack">')||
    !s.includes("  document.getElementById('schoolSettingsReload')?.addEventListener('click',()=>safeRun(load));"))
  return s;
 s=s.replace(' function render(){',CURRENT_HELPER+'\n function render(){');
 s=s.replace('   <form id="schoolSettingsForm" class="stack">',
  '   ${currentSemesterPanel()}\n   <form id="schoolSettingsForm" class="stack">');
 s=s.replace("     <h3>📅 ปีการศึกษาและภาคเรียน</h3>",
  "     <h3 id=\"rdCurrentSemesterSettings\">📅 ตั้งค่าปีการศึกษาและภาคเรียนปัจจุบัน</h3>");
 s=s.replace('     <p class="muted">วันที่เปิดและสิ้นสุดภาคเรียนจะเว้นว่างทั้งคู่ได้ แต่หากกำหนดต้องกรอกทั้งสองช่อง</p>',
  '     <p class="muted">เพื่อให้แดชบอร์ดนักเรียนและผู้ปกครองแสดงภาคเรียนปัจจุบัน กรุณาระบุวันเปิด–ปิดภาคเรียนตามปฏิทินจริงทั้งสองช่อง และกดบันทึกการตั้งค่าโรงเรียน</p>');
 s=s.replace("  document.getElementById('schoolSettingsReload')?.addEventListener('click',()=>safeRun(load));",
  "  document.getElementById('schoolSettingsReload')?.addEventListener('click',()=>safeRun(load));\n  document.getElementById('rdCurrentSemesterEdit')?.addEventListener('click',()=>{\n   const field=document.getElementById('schoolSetting_academic_year');\n   field?.scrollIntoView({behavior:'smooth',block:'center'});field?.focus({preventScroll:true});\n  });");
 return s+'\n/* '+CURRENT_MARK+' */\n';
}
const MANAGEMENT_MARK='RD_CARE_SEMESTER_MANAGEMENT_V3';
function patchManage(original){
 let s=String(original);
 if(s.includes(MANAGEMENT_MARK))return s;
 const stateNeedle='let current=null,history=[],busy=false,semesters=[],semesterHistoryReady=false;';
 const deleteButton=String.raw`<button type="button" class="button secondary" data-semester-remove="'+i+'">ลบช่วงภาคเรียน</button>`;
 const handlerNeedle="  document.querySelectorAll('[data-semester-remove]').forEach(button=>button.addEventListener('click',()=>{";
 const recordNeedle='const updated=[...semesters,{academic_year:Number(x.academic_year),semester:Number(x.semester),start:x.start,end:x.end}];';
 const toastNeedle="toast('เพิ่มภาคเรียนย้อนหลังแล้ว');await load();";
 const loadNeedle='  semesters=Array.isArray(termData?.history)?termData.history:[];';
 const anchors=[stateNeedle,deleteButton,handlerNeedle,recordNeedle,toastNeedle,loadNeedle];
 if(anchors.some(needle=>s.split(needle).length!==2))return s;
 s=s.replace(stateNeedle,'let current=null,history=[],busy=false,semesters=[],semesterHistoryReady=false,semesterEditingIndex=null;');
 s=s.replace('📚 กำหนดช่วงวันที่ของภาคเรียนย้อนหลัง','📚 จัดการปีการศึกษาและภาคเรียน (รวมแผนล่วงหน้า)');
 s=s.replace(' function semesterHistoryMarkup(){',
  " function semesterHistoryMarkup(){\n  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(p=>[p.type,p.value]));\n  const todayTerm=parts.year+'-'+parts.month+'-'+parts.day;");
 s=s.replace('ใช้แสดงสถิติของนักเรียนแยกตามภาคเรียน • ช่วงวันที่ต้องตรงตามปฏิทินโรงเรียนจริง ไม่แก้ประวัติข้อมูลเดิม',
  'เพิ่มหรือแก้ไขปีการศึกษาและภาคเรียนล่วงหน้าได้ โดยระบุวันเปิด–ปิดจริง แผนล่วงหน้าจะไม่เปลี่ยนภาคเรียนปัจจุบัน');
 const yearIntro='   <form id="rdSemesterHistoryForm" class="stack">';
 s=s.replace(yearIntro,
  '   <p class="muted">ปีการศึกษาที่มีข้อมูล: ${[...new Set([current.academic_year,...semesters.map(item=>item.academic_year)])].sort((a,b)=>b-a).join(\' • \')}</p>\n'+yearIntro);
 s=s.replace('>เพิ่มภาคเรียนย้อนหลัง</button>',
  '>เพิ่มภาคเรียน (รวมแผนล่วงหน้า)</button> <button type="button" class="button secondary" id="rdSemesterEditCancel">ยกเลิกแก้ไข</button>');
 s=s.replace(deleteButton,String.raw`<button type="button" class="button secondary" data-semester-edit="'+i+'">แก้ไข</button> <button type="button" class="button secondary" data-semester-activate="'+i+'">ตั้งเป็นภาคเรียนปัจจุบัน</button> `+deleteButton);
 s=s.replace("data-semester-activate=\"'+i+'\">",
  "data-semester-activate=\"'+i+'\" '+(x.start>todayTerm?'disabled title=\"ภาคเรียนนี้ยังไม่เริ่ม\"':'')+'>");
 s=s.replace("<button type=\"button\" class=\"button secondary\" data-semester-edit=\"'+i+'\">",
  "<small>'+((x.start>todayTerm)?'วางแผนไว้':(x.end<todayTerm)?'สิ้นสุดแล้ว':'อยู่ในช่วงภาคเรียน')+'</small> <button type=\"button\" class=\"button secondary\" data-semester-edit=\"'+i+'\">");
 s=s.replace(recordNeedle,
  'const record={academic_year:Number(x.academic_year),semester:Number(x.semester),start:x.start,end:x.end};\n'+
  '    const updated=semesterEditingIndex===null?[...semesters,record]:semesters.map((row,i)=>i===semesterEditingIndex?record:row);');
 s=s.replace(toastNeedle,"toast(semesterEditingIndex===null?'เพิ่มภาคเรียนเรียบร้อย':'แก้ไขภาคเรียนเรียบร้อย');await load();");
 s=s.replace(loadNeedle,loadNeedle+'\n  semesterEditingIndex=null;');
 s=s.replace(handlerNeedle,`
  document.getElementById('rdSemesterEditCancel')?.addEventListener('click',()=>{
   semesterEditingIndex=null;
   const form=document.getElementById('rdSemesterHistoryForm');
   form?.reset();
   const submit=form?.querySelector('button[type="submit"]');
   if(submit)submit.textContent='เพิ่มภาคเรียน (รวมแผนล่วงหน้า)';
  });
  document.querySelectorAll('[data-semester-edit]').forEach(button=>button.addEventListener('click',()=>{
   const i=Number(button.dataset.semesterEdit),record=semesters[i];
   if(!semesterHistoryReady||!record)return;
   semesterEditingIndex=i;
   const form=document.getElementById('rdSemesterHistoryForm');
   if(!form)return;
   for(const [name,value] of Object.entries({academic_year:record.academic_year,
    semester:record.semester,start:record.start,end:record.end})){
    const control=form.elements.namedItem(name);
    if(control)control.value=String(value);
   }
   const submit=form.querySelector('button[type="submit"]');
   if(submit)submit.textContent='บันทึกการแก้ไขภาคเรียน';
   form.scrollIntoView({behavior:'smooth',block:'center'});
  }));
  document.querySelectorAll('[data-semester-activate]').forEach(button=>button.addEventListener('click',()=>{
   const i=Number(button.dataset.semesterActivate),record=semesters[i];
   if(!semesterHistoryReady||!record)return;
   const label='ภาคเรียนที่ '+record.semester+' / '+record.academic_year;
   if(!window.confirm('ยืนยันกำหนด '+label+' เป็นภาคเรียนปัจจุบัน? ระบบจะเปลี่ยนช่วงวันที่สรุปหน้าแรกของนักเรียนและผู้ปกครองทันที หากวันนี้อยู่นอกช่วงภาคเรียนจะยังไม่มีสรุปภาคเรียนปัจจุบัน'))return;
   safeRun(async()=>{
    await api('/api/admin/semester-history/activate',{method:'POST',
     body:{academic_year:record.academic_year,semester:record.semester}});
    toast('กำหนด '+label+' เป็นภาคเรียนปัจจุบันแล้ว');
    await load();
   });
  }));
`+handlerNeedle);
 // Keep the new actions in the existing school-settings console.
 return s+'\n/* '+MANAGEMENT_MARK+' */\n';
}
const FALLBACK_MARK='RD_CARE_SEMESTER_ADMIN_FALLBACK_V1';
function rdManageSemesterFallback(api,mount,safeRun,toast){
 const upstream=mount;
 let revision=0;
 const safe=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const date=v=>v?String(v).slice(0,10):'ยังไม่กำหนด';
 const startYear=()=>Number(new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Bangkok',year:'numeric'}).format(new Date()))+543;
 let old=[],active=null,editing=null,busy=false;
 function warn(message){if(typeof toast==='function')toast(message,true)}
 async function view(card,stamp){
  card.innerHTML='<h3>📚 จัดการปีการศึกษาและภาคเรียน</h3><p role="status" class="muted">กำลังโหลดรายการภาคเรียน…</p>';
  try{
   const [settings,history]=await Promise.all([api('/api/admin/school-settings'),api('/api/admin/semester-history')]);
   if(stamp!==revision||!card.isConnected)return;
   active=settings.settings||null;
   old=Array.isArray(history.history)?history.history:[];
   const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(p=>[p.type,p.value]));
   const t=parts.year+'-'+parts.month+'-'+parts.day;
   const valid=!!active?.semester_start_date&&!!active?.semester_end_date;
   const status=!valid?'ยังไม่กำหนดวันเปิด–ปิดภาคเรียน':t<active.semester_start_date?'ยังไม่ถึงวันเปิดภาคเรียน':t>active.semester_end_date?'ภาคเรียนที่กำหนดสิ้นสุดแล้ว':'กำลังใช้งาน';
   const years=[...new Set([active?.academic_year,...old.map(x=>x.academic_year)].filter(Boolean))].sort((a,b)=>b-a);
   const buttons=old.map((r,i)=>'<tr><td>'+safe(r.academic_year)+'</td><td>'+safe(r.semester)+'</td><td>'+safe(date(r.start))+' – '+safe(date(r.end))+'</td><td><small>'+((r.start>t)?'วางแผนไว้':(r.end<t)?'สิ้นสุดแล้ว':'อยู่ในช่วงภาคเรียน')+'</small> <button type="button" class="button secondary" data-rd-term-edit="'+i+'">แก้ไข</button> <button type="button" class="button secondary" data-rd-term-activate="'+i+'" '+(r.start>t?'disabled title="ภาคเรียนยังไม่เริ่ม"':'')+'>ตั้งเป็นปัจจุบัน</button> <button type="button" class="button secondary" data-rd-term-delete="'+i+'">นำออก</button></td></tr>').join('');
   card.innerHTML='<h3>📚 จัดการปีการศึกษาและภาคเรียน</h3>'+
    '<p class="muted">ปีการศึกษาที่มีข้อมูล: '+safe(years.join(' • ')||'ยังไม่มี')+'</p>'+
    '<p role="status"><strong>ภาคเรียนปัจจุบัน: '+safe(active?'ภาคเรียนที่ '+active.semester+' / '+active.academic_year:'ยังไม่ตั้งค่า')+'</strong> — '+safe(status)+'</p>'+
    '<p class="muted">วันเปิด–ปิด: '+safe(date(active?.semester_start_date))+' – '+safe(date(active?.semester_end_date))+'</p>'+
    '<p class="muted">ข้อมูลหน้าแรกนักเรียนและผู้ปกครองจะแสดงจากวันเปิดภาคเรียนถึงวันนี้โดยอัตโนมัติ เมื่อวันปัจจุบันอยู่ในช่วงที่กำหนด</p>'+
    '<button type="button" class="button secondary" data-rd-term-current>แก้ไขปี/ภาคเรียนปัจจุบัน</button>'+
    '<h4>ภาคเรียนที่บันทึกไว้ (ย้อนหลังและล่วงหน้า)</h4>'+
    '<div class="table-wrap"><table class="table"><thead><tr><th>ปีการศึกษา</th><th>ภาคเรียน</th><th>ช่วงวันที่</th><th>จัดการ</th></tr></thead><tbody>'+
    (buttons||'<tr><td colspan="4">ยังไม่มีรายการย้อนหลัง</td></tr>')+'</tbody></table></div>'+
    '<form class="stack" data-rd-term-form><h4 data-rd-term-heading>เพิ่มภาคเรียน (รวมแผนล่วงหน้า)</h4>'+
    '<div class="rd-school-settings-grid">'+
    '<div class="field"><label>ปีการศึกษา (พ.ศ.)<input name="academic_year" type="number" min="2500" max="2700" value="'+safe(active?.academic_year||startYear())+'" required></label></div>'+
    '<div class="field"><label>ภาคเรียน<select name="semester"><option value="1">ภาคเรียนที่ 1</option><option value="2">ภาคเรียนที่ 2</option></select></label></div>'+
    '<div class="field"><label>วันเปิดภาคเรียน<input name="start" type="date" required></label></div>'+
    '<div class="field"><label>วันสิ้นสุดภาคเรียน<input name="end" type="date" required></label></div>'+
    '</div><button type="submit" class="button" data-rd-term-submit>เพิ่มภาคเรียน</button> <button type="button" class="button secondary" data-rd-term-cancel>ยกเลิกแก้ไข</button></form>'+
    '<p class="muted">บันทึกภาคเรียนล่วงหน้าได้ โดยยังไม่เปลี่ยนภาคเรียนปัจจุบัน ประวัติเช็กชื่อ คะแนน หรือการแจ้งเตือน Push</p>';
   const form=card.querySelector('[data-rd-term-form]');
   function reset(){editing=null;form.reset();card.querySelector('[data-rd-term-heading]').textContent='เพิ่มภาคเรียน (รวมแผนล่วงหน้า)';card.querySelector('[data-rd-term-submit]').textContent='เพิ่มภาคเรียน'}
   card.querySelector('[data-rd-term-cancel]')?.addEventListener('click',reset);
   card.querySelector('[data-rd-term-current]')?.addEventListener('click',()=>{
    const field=document.getElementById('schoolSetting_academic_year');
    if(field){field.scrollIntoView({behavior:'smooth',block:'center'});field.focus({preventScroll:true})}
    else warn('กรุณาใช้แบบฟอร์มตั้งค่าระบบโรงเรียนเพื่อแก้ไขภาคเรียนปัจจุบัน');
   });
   card.querySelectorAll('[data-rd-term-edit]').forEach(button=>button.addEventListener('click',()=>{
    const i=Number(button.dataset.rdTermEdit),record=old[i];if(!record)return;
    editing=i;for(const [k,v] of Object.entries({academic_year:record.academic_year,semester:record.semester,start:record.start,end:record.end})){
     const input=form.elements.namedItem(k);if(input)input.value=String(v);
    }
    card.querySelector('[data-rd-term-heading]').textContent='แก้ไขภาคเรียนย้อนหลัง';
    card.querySelector('[data-rd-term-submit]').textContent='บันทึกการแก้ไข';
    form.scrollIntoView({behavior:'smooth',block:'center'});
   }));
   async function saveHistory(rows){
    await api('/api/admin/semester-history',{method:'POST',body:{history:rows}});
    const reload=document.getElementById('schoolSettingsReload');
    if(reload)reload.click();else await view(card,revision);
   }
   form.addEventListener('submit',event=>{
    event.preventDefault();if(busy)return;
    const r=Object.fromEntries(new FormData(form)),row={academic_year:Number(r.academic_year),semester:Number(r.semester),start:r.start,end:r.end};
    if(row.start>row.end){warn('วันสิ้นสุดภาคเรียนต้องไม่ก่อนวันเปิดภาคเรียน');return}
    safeRun(async()=>{
     if(busy)return;busy=true;
     try{await saveHistory(editing===null?[...old,row]:old.map((x,i)=>editing===i?row:x));
      toast(editing===null?'เพิ่มภาคเรียนเรียบร้อย':'แก้ไขภาคเรียนเรียบร้อย');}
     finally{busy=false}
    });
   });
   card.querySelectorAll('[data-rd-term-activate]').forEach(button=>button.addEventListener('click',()=>{
    const r=old[Number(button.dataset.rdTermActivate)];
    if(!r||!window.confirm('ยืนยันตั้งภาคเรียนที่ '+r.semester+' / '+r.academic_year+' เป็นภาคเรียนปัจจุบัน?'))return;
    safeRun(async()=>{if(busy)return;busy=true;try{
     await api('/api/admin/semester-history/activate',{method:'POST',body:{academic_year:r.academic_year,semester:r.semester}});
     toast('ตั้งภาคเรียนปัจจุบันสำเร็จ');
     const reload=document.getElementById('schoolSettingsReload');
     if(reload)reload.click();else await view(card,revision);
    }finally{busy=false}});
   }));
   card.querySelectorAll('[data-rd-term-delete]').forEach(button=>button.addEventListener('click',()=>{
    const i=Number(button.dataset.rdTermDelete);
    if(!old[i]||!window.confirm('นำภาคเรียนนี้ออกจากตัวกรองย้อนหลัง? การเช็กชื่อและคะแนนจะไม่ถูกลบ'))return;
    safeRun(async()=>{if(busy)return;busy=true;try{await saveHistory(old.filter((_,j)=>i!==j));toast('นำภาคเรียนออกจากตัวกรองแล้ว')}finally{busy=false}});
   }));
  }catch{
   if(stamp===revision&&card.isConnected)
    card.innerHTML='<h3>📚 จัดการปีการศึกษาและภาคเรียน</h3><p role="alert">ยังไม่สามารถโหลดการตั้งค่าภาคเรียนได้ โปรดตรวจสิทธิ์ผู้ดูแลระบบและลองเข้าเมนูอีกครั้ง</p>';
  }
 }
 return function rdTermMount(html){
  upstream(html);
  const root=document.querySelector('.rd-school-settings')||
   document.getElementById('schoolSettingsForm')?.parentElement;
  if(!root)return;
  const card=document.createElement('section');
  card.className='card stack rd-care-semester-manager';
  card.setAttribute('aria-label','จัดการปีการศึกษาและภาคเรียน');
  const form=root.querySelector('#schoolSettingsForm');
  root.insertBefore(card,form||root.firstChild);
  void view(card,++revision);
 };
}
function patchFallback(original){
 const s=String(original);
 if(s.includes(MANAGEMENT_MARK)||s.includes(FALLBACK_MARK))return s;
 const entry=/export\s+function\s+createSchoolSettings\s*\(\s*\{[^}]*\}\s*\)\s*\{/;
 const signature=s.match(entry)?.[0];
 if(!signature||!['api','mount','safeRun','toast'].every(k=>new RegExp('\\b'+k+'\\b').test(signature)))return s;
 return s.replace(entry,m=>m+'\n mount=rdManageSemesterFallback(api,mount,safeRun,toast);')+
  '\n'+rdManageSemesterFallback.toString()+'\n/* '+FALLBACK_MARK+' */\n/* '+MANAGEMENT_MARK+' */\n';
}
function patchFull(original){
 if(String(original).includes(MANAGEMENT_MARK)||String(original).includes(FALLBACK_MARK))return original;
 const base=patch(original);
 const candidate=patchManage(patchCurrent(base));
 return candidate.includes(MANAGEMENT_MARK)?candidate:patchFallback(original);
}
module.exports={patch:patchFull,MARK,CURRENT_MARK,MANAGEMENT_MARK,FALLBACK_MARK,patchCurrent,patchManage,patchFallback};


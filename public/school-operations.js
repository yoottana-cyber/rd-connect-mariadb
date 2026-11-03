'use strict';
// Phase 2B/C: UI for administrator/affairs and grade-head reports; server always enforces rights.
(()=>{
 const E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const store={day:null,grade:null,settings:null,dayoffs:[]};
 const field=(name,input)=>`<label class="field">${E(name)}${input}</label>`;
 const form=(type,body)=>`<form class="toolbar" data-form="ops:${type}">${body}<button type="submit" class="btn">บันทึก</button></form>`;
 const grid=(headers,lines)=>`<div class="table-wrap"><table class="table"><thead><tr>${headers.map(h=>`<th>${E(h)}</th>`).join('')}</tr></thead><tbody>${lines.join('')||`<tr><td colspan="${headers.length}">ยังไม่มีรายการ</td></tr>`}</tbody></table></div>`;
 const selectGrade=(all,u)=>all?[1,2,3,4,5,6]:(u.head_grades||[]);
 async function gradeReport(ctx){
  const user=ctx.state.me,permitted=selectGrade(user.role==='admin'||user.role==='affairs'||user.affairs_duty,user);
  if(!permitted.length)throw Error('ไม่มีสิทธิ์หัวหน้าระดับ');
  if(!permitted.includes(store.grade))store.grade=permitted[0];
  const day=store.day||ctx.state.date;
  const data=await ctx.API('/api/grade-head/attendance?'+new URLSearchParams({date:day,grade:String(store.grade)}));
  const students=data.items.reduce((sum,x)=>sum+x.total,0),done=data.items.reduce((sum,x)=>sum+x.checked,0);
  const toolbar=form('grade-filter',field('ชั้น',`<select name="grade">${permitted.map(g=>`<option value="${g}" ${g===store.grade?'selected':''}>ม.${g}</option>`).join('')}</select>`)+field('วันที่',`<input type="date" name="date" value="${E(day)}">`));
  const table=grid(['ห้องเรียน','นักเรียน','เช็คชื่อแล้ว','ยังไม่เช็ค','มา','ขาด','ลา','สาย'],data.items.map(x=>`<tr>${[x.label,x.total,x.checked,Math.max(0,x.total-x.checked),x.present,x.absent,x.leave,x.late].map(v=>`<td>${E(v)}</td>`).join('')}</tr>`));
  ctx.shell(`<section class="section"><h2>รายงานหัวหน้าระดับ ม.${E(store.grade)}</h2>${toolbar}<div class="cards"><div class="metric"><span>นักเรียน</span><strong>${students}</strong></div><div class="metric"><span>เช็คชื่อแล้ว</span><strong>${done}</strong></div><div class="metric"><span>ยังไม่เช็ค</span><strong>${Math.max(0,students-done)}</strong></div></div>${table}<p class="hint">รายงานเป็นยอดรวม ไม่มีรายชื่อนักเรียน และจำกัดเฉพาะระดับที่ได้รับมอบหมาย</p></section>`);
 }
 async function attendanceMonitor(ctx){
  if(!['admin','affairs'].includes(ctx.state.me.role)&&!ctx.state.me.affairs_duty)throw Error('ไม่มีสิทธิ์ฝ่ายกิจการ');
  const day=store.day||ctx.state.date;const [data,settings,days]=await Promise.all([
   ctx.API('/api/affairs/attendance-monitor?date='+encodeURIComponent(day)),
   ctx.API('/api/affairs/reminder-settings'),ctx.API('/api/affairs/non-attendance-days')]);
  store.settings=settings;store.dayoffs=days.items;
  const incomplete=data.items.filter(r=>r.pending>0);const pending=incomplete.reduce((s,r)=>s+r.pending,0);
  const lines=data.items.map(r=>{const remind=r.pending>0&&r.advisors>0&&!r.manual_sent&&day===ctx.state.date;
   const label=r.manual_sent?'แจ้งแล้ว':r.pending===0?'ครบแล้ว':r.advisors===0?'ไม่มีครูที่ปรึกษา':day!==ctx.state.date?'เฉพาะวันนี้':'ยังไม่แจ้ง';
   return `<tr><td>${E(r.label)}</td><td>${E(r.total)}</td><td>${E(r.checked)}</td><td>${E(r.pending)}</td><td>${E(r.advisors)}</td><td>${r.auto_sent?'ส่งอัตโนมัติแล้ว':E(label)}</td><td>${remind?`<button class="btn small" data-action="ops:remind:${E(r.id)}">แจ้งเตือน</button>`:'-'}</td></tr>`});
  const toolbar=form('monitor-filter',field('วันที่',`<input type="date" name="date" value="${E(day)}">`));
  const settingsForm=`<form class="form-grid narrow" data-form="ops:reminder-settings"><label class="check-row"><input type="checkbox" name="enabled" ${settings.enabled?'checked':''}> เปิดตรวจอัตโนมัติ (ต้องตั้ง Cron บน DirectAdmin เพิ่ม)</label>${field('เวลา',`<input type="time" name="time" value="${E(settings.time)}" required>`)}<fieldset><legend>วันที่ตรวจอัตโนมัติ</legend>${[1,2,3,4,5,6,7].map(x=>`<label class="check-row"><input type="checkbox" name="weekdays" value="${x}" ${settings.weekdays.includes(x)?'checked':''}> ${['','จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์','อาทิตย์'][x]}</label>`).join('')}</fieldset><button type="submit" class="btn">บันทึกเวลาและวัน</button></form>`;
  const dayoffForm=form('dayoff',field('วันที่ไม่ต้องตรวจ',`<input type="date" name="date" value="${E(day)}" required>`)+field('เหตุผล',`<input name="reason" type="text" maxlength="180" placeholder="วันหยุดพิเศษ" required>`));
  const hols=grid(['วันที่','เหตุผล','จัดการ'],days.items.map(x=>`<tr><td>${E(String(x.school_date).slice(0,10))}</td><td>${E(x.reason)}</td><td><button class="btn small ghost" data-action="ops:dayoff-remove:${E(String(x.school_date).slice(0,10))}">ลบ</button></td></tr>`));
  ctx.shell(`<section class="section"><h2>ติดตามการเช็คชื่อรายวัน</h2>${toolbar}<div class="cards"><div class="metric"><span>ห้องที่ยังไม่ครบ</span><strong>${incomplete.length}</strong></div><div class="metric"><span>นักเรียนที่ยังไม่เช็ค</span><strong>${pending}</strong></div><div class="metric"><span>ห้องทั้งหมด</span><strong>${data.items.length}</strong></div></div>${grid(['ห้อง','นักเรียน','บันทึกแล้ว','ยังไม่เช็ค','ครูที่ปรึกษา','สถานะ','แจ้งเตือน'],lines)}<p class="hint">ปุ่มแจ้งเตือนนำรายการเข้าคิว Push เท่านั้น ไม่ยืนยันว่าปลายทางได้รับแล้ว; กดซ้ำจะไม่สร้างรายการซ้ำในวันเดียวกัน</p></section><section class="section"><h2>ตรวจอัตโนมัติ</h2>${settingsForm}<p class="hint">ค่าเริ่มต้นปิดอยู่ การบันทึกเวลาเพียงอย่างเดียวไม่เปิด Cron อัตโนมัติ</p></section><section class="section"><h2>วันหยุดพิเศษ</h2>${dayoffForm}${hols}</section>`);
 }
 async function submit(ctx,f){const k=f.dataset.form.slice(4);const values=Object.fromEntries(new FormData(f).entries());
  if(k==='grade-filter'){store.grade=Number(values.grade);store.day=values.date;return ctx.render()}
  if(k==='monitor-filter'){store.day=values.date;return ctx.render()}
  if(k==='reminder-settings'){
   const weekdays=new FormData(f).getAll('weekdays').map(Number);
   await ctx.API('/api/affairs/reminder-settings',{method:'POST',body:{enabled:Boolean(values.enabled),time:values.time,weekdays}});
   ctx.notify('บันทึกการตั้งค่าแล้ว');return ctx.render();
  }
  if(k==='dayoff'){await ctx.API('/api/affairs/non-attendance-days',{method:'POST',body:{date:values.date,reason:values.reason,remove:false}});ctx.notify('บันทึกวันหยุดแล้ว');return ctx.render()}
 }
 async function action(ctx,action){const parts=action.split(':');if(parts[1]==='remind'){
  if(!confirm('ยืนยันเข้าคิวแจ้งเตือนครูที่ปรึกษาห้องนี้?'))return;
  const result=await ctx.API('/api/affairs/attendance-remind',{method:'POST',body:{classroom_id:parts[2],date:store.day||ctx.state.date}});
  ctx.notify(result.queued?`เข้าคิว ${result.queued} บัญชี`:`ไม่ได้เข้าคิว: ${result.reason}`);return ctx.render();
 }
 if(parts[1]==='dayoff-remove'){
  if(!confirm('ลบวันหยุดที่เลือก?'))return;
  await ctx.API('/api/affairs/non-attendance-days',{method:'POST',body:{date:parts[2],remove:true}});
  ctx.notify('ลบวันหยุดแล้ว');return ctx.render();
 }}
 window.RDSchoolOps={gradeReport,attendanceMonitor,submit,action};
})();

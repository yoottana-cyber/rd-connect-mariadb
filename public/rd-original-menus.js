'use strict';
/*
 * RD CONNECT original menu markup for the MariaDB API.
 * Built from the actual old UI shapes: "card stack", "field", "row between",
 * "student"/"pills", "daily-class-overview", "teaching-note-card", etc.
 * No fake data and no legacy D1 network calls. Client display is not an ACL.
 */
(()=>{
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'" :'&#39;'}[c]));
 const days=['','จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์','อาทิตย์'];
 const dailyNames={present:'มา',absent:'ขาด',leave:'ลา',late:'สาย'};
 const periodNames={present:'มา',absent:'หนีเรียน',leave:'ลา'};
 const blank=label=>'<div class="empty">'+esc(label)+'</div>';
 const btn=(label,action,cls='secondary')=>'<button type="button" class="button '+cls+'" data-action="'+esc(action)+'">'+esc(label)+'</button>';
 const displayDay=(day)=>{if(!day)return '';try{return new Date(String(day).slice(0,10)+'T00:00:00Z').toLocaleDateString('th-TH',{year:'numeric',month:'short',day:'numeric',timeZone:'UTC'})}catch{return esc(day)}};
 function filterRoom(rooms,id){return (rooms||[]).map(x=>'<option value="'+esc(x.id)+'" '+(String(id)===String(x.id)?'selected':'')+'>'+esc(x.label)+'</option>').join('')}
 function attendanceRoster(items,period=false){
  const labels=period?periodNames:dailyNames,options=Object.entries(labels);
  return (items||[]).map(x=>{
   const studentId=String(x.student_id),status=x.status||'present';
   const daily=x.daily_status||'unrecorded';
   return '<div class="student" data-id="'+esc(studentId)+'"><div class="student-identity">'+
    '<div class="student-name">'+esc(x.roll_no)+'. '+esc(x.full_name)+'</div>'+
    '<div class="student-sub">รหัส '+esc(x.student_no||'—')+'</div>'+
    (period?'<span class="daily-student-badge daily-ref-'+(Object.hasOwn(dailyNames,daily)?daily:'unrecorded')+'">'+
     'รายวัน: '+esc(dailyNames[daily]||'ยังไม่บันทึก')+'</span>':'')+
    '</div><div class="pills" role="group" aria-label="สถานะของ '+esc(x.full_name)+'">'+
    options.map(([value,label])=>'<button type="button" class="pill '+(status===value?value:'')+'" data-attendance-pick="'+esc(studentId)+':'+value+
     '" data-status-option="'+value+'" aria-pressed="'+(status===value)+'">'+esc(label)+'</button>').join('')+
    '<label class="rd-original-screen-reader-only">สถานะนักเรียน '+esc(x.full_name)+
    '<select class="status rd-original-status-select" data-student="'+esc(studentId)+'" aria-label="สถานะของ '+esc(x.full_name)+'">'+
     options.map(([value,label])=>'<option value="'+value+'" '+(status===value?'selected':'')+'>'+esc(label)+'</option>').join('')+
    '</select></label></div></div>';
  }).join('');
 }
 function attendanceSummary(items,period){
  const categories=period?periodNames:dailyNames;
  const total=items.length,counts={};
  for(const x of items)counts[x.status||'present']=(counts[x.status||'present']||0)+1;
  return Object.entries(categories).map(([key,label])=>label+' '+(counts[key]||0)).join(' • ')+' • ทั้งหมด '+total+' คน';
 }
 function daily(ctx,items){
  const state=ctx.state,room=state.rooms.find(x=>String(x.id)===String(state.roomId));
  const date=esc(state.date);
  const filters='<div class="row"><label class="field smallbox">ห้องที่รับผิดชอบ'+
   '<select id="room">'+filterRoom(state.rooms,state.roomId)+'</select></label>'+
   '<label class="field smallbox">วันที่<input id="date" type="date" value="'+date+'" required></label>'+
   btn('แสดงข้อมูล','reload','secondary')+'</div>';
  const body='<section class="stack rd-original-menu-page rd-original-attendance-menu">'+
   '<div><h2>📅 เช็กชื่อรายวัน</h2><p class="muted">สำหรับครูที่ปรึกษา • เช็กชื่อห้องที่รับผิดชอบ</p></div>'+
   '<div class="card stack">'+filters+'</div>'+
   '<div class="card stack"><div class="row between"><div>'+
   '<h3>รายชื่อนักเรียน ('+items.length+' คน)'+(room?' • '+esc(room.label):'')+'</h3>'+
   '<span class="muted" id="counts">'+esc(attendanceSummary(items,false))+'</span></div>'+
   btn('เลือกมาทั้งหมด','all-present','ghost')+'</div>'+
   (items.length?'<div class="attendance-list">'+attendanceRoster(items,false)+'</div>':blank('ไม่มีนักเรียนในห้องที่เลือก'))+
   '<div id="attendanceDraftNotice" class="rd-attendance-draft-notice">ตรวจสอบข้อมูลก่อนกดยืนยันเพื่อบันทึก</div>'+
   '<p class="muted">บันทึกซ้ำจะอัปเดตสถานะล่าสุด หากเปลี่ยนเป็นขาดหรือสาย ระบบจะเข้าคิวแจ้งเตือนตามสิทธิ์ที่อนุญาต</p>'+
   '<button type="button" class="button full" data-action="save-daily" '+(!items.length?'disabled':'')+'>✓ ยืนยันและบันทึกทั้งห้อง</button>'+
   '</div></section>';
  ctx.shell(body);
 }
 function dailyReference(items,date){
  const names={present:'มา',absent:'ขาด',leave:'ลา',late:'สาย',unrecorded:'ยังไม่บันทึก'};
  const counts={present:0,absent:0,leave:0,late:0,unrecorded:0};
  for(const x of items)counts[x.daily_status&&Object.hasOwn(counts,x.daily_status)?x.daily_status:'unrecorded']++;
  const focus=items.filter(x=>['absent','leave'].includes(x.daily_status));
  return '<section class="daily-class-overview" aria-label="สถานะเช็กชื่อรายวันจากครูที่ปรึกษา">'+
   '<div class="daily-overview-heading"><div><h3>📋 เช็กชื่อรายวันของห้อง • '+displayDay(date)+'</h3>'+
   '<p>ข้อมูลจากครูที่ปรึกษา ใช้ดูประกอบการเช็กชื่อรายคาบเท่านั้น ไม่ปรับสถานะรายคาบอัตโนมัติ</p></div>'+
   '<span class="daily-reference-readonly">ดูข้อมูลอย่างเดียว</span></div>'+
   '<div class="daily-overview-stats">'+[
    ['present','✅'],['absent','🔴'],['leave','🔵'],['late','🟠'],['unrecorded','⚪']
   ].map(([key,icon])=>'<div class="daily-overview-stat daily-ref-'+key+'"><span aria-hidden="true">'+icon+'</span>'+
    '<strong>'+counts[key]+'</strong><small>'+names[key]+'</small></div>').join('')+'</div>'+
   (focus.length?'<div class="daily-watch"><strong>ควรตรวจสอบก่อนเช็กชื่อรายคาบ ('+focus.length+' คน)</strong>'+
    '<div class="daily-watch-students">'+focus.map(x=>'<span class="daily-watch-person daily-ref-'+x.daily_status+'">'+
     esc(x.roll_no)+'. '+esc(x.full_name)+' — '+names[x.daily_status]+'</span>').join('')+'</div></div>':
    '<p class="daily-watch-empty">ยังไม่มีนักเรียนที่ถูกบันทึกว่า “ขาด” หรือ “ลา” ในข้อมูลรายวันของวันที่เลือก</p>')+
   '<p class="daily-reference-hint">ข้อมูลรายวันไม่ได้ยืนยันการเข้าเรียนทุกคาบ</p></section>';
 }
 function period(ctx,students,timetable){
  const state=ctx.state,chosen=state.timetableId;
  const slotOptions=timetable.map(x=>'<option value="'+esc(x.id)+'" '+(String(chosen)===String(x.id)?'selected':'')+'>'+
   'คาบ '+esc(x.period_start)+(Number(x.period_end)>Number(x.period_start)?'-'+esc(x.period_end):'')+
   ' • '+esc(x.classroom_label)+' • '+esc(x.subject_code||'')+
   (x.subject_code?' / ':'')+esc(x.subject)+'</option>').join('');
  const select='<div class="row"><label class="field smallbox">วันที่สอน<input id="date" type="date" value="'+esc(state.date)+'"></label>'+
   '<label class="field smallbox">รายวิชาและคาบเรียน<select id="lesson">'+slotOptions+'</select></label>'+
   btn('แสดงข้อมูล','reload','secondary')+'</div>';
  const body='<section class="stack rd-original-menu-page rd-original-attendance-menu">'+
   '<div><h2>✅ เช็กชื่อรายคาบ</h2><p class="muted">สำหรับครูผู้สอน • เลือกวิชาจากตารางสอนของตนเองได้ แม้จะไม่ใช่ครูที่ปรึกษาของห้อง</p></div>'+
   '<div class="card stack">'+select+btn('📚 จัดการตารางสอนของฉัน','nav-timetable','ghost')+'</div>'+
   '<div class="card stack">'+dailyReference(students,state.date)+
   '<p class="warn">🚨 เมื่อบันทึก “หนีเรียน” ในวันที่ไม่ได้ขาดรายวัน ระบบจะบันทึกเหตุการณ์หนีเรียนตามเกณฑ์และแจ้งเตือนผู้รับที่ได้รับสิทธิ์</p>'+
   '<div class="row between"><div><h3>รายชื่อนักเรียน ('+students.length+' คน)</h3>'+
   '<span class="muted" id="counts">'+esc(attendanceSummary(students,true))+'</span></div>'+
   btn('เลือกมาทั้งหมด','all-present','ghost')+'</div>'+
   (students.length?'<div class="attendance-list">'+attendanceRoster(students,true)+'</div>':blank('ยังไม่มีรายชื่อในตารางสอนที่เลือก'))+
   '<div class="rd-attendance-draft-notice" id="attendanceDraftNotice">ตรวจสอบข้อมูลก่อนกดยืนยันเพื่อบันทึก</div>'+
   '<button type="button" class="button full" data-action="save-period" '+(!students.length?'disabled':'')+'>✓ ยืนยันและบันทึกทั้งห้อง</button>'+
   '</div></section>';
  ctx.shell(body);
 }
 function timetable(ctx,items){
  const state=ctx.state;
  const slots=['จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์','อาทิตย์'];
  const thead='<tr><th>วัน</th><th>คาบ</th><th>วิชา</th><th>ห้อง</th><th>ครูผู้สอน</th><th>จัดการ</th></tr>';
  const tbody=items.map(x=>'<tr><td>'+esc(days[Number(x.day_of_week)]||'—')+'</td>'+
   '<td>'+esc(x.period_start)+(x.period_end!==x.period_start?'–'+esc(x.period_end):'')+'</td>'+
   '<td><strong>'+esc(x.subject)+'</strong><div class="muted">'+esc(x.subject_code||'')+'</div></td>'+
   '<td>'+esc(x.classroom_label)+'</td><td>'+esc(x.teacher_name||'')+'</td>'+
   '<td>'+btn('แก้ไข','edit-timetable:'+x.id,'secondary')+' '+btn('ยกเลิก','archive-timetable:'+x.id,'ghost')+'</td></tr>').join('');
  const form='<form data-form="timetable" class="stack"><input type="hidden" name="id" value="">'+
   '<div class="grid two">'+
   '<label class="field">ห้องเรียน<select name="classroom_id">'+filterRoom(state.rooms,state.roomId)+'</select></label>'+
   '<label class="field">วันสอน<select name="day_of_week">'+slots.map((d,i)=>'<option value="'+(i+1)+'">'+d+'</option>').join('')+'</select></label>'+
   '<label class="field">คาบเริ่ม<input name="period_start" type="number" min="1" max="10" value="1"></label>'+
   '<label class="field">คาบสิ้นสุด<input name="period_end" type="number" min="1" max="10" value="1"></label>'+
   '<label class="field">รหัสวิชา<input name="subject_code" placeholder="ว10101"></label>'+
   '<label class="field">ชื่อวิชา<input name="subject" placeholder="วิทยาศาสตร์" required></label>'+
   (state.me.role==='admin'?'<label class="field">รหัสครูผู้สอน<input name="teacher_id" type="number" min="1" placeholder="รหัสครู"></label>':'')+
   '</div><button type="submit" class="button full">บันทึกตารางสอน</button></form>';
  ctx.shell('<section class="stack rd-original-menu-page"><div><h2>📚 ตารางสอนของฉัน</h2>'+
   '<p class="muted">จัดการตารางสอนรายสัปดาห์และเลือกวิชาเพื่อเช็กชื่อรายคาบ</p></div>'+
   '<div class="card stack"><h3>รายการตารางสอน ('+items.length+' รายการ)</h3><div class="table-wrap">'+
    '<table class="table"><thead>'+thead+'</thead><tbody>'+tbody+'</tbody></table></div></div>'+
   '<section class="card stack"><h3>➕ เพิ่ม / แก้ไขตารางสอน</h3>'+form+'</section></section>');
 }
 function late(ctx,items){
  const date=ctx.state.date;
  const url=location.origin+ctx.ROOT()+'?late=1';
  const rows=items.map(x=>'<tr><td><strong>'+esc(x.full_name)+'</strong></td><td>'+esc(x.classroom_label)+'</td>'+
   '<td>'+esc(x.arrived_at)+'</td></tr>').join('');
  ctx.shell('<section class="stack rd-original-menu-page"><div><h2>⏰ ระบบบันทึกนักเรียนมาสาย</h2>'+
   '<p class="muted">ติดตามข้อมูลที่นักเรียนสแกน QR ลงชื่อมาสาย และใช้เอกสาร QR ถาวรติดหน้าโรงเรียน</p></div>'+
   '<div class="card stack"><div class="row"><label class="field">วันที่<input id="date" type="date" value="'+esc(date)+'"></label>'+
   btn('แสดงข้อมูล','reload','secondary')+'</div></div>'+
   '<div class="card stack"><h3>รายการมาสายวันที่ '+displayDay(date)+'</h3>'+
   '<div class="table-wrap"><table class="table"><thead><tr><th>นักเรียน</th><th>ห้อง</th><th>เวลาบันทึก</th></tr></thead>'+
   '<tbody>'+ (rows||'<tr><td colspan="3">ยังไม่มีรายการมาสายที่บันทึกแล้ว</td></tr>')+'</tbody></table></div></div>'+
   '<section class="card stack"><h3>📷 พิมพ์ QR สำหรับลงชื่อมาสาย</h3>'+
   '<div class="late-qr-card"><img src="./api/late/qr.svg" width="260" height="260" style="max-width:100%;height:auto" alt="QR สำหรับสแกนลงชื่อมาสาย" loading="lazy">'+
   '<p>ลิงก์ถาวรสำหรับนักเรียนเมื่อมาสายหลังเวลา 08.00 น.</p>'+
   '<p id="late-url" class="muted">'+esc(url)+'</p></div>'+
   '<div class="row">'+btn('คัดลอกลิงก์ QR','copy-late-url','secondary')+
   '<button type="button" class="button ghost" data-action="print-late-qr">🖨️ พิมพ์ QR</button></div></section></section>');
 }
 function studentSelection(items){
  return '<label class="field">ค้นหานักเรียน<input type="search" data-student-search placeholder="พิมพ์ชื่อ เลขที่ หรือเลขประจำตัว"></label>'+
   '<label class="field">นักเรียน<select name="student_id" data-student-select required><option value="">-- เลือกนักเรียน --</option>'+
   items.map(x=>'<option value="'+esc(x.id||x.student_id)+'" data-search="'+esc((x.full_name+' '+x.student_no+' '+x.roll_no).toLocaleLowerCase('th-TH'))+'">'+
    esc(x.roll_no)+'. '+esc(x.full_name)+(x.student_no?' ('+esc(x.student_no)+')':'')+'</option>').join('')+
    '</select></label>';
 }
 function behavior(ctx,items,rules,meritOnly=false,adjustmentOnly=false){
  const state=ctx.state,tableRows=items.map(x=>'<tr><td>'+esc(x.roll_no)+'</td>'+
   '<td><strong>'+esc(x.full_name)+'</strong></td><td>'+esc(x.merit)+'</td>'+
   '<td>'+esc(x.conduct)+'</td><td>'+esc(x.adjustment)+'</td>'+
   '<td>'+Math.max(0,Number(x.conduct)-Number(x.adjustment))+'</td>'+
   '<td>'+btn('ประวัติ','history:'+x.id,'secondary')+'</td></tr>').join('');
  const form='<form data-form="behavior" class="stack">'+
   '<div class="grid two">'+studentSelection(items)+
   '<label class="field">ประเภท<select name="kind">'+(meritOnly?'<option value="merit">คะแนนความดี</option>':adjustmentOnly?'<option value="adjustment">คะแนนปรับพฤติกรรม</option>':
    '<option value="incident">คะแนนพฤติกรรม</option>'+
    (['admin','affairs'].includes(state.me.role)||state.me.affairs_duty?'<option value="adjustment">คะแนนปรับพฤติกรรม</option>':''))+
   '</select></label>'+
   '<label class="field">เกณฑ์พฤติกรรม<select name="rule_id">'+rules.map(x=>'<option value="'+esc(x.id)+'">'+
   esc(x.title)+' • '+esc(x.category)+' • -'+esc(x.points)+'</option>').join('')+'</select></label>'+
   '<label class="field">คะแนน (ความดี/ปรับพฤติกรรม)<input type="number" min="0" name="points" value="5"></label>'+
   '<label class="field">วันที่<input type="date" name="school_date" value="'+esc(state.date)+'"></label>'+
   '<label class="field">เหตุผล<input name="reason" maxlength="300" placeholder="ระบุเหตุผล"></label></div>'+
   '<button type="submit" class="button full">บันทึก'+(meritOnly?'คะแนนความดี':'รายการพฤติกรรม')+'</button></form>';
  ctx.shell('<section class="stack rd-original-menu-page"><div><h2>'+(meritOnly?'⭐ คะแนนความดี':adjustmentOnly?'🌱 บันทึกการปรับพฤติกรรม':'⚖️ คะแนนพฤติกรรม')+'</h2>'+
   '<p class="muted">ระบบแยกความดี ความผิด และการปรับพฤติกรรม พร้อมดูประวัติรายคน</p></div>'+
   '<div class="card stack"><h3>นักเรียนในห้องเรียน</h3><div class="row"><label class="field">เลือกห้อง'+
   '<select id="room">'+filterRoom(state.rooms,state.roomId)+'</select></label>'+
   btn('แสดงข้อมูล','reload','secondary')+'</div>'+
   '<div class="table-wrap"><table class="table"><thead><tr><th>เลขที่</th><th>ชื่อ–สกุล</th><th>ความดี</th>'+
   '<th>ความผิด</th><th>ปรับพฤติกรรม</th><th>คงเหลือ</th><th>ประวัติ</th></tr></thead><tbody>'+
   (tableRows||'<tr><td colspan="7">ไม่มีนักเรียนในห้องที่เลือก</td></tr>')+'</tbody></table></div></div>'+
   '<div class="card stack"><h3>บันทึก'+(meritOnly?'คะแนนความดี':adjustmentOnly?'การปรับพฤติกรรม':'พฤติกรรมของนักเรียน')+'</h3>'+form+'</div></section>');
 }
 function records(ctx,data,studentIds){
  const student=data.student,s=data.score?.totals||{},dateSelect=studentIds.length>1?
   '<label class="field">เลือกนักเรียน<select id="history-student">'+studentIds.map(id=>
    '<option value="'+esc(id)+'" '+(String(ctx.state.historyStudent)===String(id)?'selected':'')+'>'+
    'นักเรียน ID '+esc(id)+'</option>').join('')+'</select></label>'+
   btn('แสดงข้อมูล','history-reload','secondary'):'';
  const rows=(head,items,fn)=>'<div class="table-wrap"><table class="table"><thead><tr>'+head.map(x=>'<th>'+esc(x)+'</th>').join('')+
   '</tr></thead><tbody>'+items.map(fn).join('')+'</tbody></table></div>';
  const portal=['student','guardian'].includes(ctx.state.me.role);
  const root=portal?'rd-portal-card':'card';
  const summary='<div class="'+root+' stack"><h3>'+esc(student.full_name)+' ('+esc(student.student_no)+')</h3>'+
   '<div class="rd-original-score-cards">'+[
    ['ความดี',s.merit,'⭐'],['ความผิด',s.conduct,'⚖️'],['ปรับพฤติกรรม',s.adjustment,'🌱'],['ความผิดคงเหลือ',s.remaining,'📊']
   ].map(([name,val,icon])=>'<div class="rd-original-score-card"><span>'+icon+'</span><small>'+name+'</small>'+
    '<strong>'+esc(val??0)+'</strong></div>').join('')+'</div></div>';
  const section=(title,body)=>'<section class="'+root+' stack"><h3>'+title+'</h3>'+body+'</section>';
  const body='<section class="stack rd-original-menu-page">'+(portal?'':'<div><h2>ประวัติการเข้าเรียนและพฤติกรรม</h2></div>')+
   (dateSelect?'<div class="'+root+' row">'+dateSelect+'</div>':'')+summary+
   section('📅 ประวัติการมาเรียนรายวัน',rows(['วันที่','สถานะ'],data.daily||[],x=>'<tr><td>'+displayDay(x.school_date)+
    '</td><td>'+esc(dailyNames[x.status]||x.status)+'</td></tr>'))+
   section('📚 ประวัติการเข้าเรียนรายคาบ',rows(['วันที่','รายวิชา','คาบ','สถานะ'],data.period||[],x=>
    '<tr><td>'+displayDay(x.school_date)+'</td><td>'+esc(x.subject)+'</td><td>'+esc(x.period_start)+
    '</td><td>'+esc(periodNames[x.status]||x.status)+'</td></tr>'))+
   section('⭐ ประวัติคะแนน',rows(['วันที่','ประเภท','คะแนน','รายละเอียด'],data.score?.ledger||[],x=>
    '<tr><td>'+displayDay(x.created_at)+'</td><td>'+esc(x.score_type)+'</td><td>'+esc(x.points)+
    '</td><td>'+esc(x.reason)+(x.is_void?' (ยกเลิก)':'')+'</td></tr>'))+
   section('⚖️ ประวัติพฤติกรรม',rows(['วันที่','รายการ','การเตือน','คะแนน'],data.score?.incidents||[],x=>
    '<tr><td>'+displayDay(x.school_date)+'</td><td>'+esc(x.reason)+(x.is_void?' (ยกเลิก)':'')+
    '</td><td>'+esc(x.warning_number)+'</td><td>'+esc(x.points_applied)+'</td></tr>'))+
   '</section>';
  ctx.shell(body);
 }

 function scoreMonitor(ctx,items){
  const state=ctx.state;
  const sort=state.monitorSort||'remaining',dir=state.monitorAsc===true?1:-1;
  const scored=items.map(x=>({...x,remaining:Math.max(0,Number(x.conduct)-Number(x.adjustment))}));
  scored.sort((a,b)=>{const v=Number(a[sort]||0)-Number(b[sort]||0);return v*dir||Number(a.roll_no)-Number(b.roll_no)});
  const table='<div class="table-wrap"><table class="table"><thead><tr><th>เลขที่</th><th>นักเรียน</th>'+
   [['merit','ความดี'],['conduct','ความผิด'],['adjustment','ปรับพฤติกรรม'],['remaining','คงเหลือ']].map(([id,label])=>
    '<th><button type="button" class="rd-original-table-sort" data-action="monitor-sort:'+id+'">'+label+
    (sort===id?(dir===1?' ↑':' ↓'):' ↕')+'</button></th>').join('')+
   '<th>ประวัติ</th></tr></thead><tbody>'+
   scored.map(x=>'<tr><td>'+esc(x.roll_no)+'</td><td><strong>'+esc(x.full_name)+'</strong></td>'+
    '<td>'+esc(x.merit)+'</td><td>'+esc(x.conduct)+'</td><td>'+esc(x.adjustment)+'</td>'+
    '<td>'+esc(x.remaining)+'</td><td>'+btn('ดู','history:'+x.id,'secondary')+'</td></tr>').join('')+
   '</tbody></table></div>';
  const top='<section class="stack rd-original-menu-page rd-teacher-score-monitor">'+
   '<div><h2>📊 ติดตามคะแนนพฤติกรรม</h2>'+
   '<p class="muted">ตรวจสอบความดี ความผิด คะแนนปรับพฤติกรรม และยอดคงเหลือของนักเรียนแบบอ่านอย่างเดียว</p></div>'+
   '<div class="card stack"><div class="row"><label class="field">ห้องเรียน<select id="room">'+
   filterRoom(state.rooms,state.roomId)+'</select></label>'+btn('แสดงข้อมูล','reload','secondary')+'</div>'+
   '<div class="rd-original-score-cards">'+[
    ['นักเรียนในห้อง',scored.length,'👥'],
    ['คะแนนความดีรวม',scored.reduce((a,x)=>a+Number(x.merit),0),'⭐'],
    ['คะแนนความผิดรวม',scored.reduce((a,x)=>a+Number(x.conduct),0),'⚖️'],
    ['คะแนนผิดคงเหลือรวม',scored.reduce((a,x)=>a+x.remaining,0),'📊']
   ].map(([label,value,icon])=>'<div class="rd-original-score-card"><span>'+icon+'</span><small>'+label+'</small><strong>'+value+'</strong></div>').join('')+
   '</div>'+table+'</div></section>';
  ctx.shell(top);
 }
 function studentStatistics(ctx,items){
  const sum=(name)=>items.reduce((total,x)=>total+Number(x[name]||0),0);
  const total=sum('total'),empty=items.filter(x=>Number(x.total)===0);
  const grade=ctx.state.statsGrade||'all';
  const search=String(ctx.state.statsSearch||'').trim().toLocaleLowerCase('th-TH');
  const filtered=items.filter(x=>(grade==='all'||String(x.grade)===String(grade))&&
   (!search||String(x.label).toLocaleLowerCase('th-TH').includes(search)));
  const stats=[['ห้องเรียนทั้งหมด',items.length],['นักเรียนทั้งหมด',total],
   ['ห้องที่มีนักเรียน',items.length-empty.length],['ห้องที่ยังไม่มีนักเรียน',empty.length]];
  ctx.shell('<div class="stack rd-room-statistics rd-original-menu-page">'+
   '<header class="rd-stat-hero"><div><span class="rd-stat-kicker">RD CONNECT • RATSADA SCHOOL</span>'+
   '<h2>สถิติจำนวนนักเรียน</h2><p>ตรวจนับนักเรียนรายระดับชั้นและห้องเรียนจากฐาน MariaDB ตามข้อมูลปัจจุบัน</p></div>'+
   '<span aria-hidden="true" style="font-size:37px">🎓</span></header>'+
   '<div class="rd-stat-metrics">'+stats.map(([title,value],i)=>
    '<div class="rd-stat-metric '+(i===3?'rd-stat-alert':'')+'"><span>'+title+'</span>'+
    '<strong>'+value.toLocaleString('th-TH')+'</strong><small>ข้อมูลปัจจุบัน</small></div>').join('')+'</div>'+
   '<section class="card stack"><div class="rd-stat-grades">'+[1,2,3,4,5,6].map(g=>{
    const rooms=items.filter(x=>Number(x.grade)===g);
    return '<button type="button" data-action="stats-grade:'+g+'" class="rd-stat-grade '+(String(grade)===String(g)?'selected':'')+'">'+
     '<span>มัธยมศึกษาปีที่ '+g+'</span><strong>'+rooms.reduce((n,x)=>n+Number(x.total),0)+' <small>คน</small></strong>'+
     '<small>'+rooms.length+' ห้องเรียน</small></button>';
   }).join('')+'</div><div class="rd-stat-filters">'+
    '<label class="field">ระดับชั้น<select data-stats-grade><option value="all">ทุกระดับชั้น</option>'+
    [1,2,3,4,5,6].map(x=>'<option value="'+x+'" '+(String(grade)===String(x)?'selected':'')+'>ม.'+x+'</option>').join('')+
    '</select></label>'+
    '<label class="field">ค้นหาห้อง<input data-stats-search type="search" placeholder="ค้นหาห้องเรียน" value="'+esc(ctx.state.statsSearch||'')+'"></label>'+
    '<div class="field">'+btn('แสดงทุกระดับชั้น','stats-grade:all','ghost')+'</div></div>'+
   '<div class="table-wrap rd-stat-table"><table class="table"><thead><tr><th>ห้องเรียน</th><th>ระดับชั้น</th>'+
   '<th>จำนวนนักเรียน</th><th>เช็คชื่อแล้ววันนี้</th><th>สถานะ</th></tr></thead><tbody>'+
   filtered.map(x=>'<tr class="'+(Number(x.total)===0?'rd-room-zero':'')+'">'+
    '<td><strong>'+esc(x.label)+'</strong></td><td>ม.'+esc(x.grade)+'</td>'+
    '<td class="rd-room-number">'+esc(x.total)+'</td><td>'+esc(x.checked)+'</td>'+
    '<td><span class="rd-room-pill '+(Number(x.total)===0?'zero':'filled')+'">'+
    (Number(x.total)===0?'ไม่มีนักเรียน':'มีนักเรียน')+'</span></td></tr>').join('')+
   '</tbody></table></div></section></div>');
 }
 function timetableAudit(ctx,items){
  const active=items.filter(x=>x.active===undefined||Number(x.active)===1);
  const bySlot=new Map();
  for(const item of active){
   const day=Number(item.day_of_week),from=Number(item.period_start),to=Number(item.period_end);
   if(!Number.isInteger(day)||!Number.isInteger(from)||!Number.isInteger(to)||from<1||to>10||to<from)continue;
   for(let p=from;p<=to;p++){
    for(const key of ['room:'+item.classroom_id,'teacher:'+item.teacher_id]){
     const token=key+'|'+day+'|'+p;
     if(!bySlot.has(token))bySlot.set(token,[]);
     bySlot.get(token).push(item);
    }
   }
  }
  const clashes=new Set(),conflicted=new Set();
  for(const group of bySlot.values())if(group.length>1)
   for(let i=0;i<group.length;i++)for(let j=i+1;j<group.length;j++){
    const a=String(group[i].id),b=String(group[j].id),pair=[a,b].sort().join(':');
    clashes.add(pair);conflicted.add(a);conflicted.add(b);
   }
  const filter=String(ctx.state.auditFilter||'all'),q=String(ctx.state.auditSearch||'').toLocaleLowerCase('th-TH');
  const shown=active.filter(x=>(filter!=='clashes'||conflicted.has(String(x.id)))&&
   (!q||[x.subject,x.subject_code,x.teacher_name,x.classroom_label].some(v=>String(v||'').toLocaleLowerCase('th-TH').includes(q))));
  const metrics=[['ตารางสอนทั้งหมด',items.length],['เปิดใช้งาน',active.length],['คู่คาบซ้อน',clashes.size]];
  ctx.shell('<div class="stack rd-school-timetable-audit rd-original-menu-page">'+
   '<div><h2>🔍 ตรวจสอบตารางสอนและคาบซ้อน</h2>'+
   '<p class="muted">ตรวจสอบการซ้อนของคาบเรียนทั้งครูและห้องเรียนแบบอ่านอย่างเดียว ไม่แก้ไขตารางสอนจากหน้านี้</p></div>'+
   '<section class="card stack"><div class="rd-school-audit-stats">'+
   metrics.map(([name,value])=>'<div><small>'+name+'</small><strong>'+value+'</strong></div>').join('')+'</div>'+
   '<div class="rd-school-audit-filters"><label class="field">ค้นหาวิชา / ห้อง / ครู<input type="search" data-audit-search value="'+
   esc(ctx.state.auditSearch||'')+'" placeholder="ค้นหาข้อมูลตารางสอน"></label>'+
   '<label class="field">แสดง<select data-audit-filter><option value="all">ทั้งหมด</option>'+
    '<option value="clashes" '+(filter==='clashes'?'selected':'')+'>เฉพาะคาบซ้อน</option></select></label></div>'+
   (clashes.size?'<p class="warn">พบตารางสอนคาบซ้อน '+clashes.size+' คู่ โปรดตรวจสอบตามวัน คาบ ห้อง และครู</p>':
    '<p class="ok">✓ ไม่พบคาบซ้อนในรายการตารางสอนที่เปิดใช้งาน</p>')+
   '<div class="table-wrap"><table class="table"><thead><tr><th>วัน</th><th>คาบ</th><th>ห้อง</th>'+
    '<th>รายวิชา</th><th>ครู</th><th>สถานะ</th></tr></thead><tbody>'+
   shown.map(x=>'<tr><td>'+esc(days[Number(x.day_of_week)]||'—')+'</td>'+
   '<td>'+esc(x.period_start)+(Number(x.period_end)>Number(x.period_start)?'–'+esc(x.period_end):'')+'</td>'+
   '<td>'+esc(x.classroom_label)+'</td><td>'+esc(x.subject_code||'')+' · '+esc(x.subject)+'</td>'+
   '<td>'+esc(x.teacher_name||'')+'</td><td>'+(conflicted.has(String(x.id))?'คาบซ้อน':'ใช้งาน')+
   '</td></tr>').join('')+'</tbody></table></div>'+
   btn('↻ โหลดข้อมูลอีกครั้ง','reload-timetable-audit','secondary')+'</section></div>');
 }
 window.RDOriginalMenus={daily,period,timetable,late,behavior,scoreMonitor,studentStatistics,timetableAudit,records,dailyReference,attendanceRoster,attendanceSummary};
})();

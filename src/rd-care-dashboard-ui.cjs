'use strict';

function dashboardCount(value){
 if(typeof value!=='number'&&!(typeof value==='string'&&value.trim()))return null;
 const number=Number(value);
 return Number.isSafeInteger(number)&&number>=0?number:null;
}

// The browser renders the same authenticated counts as the dashboard API.
function renderAttendanceCharts(stats){
 const recent=Array.isArray(stats?.daily_trend)?stats.daily_trend.slice(-7):[];
 const days=[];
 for(const day of recent){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day?.date||''))continue;
  const values=[day.present,day.absent,day.late,day.leave].map(dashboardCount);
  if(values.includes(null))continue;
  const total=values.reduce((sum,value)=>sum+value,0);
  if(!Number.isSafeInteger(total))continue;
  const [present,absent,late,leave]=values.map(value=>value.toLocaleString('th-TH'));
  const breakdown=`มาเรียน ${present} · ขาด ${absent} · มาสาย ${late} · ลา ${leave}`;
  days.push({date:day.date,total,breakdown});
 }
 if(!days.length)return '<p class="empty" role="status">ยังไม่มีข้อมูลแนวโน้มการเช็กชื่อ</p>';
 const maximum=Math.max(1,...days.map(day=>day.total));
 return `<figure class="rd-care-dash-trend" aria-label="จำนวนรายการเช็กชื่อรายวัน">
  <ol class="rd-care-dash-trend-bars">
   ${days.map(({date,total,breakdown})=>`
    <li class="rd-care-dash-trend-day" title="${breakdown}">
     <strong>${total.toLocaleString('th-TH')}</strong>
     <meter min="0" max="${maximum}" value="${total}" aria-hidden="true"></meter>
     <time datetime="${date}" aria-description="${breakdown}">${date.slice(8,10)}/${date.slice(5,7)}</time>
    </li>`).join('')}
  </ol>
 </figure>`;
}

function renderDashboardCalendar(selected,today){
 const date=new Date(`${selected||today}T00:00:00Z`);
 if(!Number.isFinite(date.getTime()))return '';
 const year=date.getUTCFullYear(),month=date.getUTCMonth();
 const first=new Date(Date.UTC(year,month,1));
 const length=new Date(Date.UTC(year,month+1,0)).getUTCDate();
 const monthName=new Intl.DateTimeFormat('th-TH',{month:'long',year:'numeric',timeZone:'UTC'}).format(first);
 const monthPrefix=first.toISOString().slice(0,7);
 const weekdays=['อา','จ','อ','พ','พฤ','ศ','ส'];
 const cells=Array.from({length},(_,index)=>{
  const number=index+1;
  const day=`${monthPrefix}-${String(number).padStart(2,'0')}`;
  return `<button type="button" data-dashboard-date="${day}" aria-label="${number} ${monthName}"
    aria-pressed="${day===selected}"${day===today?' aria-current="date"':''}${day>today?' disabled':''}>${number}</button>`;
 });
 return `<div id="rdCareDashboardCalendar" class="rd-care-dash-calendar" aria-label="${monthName}">
  <strong>${monthName}</strong>
  <div class="rd-care-dash-calendar-grid">
   ${weekdays.map(label=>`<span aria-hidden="true">${label}</span>`).join('')}
   ${'<span aria-hidden="true"></span>'.repeat(first.getUTCDay())}
   ${cells.join('')}
  </div>
 </div>`;
}

function drawAttendanceShare(canvas,counts,total){
 const context=canvas?.getContext('2d');
 if(!context)return;
 const theme=getComputedStyle(canvas);
 const center=canvas.width/2, radius=center-16;
 const hasCounts=Number.isSafeInteger(total)&&total>0;
 const segments=hasCounts?counts:[1];
 const tones=hasCounts?['--rd-dash-present','--rd-dash-late','--rd-dash-leave','--rd-dash-absent']:['--rd-dash-line'];
 let start=-Math.PI/2;
 context.lineWidth=26;
 segments.forEach((value,index)=>{
  if(!value)return;
  const end=start+2*Math.PI*value/(hasCounts?total:1);
  context.strokeStyle=theme.getPropertyValue(tones[index]).trim();
  context.beginPath();
  context.arc(center,center,radius,start,end);
  context.stroke();
  start=end;
 });
}

// This function is inserted in the served staff module, with its existing
// state, navigation and mount helpers. The archived UI stays byte-exact.
function renderDashboard(){
 const s=state.stats||{},role=state.user?.role;
 const admin=role==='admin',teaches=canTeach();
 const affairs=admin||Number(state.user?.student_affairs)===1;
 const today=dateToday(),selectedDay=state.date===today;
 const count=value=>dashboardCount(value)?.toLocaleString('th-TH')??'—';
 const day=s.daily_statuses||{};
 const statuses=[
  ['มาเรียน',day.present,'✓','green'],
  ['มาสาย',day.late,'⏰','amber'],
  ['ลา',day.leave,'✉','blue'],
  ['ขาด',day.absent,'!','rose']
 ];
 const statusCounts=statuses.map(([,value])=>dashboardCount(value));
 const statusTotal=statusCounts.includes(null)?null:statusCounts.reduce((sum,value)=>sum+value,0);
 const overview=[
  ['นักเรียนในทะเบียน',s.students,'🎓','stat-cyan','คน'],
  ['ห้องเรียน',s.rooms,'🏫','stat-violet','ห้อง'],
  ['บันทึกรายวัน',s.daily,'📝','stat-blue','รายการ'],
  ['บันทึกรายคาบ',s.period,'📚','stat-green','รายการ']
 ];
 const focus=[
  ['รายการรอตรวจสอบ',s.alerts,'📌','amber'],
  ['พบขาดรายคาบ',s.absent_period,'🔎','rose'],
  ['QR มาสายที่อนุมัติ',s.late,'⏱','indigo']
 ];
 const first=[
  ['attendance','📅','เช็กชื่อรายวัน','สำหรับครูที่ปรึกษา','quick-purple'],
  ['periodAttendance','✅','เช็กชื่อรายคาบ','บันทึกตามตารางสอน','quick-teal'],
  ...(teaches?[['myTimetable','📚','ตารางสอนของฉัน','ตรวจสอบคาบเรียน','quick-blue']]:[]),
  ['advisorCenter','🧑‍🏫','ศูนย์ครูที่ปรึกษา','ติดตามห้องที่รับผิดชอบ','quick-purple'],
  ...(affairs?[['studentAffairs','🏫','ฝ่ายกิจการนักเรียน','ติดตามงานพฤติกรรมและการมาเรียน','quick-teal']]:[]),
  ['alerts','🔔','รายการรอตรวจสอบ','ตรวจสอบก่อนสรุปหนีเรียน','quick-pink']
 ];
 const other=[
  ['late','⏰','ประวัติมาสาย','ดูรายการมาสาย','quick-teal'],
  ['lateGate','📷','QR มาสาย','จุดรับลงชื่อมาสาย','quick-blue'],
  ['behavior','⚖️','คะแนนพฤติกรรม','บันทึกตามเกณฑ์โรงเรียน','quick-orange'],
  ['good','⭐','คะแนนความดี','บันทึกความดี','quick-blue'],
  ['adjustment','🌱','ปรับพฤติกรรม','ตามเกณฑ์ที่อนุมัติ','quick-teal'],
  ...(['teacher','staff','admin'].includes(role)?
   [['scoreMonitor','📊','ติดตามคะแนน','ดูประวัติคะแนน','quick-blue']]:[]),
  ...(admin?[
   ['adminStudents','🎓','ทะเบียนนักเรียน','ทะเบียนและการนำเข้า','quick-blue'],
   ['studentStatistics','📊','สถิตินักเรียน','ภาพรวมจำนวนและห้องเรียน','quick-teal'],
   ['portalGuardianAccounts','👥','บัญชีผู้ปกครอง','จัดการบัญชีและข้อมูลเชื่อมโยง','quick-purple'],
   ['schoolSettings','⚙️','ตั้งค่าโรงเรียน','ตั้งค่าข้อมูลโรงเรียน','quick-teal']
  ]:[])
 ];
 const card=([label,value,icon,tone,unit])=>
  `<article class="card stats rd-care-dash-stat ${tone}">
   <span class="stat-icon" aria-hidden="true">${icon}</span>
   <div class="rd-care-dash-stat-info"><small>${esc(label)}</small>
    <div class="rd-care-dash-stat-value"><strong>${count(value)}</strong>
     <span class="rd-care-dash-stat-note">${esc(unit)}</span></div>
   </div></article>`;
 const row=([label,value,icon,tone])=>
  `<li class="rd-care-dash-item" data-tone="${tone}">
   <span class="rd-care-dash-item-icon" aria-hidden="true">${icon}</span>
   <span class="rd-care-dash-item-label">${esc(label)}</span><strong>${count(value)}</strong>
  </li>`;
 const shortcuts=items=>items.map(([tab,icon,title,desc,tone])=>
  `<button type="button" class="quick-action ${tone} tw:!rounded-2xl" data-quick-tab="${tab}"
   aria-label="${esc(title)}: ${esc(desc)}" title="${esc(desc)}">
   <span class="quick-symbol" aria-hidden="true">${icon}</span>
   <span class="quick-text"><strong>${esc(title)}</strong><small>${esc(desc)}</small></span>
  </button>`).join('');
 const advisory=!admin?teacherDailyWorkMarkup(state.advisorToday,{
  date:state.date,unavailable:state.advisorTodayUnavailable}):'';
 const dashboardFilters=filters().replace('<label for="room">ห้องเรียน</label>',
  '<label for="room">ห้องสำหรับเช็กชื่อ</label>');
 const focusedDate=$('.rd-care-dash-calendar button:focus')?.dataset.dashboardDate;

 mount(`<section class="stack rd-care-dashboard tw:font-sarabun tw:min-w-0" aria-label="หน้าหลัก RD Care">
  <div class="rd-care-dash-board">
   <div class="rd-care-dash-column rd-care-dash-main">
    <header class="dashboard-hero rd-care-dash-hero tw:!rounded-3xl">
     <img class="rd-care-dash-campus" src="./media/ratsada-campus.webp" width="360" height="203" alt="">
     <div class="rd-care-dash-hero-content">
      <div class="rd-hero-greeting">
       <div><h2>สวัสดี ${esc(state.user.display_name)}</h2>
        <p>ภาพรวมวันที่ ${esc(formatThaiDate(state.date))}</p></div>
      </div>
     </div>
     <div class="rd-care-dash-hero-actions">
      <button type="button" class="button" id="refreshDashboard"
       aria-label="กลับไปดูข้อมูลของวันนี้">↻ ดูข้อมูลวันนี้</button>
      <a class="button secondary rd-care-dash-date-link" href="#rdCareDashboardDates">เลือกวันที่</a>
     </div>
    </header>
    ${advisory}
    <section class="rd-care-dash-section rd-care-dash-summary" aria-labelledby="rdCareOverviewTitle">
     <div class="rd-care-dash-section-head">
      <div><h3 id="rdCareOverviewTitle">ข้อมูลภาพรวมทั้งโรงเรียน</h3>
       <p>ทะเบียนและการเช็กชื่อตามวันที่เลือก</p></div>
     </div>
     <div class="rd-care-dash-metrics rd-care-dash-overview">${overview.map(card).join('')}</div>
    </section>
    <div class="rd-care-dash-analysis">
     <section class="rd-care-dash-section rd-care-dash-panel rd-care-dash-trend-panel" aria-labelledby="rdCareTrendsTitle">
      <div class="rd-care-dash-section-head">
       <div><h3 id="rdCareTrendsTitle">แนวโน้มการเช็กชื่อรายวัน</h3>
        <p>จำนวนรายการที่บันทึกใน 7 วันถึงวันที่เลือก</p></div>
      </div>
      ${renderAttendanceCharts(s)}
     </section>
     <section class="rd-care-dash-section rd-care-dash-panel" aria-labelledby="rdCareAttendanceTitle">
      <div class="rd-care-dash-section-head">
       <div><h3 id="rdCareAttendanceTitle">สถานะการมาเรียน${selectedDay?'วันนี้':'วันที่เลือก'}</h3>
        <p>จากรายการเช็กชื่อรายวันที่บันทึกแล้ว</p></div>
      </div>
      <div class="rd-care-dash-share">
       <div class="rd-care-dash-ring">
        <canvas id="rdCareAttendanceShare" width="240" height="240" aria-hidden="true"></canvas>
        <div><strong>${count(statusTotal)}</strong><small>รายการรวม</small></div>
       </div>
       <ul class="rd-care-dash-items rd-care-dash-daily">${statuses.map(row).join('')}</ul>
      </div>
     </section>
    </div>
    <section class="rd-care-dash-section rd-care-dash-panel" aria-labelledby="rdCareShortcutsTitle">
     <div class="rd-care-dash-section-head"><div><h3 id="rdCareShortcutsTitle">งานที่ใช้บ่อย</h3></div></div>
     <div class="grid quick-actions rd-care-dash-shortcuts">${shortcuts(first)}</div>
     <details class="rd-care-dash-more">
      <summary>ดูเมนูเพิ่มเติม</summary>
      <div class="grid quick-actions rd-care-dash-shortcuts">${shortcuts(other)}</div>
     </details>
    </section>
   </div>
   <aside class="rd-care-dash-column" aria-label="งานติดตามและตัวกรอง">
    <section class="rd-care-dash-section rd-care-dash-panel" aria-labelledby="rdCareFocusTitle">
     <div class="rd-care-dash-section-head">
      <div><h3 id="rdCareFocusTitle">รายการที่ควรติดตาม</h3><p>ทั้งโรงเรียนในวันที่เลือก</p></div>
     </div>
     <ul class="rd-care-dash-items rd-care-dash-focus">${focus.map(row).join('')}</ul>
     <button type="button" class="button secondary rd-care-dash-review-link" data-quick-tab="alerts">เปิดรายการตรวจสอบ</button>
    </section>
    <section class="rd-care-dash-section rd-care-dash-panel" id="rdCareDashboardDates" aria-labelledby="rdCareDatesTitle">
     <div class="rd-care-dash-section-head"><div><h3 id="rdCareDatesTitle">เลือกวันที่</h3></div></div>
     ${renderDashboardCalendar(state.date,today)}
     <div class="rd-care-dash-date-filter">${dashboardFilters}</div>
    </section>
   </aside>
  </div>
  <p class="rd-care-dash-note" role="note">รายการขาดรายคาบยังไม่ใช่ข้อสรุปว่านักเรียนหนีเรียน
   กรุณาตรวจสอบข้อมูลรายคนก่อนดำเนินการ</p>
 </section>`);
 drawAttendanceShare($('#rdCareAttendanceShare'),statusCounts,statusTotal);
 const calendar=$('#rdCareDashboardCalendar');
 const dayInput=$('#day');
 if(focusedDate===state.date)calendar?.querySelector('button[aria-pressed="true"]')?.focus({preventScroll:true});
 calendar?.addEventListener('click',event=>{
  const button=event.target.closest('button[data-dashboard-date]');
  if(!button||button.disabled||!dayInput||button.dataset.dashboardDate===dayInput.value)return;
  dayInput.value=button.dataset.dashboardDate;
  dayInput.dispatchEvent(new Event('change',{bubbles:true}));
 });
}

const SIGNATURE='RD_CARE_DASHBOARD_V1';
function patchDashboard(source){
 const text=String(source);
 if(text.includes(SIGNATURE))return text;
 const begin=text.indexOf('function renderDashboard(){');
 const binding=text.indexOf(' bindFilters(loadDashboard);',begin);
 const end=text.indexOf('let attendanceRequestId=0;',binding);
 const chartImport="import {renderAttendanceCharts} from './dashboard-charts.js';";
 const original=begin>=0&&binding>begin?text.slice(begin,binding):'';
 if(begin<0||binding<0||end<0||!original.includes('teacherDailyWorkMarkup(')||
   !original.includes('renderAttendanceCharts(s)')||!original.includes('data-quick-tab=')||
   text.split(chartImport).length!==2||
   !text.includes("api('/api/dashboard?date='+encodeURIComponent(date))")){
  console.warn('RD_CARE_DASHBOARD_ANCHOR_MISMATCH');
  return text;
 }
 const render=renderDashboard.toString();
 const helpers=[dashboardCount,renderAttendanceCharts,renderDashboardCalendar,drawAttendanceShare].join('\n');
 return text.slice(0,begin).replace(chartImport,'')+helpers+'\n'+render.slice(0,render.lastIndexOf('}'))+
  text.slice(binding)+'\n/* '+SIGNATURE+' */\n';
}
module.exports={patchDashboard,renderAttendanceCharts,SIGNATURE};

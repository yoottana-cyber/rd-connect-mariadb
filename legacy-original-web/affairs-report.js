// RD CONNECT • live, read-only Student Affairs report panel.
// The server (not this browser) controls staff authorization and data scope.
import {downloadAffairsReportXlsx} from './affairs-report-xlsx.js?rd_affairs_trends=20261105_v26';
const esc=v=>String(v??'').replace(/[&<>"']/g,ch=>
 ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const num=v=>(Number(v)||0).toLocaleString('th-TH');
const today=()=>new Intl.DateTimeFormat('en-CA',
 {timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const metrics=[
 ['students','นักเรียนในทะเบียน'],
 ['conduct_period','คะแนนความผิดในช่วง'],
 ['adjustment_period','คะแนนปรับพฤติกรรมในช่วง'],
 ['merit_period','คะแนนความดีในช่วง'],
 ['remaining_all','คะแนนความผิดคงเหลือปัจจุบัน'],
 ['reprimand_count','ภาคทัณฑ์'],
 ['probation_count','ทัณฑ์บน'],
 ['active_cases','กำลังติดตาม'],
 ['resolved_cases','เสร็จสิ้น'],
 ['cancelled_cases','ยกเลิก']
];
function metricCards(summary){
 return '<div class="rd-affairs-metrics">'+metrics.map(([key,title])=>
  '<div><span>'+title+'</span><strong>'+num(summary?.[key])+'</strong></div>').join('')+'</div>';
}
function reportTable(columns,rows,{empty='ไม่มีข้อมูล',tableClass=''}={}){
 return '<div class="table-wrap rd-affairs-report-table"><table class="'+tableClass+'">'+
  '<thead><tr>'+columns.map(v=>'<th scope="col">'+esc(v)+'</th>').join('')+'</tr></thead>'+
  '<tbody>'+(rows.length?rows.join(''):'<tr><td colspan="'+columns.length+'">'+esc(empty)+'</td></tr>')+
  '</tbody></table></div>';
}
function roomRow(r){
 return '<tr><td>'+esc(r.classroom_label)+'</td>'+
 ['students','conduct_period','adjustment_period','merit_period','remaining_all',
  'reprimand_count','probation_count','active_cases','resolved_cases','cancelled_cases']
  .map(k=>'<td>'+num(r[k])+'</td>').join('')+'</tr>';
}
function studentRow(r){
 return '<tr><td>'+esc(r.student_no)+'</td><td>'+esc(r.full_name)+'</td>'+
  '<td>'+esc(r.classroom_label)+'</td>'+
  ['conduct_period','adjustment_period','merit_period','remaining_all',
   'reprimand_count','probation_count','active_cases','resolved_cases','cancelled_cases']
  .map(k=>'<td>'+num(r[k])+'</td>').join('')+'</tr>';
}
const roomColumns=['ห้องเรียน','นักเรียน','ความผิดในช่วง','ปรับพฤติกรรมในช่วง',
 'ความดีในช่วง','ความผิดคงเหลือ','ภาคทัณฑ์','ทัณฑ์บน','กำลังติดตาม','เสร็จสิ้น','ยกเลิก'];
const studentColumns=['เลขประจำตัว','ชื่อ-สกุล','ห้องเรียน','ความผิดในช่วง',
 'ปรับพฤติกรรมในช่วง','ความดีในช่วง','ความผิดคงเหลือ',
 'ภาคทัณฑ์','ทัณฑ์บน','กำลังติดตาม','เสร็จสิ้น','ยกเลิก'];
const incidentLabels={
 minor:'เล็กน้อย',moderate:'ปานกลาง',serious:'ร้ายแรง',
 very_serious:'ร้ายแรงมาก',truancy:'หนีเรียน',unclassified:'ไม่ระบุประเภท'
};
const trendColumns=['เดือน','เหตุการณ์','ตักเตือน (0 คะแนน)','คะแนนที่หัก'];
const typeColumns=['ประเภทความผิด','เหตุการณ์','ตักเตือน (0 คะแนน)','คะแนนที่หัก'];
const ruleColumns=['เกณฑ์หรือสาเหตุ','ประเภท','เหตุการณ์','ตักเตือน','คะแนนที่หัก'];
function trendMonthRow(r,max=1){
 return '<tr><td>'+esc(r.month)+'</td><td>'+num(r.events)+
  ' <progress value="'+Number(r.events||0)+'" max="'+Math.max(1,Number(max)||1)+
  '" aria-label="เหตุการณ์เดือน '+esc(r.month)+'"></progress></td><td>'+
  num(r.warnings)+'</td><td>'+num(r.points_deducted)+'</td></tr>';
}
function trendTypeRow(r){
 return '<tr><td>'+esc(incidentLabels[r.category]||'ไม่ระบุประเภท')+'</td><td>'+
  num(r.events)+'</td><td>'+num(r.warnings)+'</td><td>'+
  num(r.points_deducted)+'</td></tr>';
}
function trendRuleRow(r){
 return '<tr><td>'+esc(r.rule_title)+'</td><td>'+
  esc(incidentLabels[r.category]||'ไม่ระบุประเภท')+'</td><td>'+
  num(r.events)+'</td><td>'+num(r.warnings)+'</td><td>'+
  num(r.points_deducted)+'</td></tr>';
}
export function trendSection(trends,{print=false}={}){
 if(!trends||!Array.isArray(trends.months)||!Array.isArray(trends.categories))
  return print?'':'<section class="card stack"><h3>แนวโน้มพฤติกรรมรายเดือน</h3>'+
   '<p class="warn">ยังไม่สามารถโหลดสถิติประเภทความผิดได้ ข้อมูลคะแนนและมาตรการด้านบนยังใช้งานได้ตามปกติ</p></section>';
 const months=trends.months||[],categories=trends.categories||[],top=trends.top_rules||[];
 const max=Math.max(1,...months.map(x=>Number(x.events)||0));
 const section=print?'':'<section class="card stack">';
 const end=print?'':'</section>';
 return section+'<h2>สถิติเหตุการณ์พฤติกรรม (ช่วงวันที่เลือก)</h2>'+
  '<p>นับเหตุการณ์ที่ไม่ถูกยกเลิกตามวันที่เกิดเหตุ ไม่ใช่จำนวนครั้งที่หักคะแนน'+
  ' • ตักเตือน 0 คะแนนนับเป็นเหตุการณ์ แต่ไม่หักคะแนน'+
  ' • ห้องเรียนยึดตามทะเบียนนักเรียนปัจจุบัน</p>'+
  '<div class="rd-affairs-metrics"><div><span>เหตุการณ์ทั้งหมด</span><strong>'+
  num(trends.summary?.events)+'</strong></div><div><span>ตักเตือน 0 คะแนน</span><strong>'+
  num(trends.summary?.warnings)+'</strong></div><div><span>คะแนนหักจากเหตุการณ์</span><strong>'+
  num(trends.summary?.points_deducted)+'</strong></div></div>'+
  '<h3>แนวโน้มรายเดือน</h3>'+
  reportTable(trendColumns,months.map(r=>trendMonthRow(r,max)))+
  '<h3>แยกประเภทความผิด</h3>'+
  reportTable(typeColumns,categories.map(trendTypeRow))+
  '<h3>เกณฑ์/เหตุการณ์ที่พบบ่อย (สูงสุด 15 รายการ)</h3>'+
  reportTable(ruleColumns,top.map(trendRuleRow))+
  '<p class="muted">เหตุการณ์หนีเรียนแยกจากประเภทความผิดทั่วไป'+
  ' • ไม่ใช้สถิตินี้ตัดสินนักเรียนโดยอัตโนมัติ</p>'+end;
}

export function printAffairsReport(report){
 if(!report?.read_only)throw Error('invalid_affairs_report');
 const win=window.open('','_blank');
 if(!win)throw Error('กรุณาอนุญาตหน้าต่างป๊อปอัปสำหรับพิมพ์รายงาน');
 const f=report.filters||{};
 const heading='รายงานฝ่ายกิจการนักเรียน โรงเรียนรัษฎา';
 const html='<!doctype html><html lang="th"><head><meta charset="utf-8">'+
  '<title>'+heading+'</title>'+
  '<style>@page{size:A4 landscape;margin:12mm}body{font-family:Tahoma,Arial,sans-serif;color:#173e2f;font-size:10pt}'+
  'h1{font-size:17pt;margin-bottom:4mm}p{line-height:1.5}'+
  'table{width:100%;border-collapse:collapse;font-size:9pt}'+
  'th,td{border:1px solid #b8cbc1;padding:5px 6px;text-align:left}th{background:#e7f5ed}'+
  'thead{display:table-header-group}tr{break-inside:avoid}'+
  '.stats{display:flex;gap:7mm;flex-wrap:wrap;margin:3mm 0 6mm}.stats>span{padding:4px 8px;border:1px solid #bad8c8}'+
  '.note{margin-top:6mm;color:#4b6759;font-size:9pt}</style></head><body>'+
  '<h1>'+heading+'</h1>'+
  '<p>ช่วงวันที่ '+esc(f.from)+' ถึง '+esc(f.to)+
  ' • ระดับชั้น '+esc(f.grade?'ม.'+f.grade:'ทุกระดับชั้น')+
  ' • ห้องเรียน '+esc(f.classroom_id||'ทุกห้องเรียน')+'</p>'+
  '<div class="stats">'+metrics.map(([k,label])=>
   '<span>'+esc(label)+': <strong>'+num(report.summary?.[k])+'</strong></span>').join('')+'</div>'+
  trendSection(report.trends,{print:true})+
  '<h2>สรุปรายห้อง</h2>'+
  reportTable(roomColumns,report.rooms.map(roomRow))+
  '<h2>รายชื่อนักเรียน</h2>'+
  reportTable(studentColumns,report.students.map(studentRow))+
  '<p class="note">คะแนนในช่วงอิงวันที่บันทึกในฐานข้อมูล • คะแนนคงเหลือเป็นยอดสะสมปัจจุบัน'+
  ' • รายการภาคทัณฑ์/ทัณฑ์บนอิงวันที่เกิดเหตุ และแสดงสถานะล่าสุด'+
  ' • ห้องเรียนเป็นห้องปัจจุบัน • เอกสารภายใน ห้ามเผยแพร่ข้อมูลนักเรียนโดยไม่ได้รับอนุญาต</p>'+
  '</body></html>';
 win.document.open();win.document.write(html);win.document.close();
 win.focus();win.print();
}
export function createAffairsReportPanel({api,frame,bind,rooms,toast}){
 const initial=today();
 const state={from:initial.slice(0,8)+'01',to:initial,grade:'0',room:'0',
  query:'',data:null,allRooms:[]};
 function roomOptions(){
  return state.allRooms
   .filter(x=>!Number(state.grade)||Number(x.grade)===Number(state.grade))
   .sort((a,b)=>Number(a.grade)-Number(b.grade)||Number(a.room)-Number(b.room))
   .map(x=>'<option value="'+esc(x.id)+'" '+(String(x.id)===state.room?'selected':'')+'>'+
     esc(x.label)+'</option>').join('');
 }
 function updateRoomSelect(){
  const el=document.querySelector('#rdAffairsReportRoom');
  if(el)el.innerHTML='<option value="0">ทุกห้องเรียน</option>'+roomOptions();
 }
 function renderStudentTable(){
  const data=state.data,target=document.querySelector('#rdAffairsReportStudentArea');
  if(!data||!target)return;
  const query=state.query.trim().toLocaleLowerCase('th');
  const matches=(data.students||[]).filter(x=>!query||
   String(x.student_no).toLocaleLowerCase('th').includes(query)||
   String(x.full_name).toLocaleLowerCase('th').includes(query)||
   String(x.classroom_label).toLocaleLowerCase('th').includes(query));
  const rows=matches.slice(0,200).map(studentRow);
  target.innerHTML='<p class="muted">แสดง '+num(Math.min(matches.length,200))+
   ' จาก '+num(matches.length)+' คน'+(matches.length>200?' (ค้นหาเพื่อจำกัดรายการบนหน้าจอ)':'')+
   ' • Excel และหน้าพิมพ์ส่งออกทุกคนตามตัวกรองรายงาน</p>'+
   reportTable(studentColumns,rows);
 }
 function draw(){
  const r=state.data;
  frame('<section class="card stack"><h3>📊 รายงานฝ่ายกิจการนักเรียน</h3>'+
   '<p class="muted">สรุปคะแนนพฤติกรรม ภาคทัณฑ์ ทัณฑ์บน และสถานะติดตามจาก MariaDB จริง</p>'+
   '<form id="rdAffairsReportForm" class="stack">'+
   '<div class="row"><div class="field"><label>ตั้งแต่วันที่</label><input name="from" type="date" value="'+esc(state.from)+'" max="'+today()+'" required></div>'+
   '<div class="field"><label>ถึงวันที่</label><input name="to" type="date" value="'+esc(state.to)+'" max="'+today()+'" required></div>'+
   '<div class="field"><label>ระดับชั้น</label><select name="grade" id="rdAffairsReportGrade">'+
   '<option value="0">ทุกระดับชั้น</option>'+
   [1,2,3,4,5,6].map(g=>'<option value="'+g+'" '+(state.grade===String(g)?'selected':'')+'>ม.'+g+'</option>').join('')+
   '</select></div><div class="field"><label>ห้องเรียน</label><select name="classroom_id" id="rdAffairsReportRoom">'+
   '<option value="0">ทุกห้องเรียน</option>'+roomOptions()+'</select></div></div>'+
   '<div class="row"><button type="submit" class="button">แสดงรายงาน</button>'+
   '<button type="button" class="button secondary" id="rdAffairsReportXlsx" '+(!r?'disabled':'')+'>ส่งออก Excel (.xlsx)</button>'+
   '<button type="button" class="button secondary" id="rdAffairsReportPrint" '+(!r?'disabled':'')+'>พิมพ์ / บันทึก PDF</button></div></form>'+
   '<p class="muted">ช่วงวันที่สูงสุด 366 วัน • คะแนนในช่วงใช้วันที่บันทึกคะแนน'+
   ' • มาตรการใช้วันที่เกิดเหตุ • ยอดคงเหลือเป็นคะแนนสะสมปัจจุบัน</p></section>'+
   (r?'<section class="card stack"><h3>ภาพรวมรายงาน</h3>'+
    '<p class="muted">ข้อมูลวันที่ '+esc(r.filters.from)+' ถึง '+esc(r.filters.to)+
    ' • อิงห้องเรียนปัจจุบัน • สถานะมาตรการเป็นสถานะล่าสุด</p>'+
    metricCards(r.summary)+'</section>'+
    trendSection(r.trends)+
    '<section class="card stack"><h3>สรุปแยกตามห้องเรียน</h3>'+
    reportTable(roomColumns,(r.rooms||[]).map(roomRow))+'</section>'+
    '<section class="card stack"><h3>รายละเอียดนักเรียน</h3>'+
    '<div class="field"><label for="rdAffairsReportSearch">ค้นหาภายในรายงาน</label>'+
    '<input id="rdAffairsReportSearch" type="search" maxlength="80" value="'+esc(state.query)+
    '" placeholder="ชื่อ เลขประจำตัว หรือห้องเรียน"></div>'+
    '<div id="rdAffairsReportStudentArea"></div>'+
    '<p class="muted">รายงานมีข้อมูลส่วนบุคคลนักเรียน ใช้เฉพาะงานที่ได้รับมอบหมาย</p></section>':''));
  bind('#rdAffairsReportGrade','change',(_,el)=>{
   state.grade=String(el.value);state.room='0';updateRoomSelect();
  });
  bind('#rdAffairsReportRoom','change',(_,el)=>{state.room=String(el.value)});
  bind('#rdAffairsReportForm','submit',async(e,form)=>{
   e.preventDefault();
   const formData=new FormData(form);
   const from=String(formData.get('from')||'');
   const to=String(formData.get('to')||'');
   if(from>to){toast('วันที่เริ่มต้นต้องไม่เกินวันที่สิ้นสุด',true);return;}
   state.from=from;state.to=to;
   state.grade=String(formData.get('grade')||'0');
   state.room=String(formData.get('classroom_id')||'0');
   state.query='';await refresh();
  });
  bind('#rdAffairsReportXlsx','click',()=>downloadAffairsReportXlsx(state.data));
  bind('#rdAffairsReportPrint','click',()=>printAffairsReport(state.data));
  bind('#rdAffairsReportSearch','input',(_,el)=>{
   state.query=String(el.value||'');renderStudentTable();
  });
  renderStudentTable();
 }
 async function refresh(){
  const params=new URLSearchParams({from:state.from,to:state.to,grade:state.grade,
   classroom_id:state.room});
  const query=params.toString();
  const main=await api('/api/affairs/report?'+query);
  let trends=null;
  try{
   const result=await api('/api/affairs/report/trends?'+query);
   if(result?.read_only===true&&Array.isArray(result.months)&&Array.isArray(result.categories))
    trends=result;
  }catch(error){console.warn('RD_AFFAIRS_REPORT_TRENDS_UNAVAILABLE',error?.code||'unavailable');}
  state.data={...main,trends};
  draw();
 }
 async function load(){
  if(!state.allRooms.length){
   const provided=rooms?.()||[];
   state.allRooms=provided.length?provided:(await api('/api/classrooms')).items||[];
  }
  await refresh();
 }
 return {load};
}

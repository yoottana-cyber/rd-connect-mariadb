// RD Care schoolwide XLSX example (generated locally in the browser).
// Excel OOXML ZIP is deliberately uncompressed, so no external library/CDN is needed.
const MIME='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const utf8=value=>new TextEncoder().encode(value);
function crc32(data){
 let crc=0xffffffff;
 for(const b of data){
  crc^=b;
  for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
 }
 return (crc^0xffffffff)>>>0;
}
function join(parts){
 const out=new Uint8Array(parts.reduce((n,b)=>n+b.length,0));
 let offset=0;
 for(const part of parts){out.set(part,offset);offset+=part.length}
 return out;
}
function zip(files){
 const local=[],central=[];let offset=0,dirSize=0;
 for(const [name,text] of Object.entries(files)){
  const filename=utf8(name),data=utf8(text),crc=crc32(data);
  const head=new Uint8Array(30+filename.length);
  const a=new DataView(head.buffer);
  a.setUint32(0,0x04034b50,true);a.setUint16(4,20,true);
  a.setUint32(14,crc,true);a.setUint32(18,data.length,true);
  a.setUint32(22,data.length,true);a.setUint16(26,filename.length,true);
  head.set(filename,30);
  local.push(head,data);
  const entry=new Uint8Array(46+filename.length),b=new DataView(entry.buffer);
  b.setUint32(0,0x02014b50,true);b.setUint16(4,20,true);b.setUint16(6,20,true);
  b.setUint32(16,crc,true);b.setUint32(20,data.length,true);
  b.setUint32(24,data.length,true);b.setUint16(28,filename.length,true);
  b.setUint32(42,offset,true);entry.set(filename,46);
  central.push(entry);dirSize+=entry.length;offset+=head.length+data.length;
 }
 const end=new Uint8Array(22),view=new DataView(end.buffer);
 view.setUint32(0,0x06054b50,true);view.setUint16(8,central.length,true);
 view.setUint16(10,central.length,true);view.setUint32(12,dirSize,true);
 view.setUint32(16,offset,true);
 return join([...local,...central,end]);
}
function cell(value,column,row,style=0){
 const location=column+row;
 const numeric=typeof value==='number';
 return numeric
  ?'<c r="'+location+'" s="'+style+'"><v>'+value+'</v></c>'
  :'<c r="'+location+'" s="'+style+'" t="inlineStr"><is><t>'+esc(value)+'</t></is></c>';
}
function sheet(rows,widths,freeze=true){
 const columns=widths.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join('');
 const data=rows.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((v,j)=>
  cell(v,String.fromCharCode(65+j),i+1,i===0?1:([2,4,5].includes(j)?2:0))).join('')+'</row>').join('');
 const frozen=freeze?'<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>':'';
 return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
  '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'+frozen+
  '<cols>'+columns+'</cols><sheetData>'+data+'</sheetData></worksheet>';
}
// Real school report export; all values come from the authenticated,
// read-only Student Affairs report API. Student numbers remain text to
// preserve leading zeroes, and every textual cell uses inlineStr (not a
// formula), including strings beginning with "=" or "+".
export function buildAffairsReportXlsx(report){
 if(!report?.read_only||!Array.isArray(report.rooms)||!Array.isArray(report.students))
  throw Error('invalid_affairs_report');
 const metrics=['students','conduct_period','adjustment_period','merit_period',
  'remaining_all','reprimand_count','probation_count','active_cases','resolved_cases','cancelled_cases'];
 const rooms=[
  ['ระดับชั้น','ห้องเรียน','นักเรียน','ความผิดในช่วง','ปรับพฤติกรรมในช่วง',
   'ความดีในช่วง','ความผิดคงเหลือปัจจุบัน','ภาคทัณฑ์','ทัณฑ์บน',
   'กำลังติดตาม','เสร็จสิ้น','ยกเลิก'],
  ...report.rooms.map(r=>[
   'ม.'+r.grade,String(r.classroom_label),...metrics.map(k=>Number(r[k]||0))
  ]),
  ['','รวม',...metrics.map(k=>Number(report.summary?.[k]||0))]
 ];
 const students=[
  ['เลขประจำตัว','ชื่อ-สกุล','ห้องเรียน','ระดับชั้น',
   'ความผิดในช่วง','ปรับพฤติกรรมในช่วง','ความดีในช่วง',
   'ความผิดสะสม','ปรับพฤติกรรมสะสม','ความผิดคงเหลือปัจจุบัน',
   'ภาคทัณฑ์','ทัณฑ์บน','กำลังติดตาม','เสร็จสิ้น','ยกเลิก'],
  ...report.students.map(s=>[
   String(s.student_no),String(s.full_name),String(s.classroom_label),'ม.'+s.grade,
   ...['conduct_period','adjustment_period','merit_period','conduct_all',
   'adjustment_all','remaining_all','reprimand_count','probation_count',
   'active_cases','resolved_cases','cancelled_cases'].map(k=>Number(s[k]||0))
  ])
 ];
 const f=report.filters||{};
 const notes=[
  ['RD CONNECT — รายงานฝ่ายกิจการนักเรียน','รายละเอียด'],
  ['โรงเรียน','โรงเรียนรัษฎา'],
  ['ช่วงวันที่',''+f.from+' ถึง '+f.to],
  ['ระดับชั้น',f.grade?'ม.'+f.grade:'ทุกระดับชั้น'],
  ['ห้องเรียน',f.classroom_id||'ทุกห้องเรียน (ตามตัวกรอง)'],
  ['นักเรียน','นับจากบัญชีนักเรียนที่ยังอยู่ในทะเบียนปัจจุบัน'],
  ['ห้องเรียน','อิงห้องเรียนปัจจุบันของนักเรียน (ไม่ใช่ประวัติย้ายห้อง)'],
  ['คะแนนในช่วงวันที่','อิงวันที่บันทึก score_entries.created_at ตามเวลาฐานข้อมูล'],
  ['ความผิดคงเหลือปัจจุบัน','คะแนนความผิดสะสม - คะแนนปรับพฤติกรรมสะสม (ไม่นำความดีมาหักลบ)'],
  ['ภาคทัณฑ์ / ทัณฑ์บน','อิงวันที่เกิดเหตุที่บันทึก affairs_cases.school_date ในช่วงที่เลือก'],
  ['สถานะการติดตาม','สถานะล่าสุดของมาตรการที่เกิดในช่วงวันที่เลือก'],
  ['แนวโน้มรายเดือน','นับพฤติกรรมจากเหตุการณ์ที่ไม่ถูกยกเลิกตาม school_date รวมเหตุการณ์ที่ไม่หักคะแนน'],
  ['คำเตือน','มีข้อมูลส่วนบุคคลนักเรียน ใช้เพื่อการปฏิบัติงานตามสิทธิ์เท่านั้น'],
  ['ต้นทาง','RD CONNECT / MariaDB (ข้อมูลจริง ณ เวลาดึงรายงาน)'],
  ['จัดทำเมื่อ',String(report.generated_at||'')]
 ];
 const categoryLabel={
  minor:'เล็กน้อย',moderate:'ปานกลาง',serious:'ร้ายแรง',
  very_serious:'ร้ายแรงมาก',truancy:'หนีเรียน',unclassified:'ไม่ระบุประเภท'
 };
 const trends=report.trends?.read_only&&Array.isArray(report.trends.months)?
  report.trends:null;
 const trendRows=[
  ['แนวโน้มรายเดือน','จำนวนเหตุการณ์','เหตุการณ์ 0 คะแนน','คะแนนที่หัก'],
  ...(trends?trends.months.map(x=>[
   String(x.month),Number(x.events||0),Number(x.warnings||0),
   Number(x.points_deducted||0)]):
   [['ไม่สามารถโหลดสถิติรายเดือนได้','','','']]),
  ['','','',''],
  ['ประเภทความผิด','จำนวนเหตุการณ์','เหตุการณ์ 0 คะแนน','คะแนนที่หัก'],
  ...(trends?(trends.categories||[]).map(x=>[
   categoryLabel[x.category]||'ไม่ระบุประเภท',Number(x.events||0),
   Number(x.warnings||0),Number(x.points_deducted||0)]):[]),
  ['','','',''],
  ['เกณฑ์หรือสาเหตุ','ประเภท','จำนวนเหตุการณ์','คะแนนที่หัก'],
  ...(trends?(trends.top_rules||[]).map(x=>[
   String(x.rule_title||''),categoryLabel[x.category]||'ไม่ระบุประเภท',
   Number(x.events||0),Number(x.points_deducted||0)]):[])
 ];
 const types='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
  '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'+
  '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'+
  '<Default Extension="xml" ContentType="application/xml"/>'+
  '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'+
  '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+
  [1,2,3,4].map(n=>'<Override PartName="/xl/worksheets/sheet'+n+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'</Types>';
 const relations='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
 const workbook='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
  '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'+
  '<sheets><sheet name="Classrooms" sheetId="1" r:id="rId1"/>'+
  '<sheet name="Students" sheetId="2" r:id="rId2"/>'+
  '<sheet name="Notes" sheetId="3" r:id="rId3"/>'+
  '<sheet name="Trends" sheetId="4" r:id="rId4"/></sheets></workbook>';
 const bookRelations='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+
  [1,2,3,4].map(n=>'<Relationship Id="rId'+n+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet'+n+'.xml"/>').join('')+
  '<Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
 const styles='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
  '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'+
  '<fonts count="2"><font><sz val="11"/><name val="Tahoma"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Tahoma"/></font></fonts>'+
  '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF17694C"/><bgColor indexed="64"/></patternFill></fill></fills>'+
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'+
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'+
  '<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'+
  '<xf numFmtId="0" fontId="1" fillId="1" borderId="0" xfId="0" applyFont="1" applyFill="1"/>'+
  '<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>'+
  '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
 return zip({
  '[Content_Types].xml':types,'_rels/.rels':relations,
  'xl/workbook.xml':workbook,'xl/_rels/workbook.xml.rels':bookRelations,
  'xl/styles.xml':styles,
  'xl/worksheets/sheet1.xml':sheet(rooms,[17,25,12,18,20,17,24,15,15,16,16,14]),
  'xl/worksheets/sheet2.xml':sheet(students,[20,38,22,14,19,20,17,18,20,23,15,15,17,16,14]),
  'xl/worksheets/sheet3.xml':sheet(notes,[36,88]),
  'xl/worksheets/sheet4.xml':sheet(trendRows,[42,23,26,21])
 });
}
export function downloadAffairsReportXlsx(report){
 const data=buildAffairsReportXlsx(report);
 const url=URL.createObjectURL(new Blob([data],{type:MIME}));
 const anchor=document.createElement('a');
 anchor.href=url;
 anchor.download='RD_CONNECT_Affairs_'+String(report.filters?.from||'')+
  '_to_'+String(report.filters?.to||'')+'.xlsx';
 document.body.appendChild(anchor);
 anchor.click();anchor.remove();
 setTimeout(()=>URL.revokeObjectURL(url),3000);
}

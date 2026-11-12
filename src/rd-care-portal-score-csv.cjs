'use strict';
// Read-only CSV of the score report already authorized for the student/guardian.
// UTF-8 BOM preserves Thai in Excel; never evaluate user-entered CSV formulas.
function csvCell(value){
 if(typeof value==='number'&&Number.isFinite(value))return '"'+String(value)+'"';
 let text=String(value??'').replace(/[\u0000-\u001f\u007f]/g,' ').trim();
 if(/^[=+\-@]/.test(text))text="'"+text;
 return '"'+text.replace(/"/g,'""')+'"';
}
function buildCsv(input){
 if(!input||typeof input!=='object'||!input.student||!input.score)
  throw Error('score_export_unavailable');
 const {student,score,period,scope}=input;
 if(scope!=='term'&&scope!=='selected')throw Error('score_export_invalid_scope');
 if(scope==='term'&&(!period||period.available!==true))
  throw Error('score_export_term_not_ready');
 if(score.partial_history===true||!Array.isArray(score.behavior)||!Array.isArray(score.good))
  throw Error('score_export_incomplete');
 if(score.behavior.length>5000||score.good.length>5000)throw Error('score_export_too_large');
 const from=scope==='term'?period.start:input.from,to=scope==='term'?period.effective_end:input.to;
 if(typeof from!=='string'||typeof to!=='string'||
   !/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||from>to)
  throw Error('score_export_invalid_dates');
 function amount(v){
  const n=Number(v);
  if(!Number.isFinite(n)||n<0||n>1e9)throw Error('score_export_invalid_amount');
  return n;
 }
 const lines=[],row=(...values)=>lines.push(values.map(csvCell).join(','));
 row('RD Care โรงเรียนรัษฎา','รายงานคะแนนนักเรียน');
 row('ชื่อนักเรียน',student.full_name||'','เลขประจำตัวนักเรียน',String(student.student_no||''));
 row('ช่วงรายงาน',scope==='term'?'ภาคเรียนปัจจุบัน':'ช่วงวันที่ที่เลือก','เริ่ม',from,'ถึง',to);
 if(scope==='term')row('ปีการศึกษา',Number(period.academic_year)||'','ภาคเรียน',Number(period.semester)||'');
 row('สรุปคะแนน','คะแนน');
 row('ความผิดที่ถูกหัก',amount(score.behavior_deducted));
 row('คะแนนปรับพฤติกรรม',amount(score.behavior_adjusted));
 row('คะแนนความผิดคงเหลือ',amount(score.behavior_remaining));
 row('คะแนนความดี',amount(score.good_total));
 row('คำเตือนที่ไม่หักคะแนน',score.behavior.filter(x=>x.is_warning===true).length);
 row('วันที่','ประเภท','ผล','คะแนนเปลี่ยนแปลง','รายละเอียด');
 const entries=[];
 for(const e of score.behavior){
  const adjusted=e.score_type==='adjustment',warned=!adjusted&&e.is_warning===true;
  const n=amount(e.points);
  entries.push({day:String(e.record_date||''),
   type:adjusted?'ปรับพฤติกรรม':e.source==='truancy'?'หนีเรียน':'พฤติกรรม',
   result:adjusted?'เพิ่มคะแนน':warned?'ตักเตือน':'หักคะแนน',
   delta:adjusted?n:warned?0:-n,reason:String(e.reason||'')});
 }
 for(const e of score.good)entries.push({day:String(e.record_date||''),
  type:'ความดี',result:'เพิ่มคะแนน',delta:amount(e.points),reason:String(e.reason||'')});
 entries.sort((a,b)=>b.day.localeCompare(a.day));
 for(const e of entries)row(e.day,e.type,e.result,e.delta,e.reason);
 return '\ufeff'+lines.join('\r\n')+'\r\n';
}
module.exports={csvCell,buildCsv};

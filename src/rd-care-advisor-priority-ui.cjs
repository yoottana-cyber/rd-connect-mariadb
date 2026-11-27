'use strict';
// Live-only adviser emphasis. "Important" reflects an incident explicitly
// recorded as truancy; ordinary absence remains a separate review workflow.
const MARK='RD_CARE_ADVISOR_TRUANCY_IMPORTANT_V1';
const CSS=String.raw`
.rd-care-advisor-important{border:2px solid #d6544d!important;border-left:6px solid #b42318!important;background:#fff4f1!important;color:#632116!important;box-shadow:0 4px 18px rgba(127,29,29,.08)}
.rd-care-advisor-important h3{color:#8f1d18!important;margin:0;font-size:1.16rem}
.rd-care-advisor-important p{color:#632116!important;margin:4px 0 0}
.rd-care-advisor-important .rd-care-important-count{display:inline-flex;align-items:center;justify-content:center;background:#a51f19;color:white;border-radius:999px;font-weight:800;padding:4px 10px;font-variant-numeric:tabular-nums;min-width:32px}
[data-theme="dark"] .rd-care-advisor-important{background:#402524!important;color:#ffebe7!important;border-color:#f28b82!important}
[data-theme="dark"] .rd-care-advisor-important h3,[data-theme="dark"] .rd-care-advisor-important p{color:#ffebe7!important}
`;
function patch(source){
 let s=String(source);
 if(s.includes(MARK))return s;
 const anchor=" const truancy=(urgent.items||[]).filter(e=>Number(e.classroom_id)===selected);";
 const insert=anchor+"\n"+
  " const todayTruancy=truancy.filter(e=>String(e.school_date||'').slice(0,10)===dateToday());\n"+
  " const todayTruancyPeople=new Set(todayTruancy.map(e=>String(e.student_no||e.id))).size;";
 if(s.split(anchor).length!==2){console.warn('RD_CARE_ADVISOR_PRIORITY_DATA_VARIANT');return source}
 s=s.replace(anchor,insert);
 const markup=' <section class="card stack"><h3>🚨 รายการหนีเรียนที่ครูบันทึก</h3>';
 const emphasized=' ${todayTruancy.length?\x60<section class="card stack rd-care-advisor-important" role="status" aria-label="รายการหนีเรียนสำคัญวันนี้">'+
  '<div class="row between"><h3>🔴 สำคัญ • มีรายการหนีเรียนวันนี้</h3><strong class="rd-care-important-count">\x24{todayTruancyPeople} คน</strong></div>'+
  '<p>ครูผู้สอนบันทึกเหตุการณ์ \x24{todayTruancy.length} รายการ • กรุณาตรวจสอบข้อเท็จจริงและประสานนักเรียนหรือผู้ปกครองตามความเหมาะสม</p>'+
  '</section>\x60:\x27\x27}\n'+markup;
 if(s.split(markup).length!==2){console.warn('RD_CARE_ADVISOR_PRIORITY_VIEW_VARIANT');return source}
 s=s.replace(markup,emphasized.replaceAll('\\x24','\x24'));
 return s+'\n/* '+MARK+' */\n';
}
module.exports={patch,CSS,MARK};

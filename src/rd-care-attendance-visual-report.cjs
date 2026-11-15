'use strict';
// Read-only school attendance reports. Never infer "absent" from missing marks.
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
const VALID=['present','leave','late','absent'];
function staff(u){S.deny(['admin','affairs','teacher'],u)}
function cleanDate(v){
 const x=String(v||'');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(x))throw C.err(400,'report_invalid_date');
 const t=new Date(x+'T00:00:00Z');
 if(!Number.isFinite(t.getTime())||t.toISOString().slice(0,10)!==x)
  throw C.err(400,'report_invalid_date');
 return x;
}
const ymd=x=>x instanceof Date?x.toISOString().slice(0,10):String(x||'').slice(0,10);
const today=()=>C.bkkNow().day;
function integer(v,min,max,error){
 const n=Number(v);if(!Number.isSafeInteger(n)||n<min||n>max)throw C.err(400,error);return n;
}
const zero=()=>({enrolled:0,checked:0,present:0,leave:0,late:0,absent:0,unchecked:0});
const percent=(n,d)=>d?Number((n*100/d).toFixed(2)):0;
function stat(s,status){
 s.enrolled++;
 if(status==null||status==='unchecked'){s.unchecked++;return}
 if(!VALID.includes(status))throw C.err(500,'report_invalid_attendance_status');
 s.checked++;s[status]++;
}
function decorated(s){return {...s,coverage_percent:percent(s.checked,s.enrolled),
 present_percent:percent(s.present,s.enrolled)}}
async function classrooms(db,u){
 staff(u);
 const rows=await D.rows(db,'SELECT id,grade,room,label FROM classrooms WHERE active=1 ORDER BY grade,room,id');
 return {ok:true,read_only:true,items:rows.map(r=>({id:Number(r.id),grade:Number(r.grade),
  room:Number(r.room),label:String(r.label)}))};
}
async function daily(db,u,value){
 staff(u);
 const date=cleanDate(value||today());
 if(date>today())throw C.err(400,'report_future_date');
 const sql='SELECT c.id AS classroom_id,c.grade,c.label AS classroom_label,e.student_id,d.status AS attendance_status '+
  'FROM student_enrollments e JOIN classrooms c ON c.id=e.classroom_id '+
  'JOIN students s ON s.id=e.student_id '+
  'LEFT JOIN daily_attendance d ON d.student_id=e.student_id AND d.school_date=? '+
  'WHERE e.start_date<=? AND (e.end_date IS NULL OR e.end_date>?) '+
  'AND e.id=(SELECT x.id FROM student_enrollments x '+
  'WHERE x.student_id=e.student_id AND x.start_date<=? '+
  'AND (x.end_date IS NULL OR x.end_date>?) '+
  'ORDER BY x.start_date DESC,x.id DESC LIMIT 1) '+
  'ORDER BY c.grade,c.room,e.student_id LIMIT 6001';
 const rows=await D.rows(db,sql,[date,date,date,date,date]);
 if(rows.length>6000)throw C.err(413,'report_daily_too_large');
 const grades=new Map(),total=zero();
 for(const r of rows){
  const grade=Number(r.grade);
  if(!Number.isSafeInteger(grade)||grade<1)throw C.err(500,'report_invalid_grade');
  if(!grades.has(grade))grades.set(grade,{grade,...zero(),rooms:new Map()});
  const g=grades.get(grade);
  const roomKey=String(r.classroom_id??r.classroom_label);
  if(!g.rooms.has(roomKey))g.rooms.set(roomKey,zero());
  const status=r.attendance_status==null?'unchecked':String(r.attendance_status);
  stat(g.rooms.get(roomKey),status);
  stat(g,status);stat(total,status);
 }
 return {ok:true,read_only:true,school_date:date,
  basis:'effective_student_enrollments_on_date',
  grades:[...grades.values()].sort((a,b)=>a.grade-b.grade).map(g=>{
   const {rooms,...rest}=g;
   return {...decorated(rest),classroom_count:rooms.size,
    completed_rooms:[...rooms.values()].filter(x=>x.enrolled>0&&x.unchecked===0).length}
  }),total:{...decorated(total),
   classroom_count:[...grades.values()].reduce((n,g)=>n+g.rooms.size,0),
   completed_rooms:[...grades.values()].reduce((n,g)=>n+
    [...g.rooms.values()].filter(x=>x.enrolled>0&&x.unchecked===0).length,0)}};
}
function range(year,month){
 const y=integer(year,2000,2100,'report_invalid_year');
 const m=integer(month,1,12,'report_invalid_month');
 const from=y+'-'+String(m).padStart(2,'0')+'-01';
 const days=new Date(Date.UTC(y,m,0)).getUTCDate();
 return {year:y,month:m,from,to:from.slice(0,8)+String(days).padStart(2,'0'),days};
}
const inPeriod=(periods,date)=>periods.some(p=>p.from<=date&&(p.to===null||date<p.to));
async function monthly(db,u,roomId,year,month){
 staff(u);
 const id=integer(roomId,1,Number.MAX_SAFE_INTEGER,'report_invalid_classroom'),period=range(year,month);
 const room=await D.one(db,'SELECT id,grade,room,label FROM classrooms WHERE id=? LIMIT 1',[id]);
 if(!room)throw C.err(404,'report_classroom_not_found');
 const members=await D.rows(db,'SELECT s.id AS student_id,s.student_no,s.full_name,'+
  'e.roll_no,e.start_date,e.end_date FROM student_enrollments e '+
  'JOIN students s ON s.id=e.student_id '+
  'WHERE e.classroom_id=? AND e.start_date<=? AND (e.end_date IS NULL OR e.end_date>?) '+
  'ORDER BY e.roll_no,s.student_no,e.start_date LIMIT 1501',[id,period.to,period.from]);
 if(members.length>1500)throw C.err(413,'report_monthly_roster_too_large');
 const students=new Map();
 for(const r of members){
  const key=String(r.student_id);
  if(!students.has(key))students.set(key,{id:Number(r.student_id),student_no:String(r.student_no),
   full_name:String(r.full_name),roll_no:Number(r.roll_no||0),periods:[]});
  const s=students.get(key);
  s.periods.push({from:ymd(r.start_date),to:r.end_date==null?null:ymd(r.end_date)});
  s.roll_no=Number(r.roll_no||0);
 }
 if(students.size>500)throw C.err(413,'report_monthly_roster_too_large');
 const ids=[...students.keys()];
 const marks=ids.map(()=>'?').join(',');
 const recorded=ids.length?await D.rows(db,'SELECT student_id,school_date,status FROM daily_attendance '+
  'WHERE school_date BETWEEN ? AND ? AND student_id IN ('+marks+') ORDER BY school_date',
  [period.from,period.to,...ids]):[];
 if(recorded.length>15500)throw C.err(413,'report_monthly_too_many_records');
 const byStudent=new Map();
 for(const d of recorded){
  const key=String(d.student_id);
  if(!byStudent.has(key))byStudent.set(key,new Map());
  byStudent.get(key).set(ymd(d.school_date),String(d.status));
 }
 const totals={present:0,leave:0,late:0,absent:0,checked:0,unchecked:0};
 const items=[...students.values()].sort((a,b)=>a.roll_no-b.roll_no||a.student_no.localeCompare(b.student_no)).map(s=>{
  const counts={present:0,leave:0,late:0,absent:0,checked:0,unchecked:0},days=[];
  for(let day=1;day<=period.days;day++){
   const when=period.from.slice(0,8)+String(day).padStart(2,'0');
   const member=inPeriod(s.periods,when);
   let status=member?byStudent.get(String(s.id))?.get(when)||'unchecked':'not_enrolled';
   if(when>today())status=member?'future':'not_enrolled';
   if(member&&status!=='future'){
    if(status==='unchecked')counts.unchecked++;
    else if(VALID.includes(status)){counts.checked++;counts[status]++}
    else throw C.err(500,'report_invalid_attendance_status');
   }
   days.push(status);
  }
  for(const key of Object.keys(totals))totals[key]+=counts[key];
  return {student_no:s.student_no,full_name:s.full_name,roll_no:s.roll_no,
   days,counts,present_percent:counts.checked?percent(counts.present,counts.checked):null};
 });
 return {ok:true,read_only:true,period,
  classroom:{id:Number(room.id),grade:Number(room.grade),room:Number(room.room),
   label:String(room.label)},items,totals,
  basis:'effective_student_enrollments_and_recorded_daily_attendance',
  legend:{present:'มา',leave:'ลา',late:'สาย',absent:'ขาด',
   unchecked:'ยังไม่บันทึก',not_enrolled:'ยังไม่อยู่ในห้อง',future:'วันในอนาคต'}};
}
module.exports={cleanDate,range,inPeriod,classrooms,daily,monthly};

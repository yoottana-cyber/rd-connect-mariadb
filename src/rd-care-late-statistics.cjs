'use strict';
// Schoolwide late-attendance statistics from actual daily marks.
// Only admin/student affairs can read. QR edits remain guarded by provenance.
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
const Late=require('./legacy-late-qr-live.cjs');
const ONE_DAY=86400000,MAX_DAYS=366,MAX_ROWS=100;
const toDay=x=>new Date(Date.parse(x+'T00:00:00Z'));
const minusDays=(day,n)=>new Date(Date.parse(day+'T00:00:00Z')-n*ONE_DAY).toISOString().slice(0,10);
function range(query,now,startDefault){
 const to=C.ymd(query.to||now);
 const from=C.ymd(query.from||startDefault||minusDays(to,29));
 const days=(Date.parse(to+'T00:00:00Z')-Date.parse(from+'T00:00:00Z'))/ONE_DAY;
 if(days<0||days>MAX_DAYS||to>now)throw C.err(400,'invalid_late_statistics_range');
 const classroom_id=query.classroom_id?C.id(query.classroom_id):null;
 const search=String(query.q||'').trim();
 if(search.length>80)throw C.err(400,'invalid_late_statistics_query');
 const offset=Number(query.offset||0);
 if(!Number.isSafeInteger(offset)||offset<0||offset>10000)
  throw C.err(400,'invalid_late_statistics_page');
 return {from,to,classroom_id,search,offset};
}
const termKey=t=>t.academic_year+'-'+t.semester;
async function selection(db,query,now){
 const catalog=await require('./rd-care-semester-overview.cjs').catalog(db);
 const eligible=[...(catalog.current?[catalog.current]:[]),...catalog.history]
  .filter(t=>t.start<=now)
  .sort((a,b)=>b.start.localeCompare(a.start));
 const current=catalog.current_available?catalog.current:null;
 const opts=[
  ...(current?[{value:'current',label:'ภาคเรียนปัจจุบัน '+current.semester+'/'+current.academic_year,
    from:current.start,to:now<current.end?now:current.end}]:[]),
  ...eligible.filter(t=>!current||termKey(t)!==termKey(current))
   .map(t=>({value:termKey(t),label:'ภาคเรียนที่ '+t.semester+' / '+t.academic_year,
    from:t.start,to:t.end>now?now:t.end})),
  {value:'custom',label:'กำหนดช่วงวันที่เอง'}
 ];
 const requested=String(query.term||(!query.from&&!query.to&&current?'current':'custom'));
 if(requested.length>30)throw C.err(400,'invalid_late_statistics_term');
 let from=query.from,to=query.to,chosen=null;
 if(requested!=='custom'){
  const match=opts.find(x=>x.value===requested);
  if(!match)throw C.err(400,'invalid_late_statistics_term');
  chosen=match;from=match.from;to=match.to;
 }
 const selectedRange=range({...query,from,to},now,
  requested==='custom'&&!from?minusDays(now,29):null);
 const min_late=query.min_late==null||query.min_late===''?3:Number(query.min_late);
 if(![3,5,10].includes(min_late))throw C.err(400,'invalid_late_statistics_threshold');
 return {...selectedRange,term:chosen?.value||'custom',
  term_label:chosen?.label||'กำหนดช่วงวันที่เอง',term_options:opts,
  has_current_term:!!current,min_late};
}
const BASE=` FROM daily_attendance d
 JOIN students s ON s.id=d.student_id
 LEFT JOIN student_enrollments e ON e.student_id=d.student_id
  AND e.start_date<=d.school_date AND (e.end_date IS NULL OR e.end_date>d.school_date)
 LEFT JOIN classrooms c ON c.id=e.classroom_id
 LEFT JOIN late_records l ON l.student_id=d.student_id
  AND l.school_date=d.school_date AND l.state='approved'
 LEFT JOIN student_account_links sl ON sl.student_id=d.student_id
 WHERE d.status='late' AND d.school_date BETWEEN ? AND ?`;
function conditions(filters){
 let sql=BASE,args=[filters.from,filters.to];
 if(filters.classroom_id){sql+=' AND e.classroom_id=?';args.push(filters.classroom_id)}
 if(filters.search){
  sql+=' AND (s.student_no LIKE ? OR s.full_name LIKE ?)';
  const search='%'+filters.search+'%';args.push(search,search);
 }
 return {sql,args};
}
async function overview(db,u,query={}){
 S.deny(['admin','affairs'],u);
 if(!query||typeof query!=='object'||Array.isArray(query))
  throw C.err(400,'invalid_late_statistics_query');
 const f=await selection(db,query,C.bkkNow().day);
 const {sql,args}=conditions(f);
 const [totals,byDay,byMonth,byRoom,repeatCount,frequent,rows,rooms]=await Promise.all([
  D.rows(db,'SELECT COUNT(*) AS late_total,COUNT(DISTINCT d.student_id) AS students_total,COUNT(DISTINCT d.school_date) AS days_total'+sql,args),
  D.rows(db,"SELECT DATE_FORMAT(d.school_date,'%Y-%m-%d') AS date,COUNT(*) AS count"+sql+" GROUP BY d.school_date ORDER BY d.school_date DESC LIMIT 366",args),
  D.rows(db,"SELECT DATE_FORMAT(d.school_date,'%Y-%m') AS month,COUNT(*) AS count"+sql+" GROUP BY DATE_FORMAT(d.school_date,'%Y-%m') ORDER BY month DESC LIMIT 36",args),
  D.rows(db,'SELECT e.classroom_id,c.label AS classroom_label,COUNT(*) AS count,COUNT(DISTINCT d.student_id) AS students'+sql+' GROUP BY e.classroom_id,c.label ORDER BY count DESC,c.label ASC LIMIT 100',args),
  D.rows(db,'SELECT COUNT(*) AS student_count FROM (SELECT d.student_id'+sql+
   ' GROUP BY d.student_id HAVING COUNT(*)>=?) AS repeated',[...args,f.min_late]),
  D.rows(db,'SELECT s.id AS student_id,s.student_no,s.full_name,COUNT(*) AS count'+sql+
   ' GROUP BY s.id,s.student_no,s.full_name HAVING COUNT(*)>=? ORDER BY count DESC,s.student_no ASC LIMIT 20',
   [...args,f.min_late]),
  D.rows(db,`SELECT d.id AS daily_id,d.student_id,s.student_no,s.full_name,e.roll_no,
   e.classroom_id,c.label AS classroom_label,
   DATE_FORMAT(d.school_date,'%Y-%m-%d') AS school_date,
   l.id AS auto_id,DATE_FORMAT(DATE_ADD(l.arrived_at,INTERVAL 7 HOUR),'%H:%i') AS arrived_at,
   d.recorded_by AS daily_actor,
   DATE_FORMAT(d.updated_at,'%Y-%m-%d %H:%i:%s') AS updated_at,
   sl.account_id AS student_account_id`+sql+
   ' ORDER BY d.school_date DESC,l.arrived_at DESC,d.id DESC LIMIT ? OFFSET ?',
   [...args,MAX_ROWS+1,f.offset]),
  S.rooms(db,u)
 ]);
 const late_total=Number(totals[0]?.late_total)||0;
 return {ok:true,from:f.from,to:f.to,classroom_id:f.classroom_id||null,q:f.search,
  offset:f.offset,limit:MAX_ROWS,term:f.term,term_label:f.term_label,
  term_options:f.term_options,has_current_term:f.has_current_term,min_late:f.min_late,
  totals:{late:late_total,students:Number(totals[0]?.students_total)||0,
   days:Number(totals[0]?.days_total)||0,
   frequent_students:Number(repeatCount[0]?.student_count)||0},
  by_day:byDay.map(x=>({date:String(x.date),count:Number(x.count)||0})),
  by_month:byMonth.map(x=>({month:String(x.month),count:Number(x.count)||0})),
  by_room:byRoom.map(x=>({classroom_id:x.classroom_id===null?null:Number(x.classroom_id),
   classroom_label:String(x.classroom_label||'ไม่พบห้องเรียน'),
   count:Number(x.count)||0,students:Number(x.students)||0})),
  frequent:frequent.map(x=>({student_id:String(x.student_id),student_no:String(x.student_no),
   full_name:String(x.full_name),count:Number(x.count)||0})),
  rooms:rooms.map(r=>({id:Number(r.id),label:String(r.label)})),
  has_more:rows.length>MAX_ROWS,
  items:rows.slice(0,MAX_ROWS).map(r=>{
   const eligible=r.auto_id!=null&&r.student_account_id!=null&&
     String(r.daily_actor)===String(r.student_account_id);
   return {daily_id:Number(r.daily_id),student_id:String(r.student_id),
    student_no:String(r.student_no),full_name:String(r.full_name),
    roll_no:r.roll_no==null?null:Number(r.roll_no),
    classroom_label:String(r.classroom_label||'ไม่พบห้องเรียน'),
    school_date:String(r.school_date),
    source:r.auto_id==null?'daily':'qr',auto_id:r.auto_id==null?null:Number(r.auto_id),
    arrived_at:r.arrived_at==null?null:String(r.arrived_at),
    updated_at:r.updated_at==null?null:String(r.updated_at),
    recorded_by:Number(r.daily_actor),
    can_manage:eligible||r.auto_id==null,
    can_edit_time:eligible,
    can_edit_status:eligible||r.auto_id==null};
  })};
}
// Staff-recorded late marks have no QR timestamp. Review only their daily status.
// A row lock, optimistic timestamp and incident guard prevent overwriting newer teacher work.
async function amendManual(pool,u,body){
 S.deny(['admin','affairs'],u);
 if(!body||typeof body!=='object'||Array.isArray(body))
  throw C.err(400,'invalid_manual_late_change');
 const kind=String(body.action||''),status=String(body.status||'');
 const keys=Object.keys(body).sort().join(',');
 if(!['correct','cancel'].includes(kind)||
   keys!==(kind==='correct'?'action,expected_recorded_by,expected_updated_at,id,reason,status':'action,expected_recorded_by,expected_updated_at,id,reason')||
   (kind==='correct'&&!['present','absent','leave'].includes(status))||
   !['wrong_entry','incorrect_status','school_review'].includes(body.reason)||
   !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(String(body.expected_updated_at)))
  throw C.err(400,'invalid_manual_late_change');
 const id=C.id(body.id),expectedActor=C.id(body.expected_recorded_by);
 return D.tx(pool,async db=>{
  const pointer=await D.one(db,'SELECT student_id FROM daily_attendance WHERE id=?',[id]);
  if(!pointer)throw C.err(404,'manual_late_not_found');
  const sid=C.id(pointer.student_id);
  if(!await D.one(db,'SELECT id FROM students WHERE id=? FOR UPDATE',[sid]))
   throw C.err(404,'manual_late_not_found');
  const row=await D.one(db,`SELECT id,student_id,
   DATE_FORMAT(school_date,'%Y-%m-%d') AS school_date,status,recorded_by,
   DATE_FORMAT(updated_at,'%Y-%m-%d %H:%i:%s') AS updated_at
   FROM daily_attendance WHERE id=? FOR UPDATE`,[id]);
  if(!row||row.status!=='late'||String(row.updated_at)!==body.expected_updated_at||
     String(row.recorded_by)!==String(expectedActor))
   throw C.err(409,'manual_late_changed_reload');
  const qr=await D.one(db,
   "SELECT id FROM late_records WHERE student_id=? AND school_date=? AND state='approved'",
   [sid,row.school_date]);
  if(qr)throw C.err(409,'late_qr_requires_qr_edit');
  const incidents=await D.rows(db,
   "SELECT id FROM behavior_incidents WHERE student_id=? AND school_date=? AND source='truancy' AND is_void=0 FOR UPDATE",
   [sid,row.school_date]);
  // Never mutate attendance when the original truancy/score ledger might conflict.
  if(incidents.length)throw C.err(409,'late_correction_score_conflict');
  if(kind==='correct'){
   const [written]=await db.execute(
    "UPDATE daily_attendance SET status=?,recorded_by=? WHERE id=? AND status='late' AND recorded_by=? AND updated_at=?",
    [status,C.id(u.id),id,expectedActor,body.expected_updated_at]);
   if(Number(written?.affectedRows)!==1)throw C.err(409,'manual_late_changed_reload');
  }else{
   const [deleted]=await db.execute(
    "DELETE FROM daily_attendance WHERE id=? AND status='late' AND recorded_by=? AND updated_at=?",
    [id,expectedActor,body.expected_updated_at]);
   if(Number(deleted?.affectedRows)!==1)throw C.err(409,'manual_late_changed_reload');
  }
  const action='manual_late_'+kind+'_'+body.reason+(kind==='correct'?'_to_'+status:'');
  await D.log(db,u.id,action,'daily_attendance',id);
  // Store the complete action in the durable student/day audit identity.
  // Unlike the daily_attendance row, this identity survives cancellation.
  await D.log(db,u.id,action,'student_late_day',sid+'_'+row.school_date);
  await S.notifyStudent(db,sid,'attendance_daily','แก้ไขเช็กชื่อรายวัน',
   'โรงเรียนปรับสถานะวันที่ '+row.school_date+' เป็น '+(kind==='cancel'?'ยังไม่เช็กชื่อ':status));
  return {ok:true,id:Number(id),student_id:String(sid),school_date:row.school_date,
   daily_status:kind==='cancel'?'unmarked':status};
 });
}
module.exports={overview,amendManual,selection,range,conditions,MAX_ROWS};

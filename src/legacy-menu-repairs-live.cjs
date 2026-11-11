'use strict';
// Restoration of existing admin-only RD CONNECT views. This module reads
// live MariaDB only; it never changes school rosters or timetables.
const D=require('./database.cjs'),S=require('./service.cjs');
const C=require('./core.cjs');
function admin(u){S.admin(u)}
// Fail closed when aggregate data are malformed. Never silently treat a
// damaged numeric result as zero, which would falsely mark rooms as empty.
function count(value){
 if(value===null||value===undefined)return 0; // SUM of an empty LEFT JOIN
 if(typeof value!=='number'&&typeof value!=='string')
  throw C.err(500,'invalid_student_statistics');
 const raw=String(value);
 if(!/^(0|[1-9][0-9]*)$/.test(raw))throw C.err(500,'invalid_student_statistics');
 const result=Number(raw);
 if(!Number.isSafeInteger(result))throw C.err(500,'invalid_student_statistics');
 return result;
}
function positive(value){
 const n=count(value);
 if(n<1)throw C.err(500,'invalid_student_statistics');
 return n;
}
async function studentStatistics(db,u){
 admin(u);
 const sql=`SELECT c.id,c.grade,c.room,c.label,
   SUM(CASE WHEN s.active=1 THEN 1 ELSE 0 END) AS student_count,
   SUM(CASE WHEN s.active=0 THEN 1 ELSE 0 END) AS inactive_count
  FROM classrooms c
  LEFT JOIN students s ON s.classroom_id=c.id
  WHERE c.active=1
  GROUP BY c.id,c.grade,c.room,c.label
  ORDER BY c.grade,c.room,c.id LIMIT 5001`;
 const items=await D.rows(db,sql);
 if(items.length>5000)throw Object.assign(new Error('room_inventory_too_large'),
  {code:'room_inventory_too_large',status:413});
 const seenIds=new Set(),seenRooms=new Set(),out=[];
 let students=0,inactive=0;
 for(const item of items){
  const id=positive(item.id),grade=positive(item.grade),room=positive(item.room);
  const label=typeof item.label==='string'?item.label.trim():'';
  if(grade>6||!label||seenIds.has(id)||seenRooms.has(grade+':'+room))
   throw C.err(500,'invalid_student_statistics');
  seenIds.add(id);seenRooms.add(grade+':'+room);
  const student_count=count(item.student_count);
  const inactive_count=count(item.inactive_count);
  students+=student_count;inactive+=inactive_count;
  if(!Number.isSafeInteger(students)||!Number.isSafeInteger(inactive))
   throw C.err(500,'invalid_student_statistics');
  out.push({id,grade,room,label,student_count,inactive_count});
 }
 return {items:out,totals:{active_students:students,inactive_students:inactive,
  active_rooms:out.length},read_only:true};
}
// One active timetable item can clash with another because they share either
// a teacher or a classroom in the same day and period. Two-period slots are
// expanded per period so the audit handles single/double period overlaps.
function timetableClashes(items){
 const periods=new Map(),pairMap=new Map();
 for(const entry of items){
  if(Number(entry.active)!==1)continue;
  const day=Number(entry.day_of_week);
  const start=Number(entry.period),end=Number(entry.end_period);
  if(!Number.isInteger(day)||day<1||day>7||!Number.isInteger(start)||
     !Number.isInteger(end)||start<1||end>10||start>end)
   throw Object.assign(new Error('invalid_timetable_record'),
    {code:'invalid_timetable_record',status:500});
  for(let p=start;p<=end;p++){
   for(const [kind,ref] of [['teacher',entry.teacher_user_id],['classroom',entry.classroom_id]]){
    const key=day+':'+p+':'+kind+':'+ref;
    const previous=periods.get(key)||[];
    for(const other of previous){
     const a=String(other.id),b=String(entry.id);
     if(a===b)continue;
     const ids=BigInt(a)<BigInt(b)?[a,b]:[b,a];
     const pairKey=ids.join(':');
     const pair=pairMap.get(pairKey)||{
      first_id:Number(ids[0]),second_id:Number(ids[1]),
      causes:[],periods:[]
     };
     if(!pair.causes.includes(kind))pair.causes.push(kind);
     if(!pair.periods.includes(p))pair.periods.push(p);
     pairMap.set(pairKey,pair);
    }
    previous.push(entry);
    periods.set(key,previous);
   }
  }
 }
 return [...pairMap.values()].sort((a,b)=>a.first_id-b.first_id||a.second_id-b.second_id)
  .map(x=>({...x,periods:x.periods.sort((a,b)=>a-b),
   causes:x.causes.sort()}));
}
async function timetableAudit(db,u){
 admin(u);
 const rows=await D.rows(db,`SELECT t.id,t.teacher_id AS teacher_user_id,
  t.classroom_id,t.day_of_week,t.period_start AS period,
  t.period_end AS end_period,t.subject_code,t.subject,t.active,
  c.label AS classroom_label,a.display_name AS teacher_name
  FROM timetables t
  JOIN classrooms c ON c.id=t.classroom_id
  JOIN accounts a ON a.id=t.teacher_id
  ORDER BY t.active DESC,t.day_of_week,t.period_start,t.id
  LIMIT 3001`);
 const truncated=rows.length>3000, items=rows.slice(0,3000).map(x=>({
  ...x,id:Number(x.id),teacher_user_id:Number(x.teacher_user_id),
  classroom_id:Number(x.classroom_id),day_of_week:Number(x.day_of_week),
  period:Number(x.period),end_period:Number(x.end_period),
  active:Number(x.active)
 }));
 // Display pagination is deliberately capped, but conflicts must be checked
 // against the complete ACTIVE schedule, not only the first 3,000 display rows.
 const active=await D.rows(db,`SELECT t.id,t.teacher_id AS teacher_user_id,
  t.classroom_id,t.day_of_week,t.period_start AS period,
  t.period_end AS end_period,t.active
  FROM timetables t WHERE t.active=1
  ORDER BY t.day_of_week,t.period_start,t.id LIMIT 10001`);
 if(active.length>10000)throw C.err(413,'timetable_audit_too_large');
 const normalized=active.map(x=>({
  id:positive(x.id),teacher_user_id:positive(x.teacher_user_id),
  classroom_id:positive(x.classroom_id),day_of_week:positive(x.day_of_week),
  period:positive(x.period),end_period:positive(x.end_period),active:1
 }));
 const clashes=timetableClashes(normalized);
 const visible=new Set(items.map(x=>x.id));
 return {items,clashes,truncated,read_only:true,clashes_complete:true,
  active_count:active.length,
  unshown_conflict_count:clashes.filter(x=>!visible.has(x.first_id)||!visible.has(x.second_id)).length};
}
module.exports={studentStatistics,timetableClashes,timetableAudit};

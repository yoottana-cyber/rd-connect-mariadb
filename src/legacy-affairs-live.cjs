'use strict';
// RD CONNECT student-affairs core: authentic schoolwide attendance and
// advisor/grade-head maintenance on the existing MariaDB school schema.
// Assignment as head does not automatically change login role or permissions.
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs'),
 O=require('./operations.cjs');
const {rows,one,tx,log}=D;
function affairs(u){S.deny(['admin','affairs'],u)}
function grade(v){
 const n=Number(v);
 if(!Number.isInteger(n)||n<1||n>6)throw C.err(400,'invalid_grade');
 return n;
}
function optionalTeacher(v){
 if(v==null||v===''||v===0)return null;
 return C.id(v);
}
function isObject(body,keys){
 if(!body||typeof body!=='object'||Array.isArray(body)||
  Object.keys(body).some(x=>!keys.includes(x)))throw C.err(400,'invalid_affairs_request');
}
async function advisors(db){
 return rows(db,`SELECT ca.classroom_id,ca.teacher_id,a.display_name
  FROM classroom_advisors ca JOIN accounts a ON a.id=ca.teacher_id
  ORDER BY ca.classroom_id,ca.teacher_id`);
}
function advisorMap(items){
 const byRoom=new Map();
 for(const a of items){
  const id=String(a.classroom_id);
  if(!byRoom.has(id))byRoom.set(id,[]);
  byRoom.get(id).push(a);
 }
 return byRoom;
}
async function attendance(db,u,day){
 affairs(u);
 const overview=await O.attendanceOverview(db,u,day||C.bkkNow().day);
 const [assignedRows,roomRows]=await Promise.all([
  advisors(db),rows(db,'SELECT id,grade FROM classrooms WHERE active=1')
 ]);
 const assigned=advisorMap(assignedRows);
 const grades=new Map(roomRows.map(x=>[String(x.id),Number(x.grade)]));
 const data=overview.items.map(row=>{
  const a=assigned.get(String(row.id))||[];
  return {id:row.id,label:row.label,grade:grades.get(String(row.id))||0,
   students:row.total,checked:row.checked,
   present:row.present,absent:row.absent,leave:row.leave,late:row.late,
   advisor_user_id:a[0]?.teacher_id||null,
   advisor2_user_id:a[1]?.teacher_id||null,
   advisor_name:a[0]?.display_name||'',advisor2_name:a[1]?.display_name||''};
 });
 // No fake push delivery state: reminder automation is a separate module.
 return {date:overview.day,items:data,reminders:[]};
}
async function people(db,u){
 affairs(u);
 const [teachers,roomsList,assigned,headSettings]=await Promise.all([
  rows(db,`SELECT id,username,display_name,role,active
    FROM accounts WHERE role IN ('teacher','affairs')
    ORDER BY display_name,id LIMIT 1000`),
  rows(db,'SELECT id,grade,room,label FROM classrooms WHERE active=1 ORDER BY grade,room'),
  advisors(db),
  rows(db,`SELECT setting_key,setting_value FROM app_settings
    WHERE setting_key IN ('school_grade_head_1','school_grade_head_2',
    'school_grade_head_3','school_grade_head_4','school_grade_head_5',
    'school_grade_head_6')`)
 ]);
 const map=advisorMap(assigned);
 const headMap=new Map(headSettings.map(x=>[Number(x.setting_key.slice(-1)),Number(x.setting_value)||null]));
 return {
  teachers:teachers.map(x=>({...x,active:Number(x.active),
   role:x.role==='affairs'?'staff':x.role})),
  heads:[1,2,3,4,5,6].map(g=>({grade:g,teacher_user_id:headMap.get(g)||null})),
  rooms:roomsList.map(r=>{
   const a=map.get(String(r.id))||[];
   return {...r,advisor_user_id:a[0]?.teacher_id||null,
    advisor2_user_id:a[1]?.teacher_id||null,
    advisor_name:a[0]?.display_name||'',
    advisor2_name:a[1]?.display_name||'',
    extra_advisors:Math.max(0,a.length-2)};
  })
 };
}
async function checkTeacher(db,id){
 if(!id)return;
 const r=await one(db,`SELECT id FROM accounts
  WHERE id=? AND active=1 AND role IN ('teacher','affairs') FOR UPDATE`,[id]);
 if(!r)throw C.err(400,'teacher_not_found');
}
async function setHead(p,u,body){
 affairs(u);isObject(body,['grade','teacher_user_id','expected_teacher_user_id']);
 const g=grade(body.grade),teacher=optionalTeacher(body.teacher_user_id);
 const checked=Object.hasOwn(body,'expected_teacher_user_id');
 const expected=checked?optionalTeacher(body.expected_teacher_user_id):null;
 return tx(p,async db=>{
  if(teacher)await checkTeacher(db,teacher);
  const key='school_grade_head_'+g;
  if(checked){
   // A current locking read prevents a stale administrator page from
   // silently overwriting a head assigned by another staff member.
   const row=await one(db,
    'SELECT setting_value FROM app_settings WHERE setting_key=? FOR UPDATE',[key]);
   const current=row?.setting_value==null?null:optionalTeacher(row.setting_value);
   if(current!==expected)throw C.err(409,'grade_head_changed_reload');
   if(current===teacher)return {ok:true,grade:g,teacher_user_id:teacher,unchanged:true};
   if(teacher){
    if(current){
     await db.execute('UPDATE app_settings SET setting_value=? WHERE setting_key=?',[teacher,key]);
    }else{
     try{
      // Do not upsert an absent key: a concurrent first assignment must win.
      await db.execute('INSERT INTO app_settings(setting_key,setting_value) VALUES(?,?)',
       [key,teacher]);
     }catch(error){
      if(error?.code==='ER_DUP_ENTRY'||error?.code==='ER_LOCK_DEADLOCK')
       throw C.err(409,'grade_head_changed_reload');
      throw error;
     }
    }
   }else await db.execute('DELETE FROM app_settings WHERE setting_key=?',[key]);
  }else if(teacher){
   // Backward compatibility for older clients without an expected value.
   await db.execute(`INSERT INTO app_settings(setting_key,setting_value) VALUES(?,?)
    ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)`,[key,teacher]);
  }else await db.execute('DELETE FROM app_settings WHERE setting_key=?',[key]);
  await log(db,u.id,'affairs_grade_head_set','classrooms',g);
  return {ok:true,grade:g,teacher_user_id:teacher};
 });
}
async function setAdvisor(p,u,body){
 affairs(u);isObject(body,['classroom_id','teacher_user_id','teacher2_user_id','expected_teacher_user_id','expected_teacher2_user_id']);
 const roomId=C.id(body.classroom_id);
 const first=optionalTeacher(body.teacher_user_id),second=optionalTeacher(body.teacher2_user_id);
 if(second&&!first)throw C.err(400,'first_advisor_required');
 if(first&&first===second)throw C.err(400,'duplicate_advisor');
 const teacherIds=[first,second].filter(Boolean);
 const hasExpected=Object.hasOwn(body,'expected_teacher_user_id')||
  Object.hasOwn(body,'expected_teacher2_user_id');
 if(hasExpected&&(!Object.hasOwn(body,'expected_teacher_user_id')||
   !Object.hasOwn(body,'expected_teacher2_user_id')))
  throw C.err(400,'invalid_expected_advisors');
 const expected=hasExpected?[
  optionalTeacher(body.expected_teacher_user_id),
  optionalTeacher(body.expected_teacher2_user_id)
 ].filter(Boolean).map(String).sort((a,b)=>BigInt(a)<BigInt(b)?-1:BigInt(a)>BigInt(b)?1:0):[];
 return tx(p,async db=>{
  const room=await one(db,'SELECT id FROM classrooms WHERE id=? AND active=1 FOR UPDATE',[roomId]);
  if(!room)throw C.err(404,'room_not_found');
  for(const id of teacherIds)await checkTeacher(db,id);
  const previous=await rows(db,'SELECT teacher_id FROM classroom_advisors WHERE classroom_id=? FOR UPDATE',[roomId]);
  // Protect 3+-advisor rooms from silent data loss in the two-column legacy form.
  if(previous.length>2)throw C.err(409,'advisor_count_requires_review');
  // Optional compare-and-swap guard for bulk imports: another administrator
  // must not have replaced these teachers between preview and confirmation.
  if(hasExpected){
   const current=previous.map(x=>String(x.teacher_id))
    .sort((a,b)=>BigInt(a)<BigInt(b)?-1:BigInt(a)>BigInt(b)?1:0);
   if(current.length!==expected.length||current.some((id,i)=>id!==expected[i]))
    throw C.err(409,'advisor_assignment_changed');
  }
  await db.execute('DELETE FROM classroom_advisors WHERE classroom_id=?',[roomId]);
  for(const id of teacherIds)
   await db.execute('INSERT INTO classroom_advisors(classroom_id,teacher_id) VALUES(?,?)',[roomId,id]);
  await log(db,u.id,'affairs_advisors_set','classrooms',roomId);
  return {ok:true,classroom_id:roomId,advisors:teacherIds};
 });
}
module.exports={affairs,grade,optionalTeacher,advisorMap,attendance,people,setHead,setAdvisor};

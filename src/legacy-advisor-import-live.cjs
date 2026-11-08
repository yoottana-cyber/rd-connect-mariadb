'use strict';
// Original four-column adviser XLSX/CSV importer, now on real MariaDB.
// Preview is read-only; commit is atomic per room-group batch.
// Never return, log, or change an existing teacher's password.
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
const BATCH_LIMIT=5,PREVIEW_LIMIT=120,KEYS=new Set(['classroom','full_name','username','password','source_row']);
const cmpId=(a,b)=>BigInt(a)<BigInt(b)?-1:BigInt(a)>BigInt(b)?1:0;
function inputRows(body,limit){
 if(!body||typeof body!=='object'||Array.isArray(body)||
  !['skip','replace'].includes(body.existingMode)||
  !Array.isArray(body.advisors)||!body.advisors.length||
  body.advisors.length>limit)throw C.err(400,'invalid_advisor_import_batch');
 const names=new Map(),seenRooms=new Map(),items=[];
 for(let n=0;n<body.advisors.length;n++){
  const row=body.advisors[n];
  if(!row||typeof row!=='object'||Array.isArray(row)||
   Object.keys(row).some(k=>!KEYS.has(k)))throw C.err(400,'invalid_advisor_import_row');
  const room=C.saneString(row.classroom,120),full_name=C.saneString(row.full_name,100);
  const username=typeof row.username==='string'?row.username.trim().toLowerCase():'';
  if(!/^[a-z0-9._-]{3,40}$/.test(username))throw C.err(400,'invalid_advisor_username');
  const password=row.password===undefined?'':row.password;
  if(typeof password!=='string'||password.length>128||
   /[\x00-\x1f\x7f]/.test(password)||/^\d{13}$/.test(password))
   throw C.err(400,'invalid_advisor_password');
  const source_row=Number(row.source_row||n+2);
  if(!Number.isSafeInteger(source_row)||source_row<1||source_row>1000000)
   throw C.err(400,'invalid_advisor_source_row');
  if(names.has(username)&&names.get(username)!==full_name)
   throw C.err(400,'advisor_username_name_conflict');
  names.set(username,full_name);
  const group=seenRooms.get(room)||new Set();
  if(group.has(username))throw C.err(400,'duplicate_advisor_in_classroom');
  group.add(username);
  if(group.size>2)throw C.err(400,'too_many_advisors_in_classroom');
  seenRooms.set(room,group);
  items.push({classroom:room,full_name,username,password,source_row});
 }
 return {items,existingMode:body.existingMode};
}
const placeholders=items=>items.map(()=>'?').join(',');
async function snapshot(db,items,lock=false){
 const labels=[...new Set(items.map(x=>x.classroom))].sort();
 const usernames=[...new Set(items.map(x=>x.username))].sort();
 const suffix=lock?' FOR UPDATE':'';
 // Classroom parent locks serialize this import with manual adviser assignments.
 const rooms=await D.rows(db,'SELECT id,label FROM classrooms WHERE active=1 AND label IN ('+
  placeholders(labels)+') ORDER BY id'+suffix,labels);
 const accounts=await D.rows(db,'SELECT id,username,display_name,role,active FROM accounts WHERE username IN ('+
  placeholders(usernames)+') ORDER BY id'+suffix,usernames);
 const ids=rooms.map(x=>String(x.id));
 const advisors=ids.length?await D.rows(db,
  'SELECT classroom_id,teacher_id FROM classroom_advisors WHERE classroom_id IN ('+
  placeholders(ids)+') ORDER BY classroom_id,teacher_id'+suffix,ids):[];
 const byRoom=new Map(rooms.map(x=>[String(x.label),x]));
 const byAccount=new Map(accounts.map(x=>[String(x.username).toLowerCase(),x]));
 const assigned=new Map();
 for(const link of advisors){
  const key=String(link.classroom_id);
  if(!assigned.has(key))assigned.set(key,new Set());
  assigned.get(key).add(String(link.teacher_id));
 }
 return {byRoom,byAccount,assigned};
}
function classified(items,existingMode,state){
 const group=new Map();
 for(const row of items){
  if(!group.has(row.classroom))group.set(row.classroom,[]);
  group.get(row.classroom).push(row);
 }
 const rooms=new Map();
 for(const [name,groupRows] of group){
  const room=state.byRoom.get(name);
  const old=room?(state.assigned.get(String(room.id))||new Set()):new Set();
  const desired=new Set(groupRows.map(r=>state.byAccount.get(r.username)?.id)
   .filter(v=>v!==undefined).map(String));
  const changed=existingMode==='replace'&&
   (desired.size!==old.size||[...desired].some(id=>!old.has(id))||
    groupRows.some(r=>!state.byAccount.has(r.username)));
  const newLinks=groupRows.filter(r=>{
   const existing=state.byAccount.get(r.username);
   return !existing||!old.has(String(existing.id));
  }).length;
  rooms.set(name,{room,old,changed,full:existingMode==='skip'&&old.size+newLinks>2});
 }
 return items.map(row=>{
  const result={source_row:row.source_row,room:row.classroom,full_name:row.full_name,
   username:row.username,mode:'skip',status:'skipped',message:'ครูที่ปรึกษาห้องนี้ตรงกับข้อมูลเดิม'};
  const meta=rooms.get(row.classroom),user=state.byAccount.get(row.username);
  if(!meta.room)return {...result,status:'error',message:'ไม่พบห้องเรียนในระบบ'};
  if(user&&(!['teacher','affairs'].includes(user.role)||Number(user.active)!==1))
   return {...result,status:'error',message:'Username นี้ไม่ใช่บัญชีครูหรือฝ่ายกิจการที่ใช้งานอยู่'};
  if(!user&&row.password.length<10)
   return {...result,status:'error',message:'ครูใหม่ต้องมีรหัสผ่านอย่างน้อย 10 ตัวอักษร'};
  if(meta.full)return {...result,status:'error',message:'ห้องนี้มีครูที่ปรึกษาครบ 2 คนแล้ว ใช้โหมดแทนที่หากต้องการเปลี่ยน'};
  const rename=Boolean(user&&user.display_name!==row.full_name&&existingMode==='replace');
  if(existingMode==='skip'){
   if(user&&meta.old.has(String(user.id)))return result;
   return {...result,status:'ready',mode:user?'link':'create',
    message:user?'เพิ่มครูเดิมเป็นที่ปรึกษาห้องนี้':'สร้างบัญชีครูใหม่และผูกห้อง'};
  }
  if(meta.changed||rename)
   return {...result,status:'ready',
    mode:!user?'create_replace':rename?'replace_update_name':'replace',
    message:'ใช้รายชื่อครูตามไฟล์แทนรายการที่ปรึกษาเดิมของห้อง'};
  return result;
 });
}
function publicItems(result){return result.map(x=>({...x}));}
async function preview(db,u,body){
 S.admin(u);
 const {items,existingMode}=inputRows(body,PREVIEW_LIMIT);
 const state=await snapshot(db,items);
 return {ok:true,items:publicItems(classified(items,existingMode,state))};
}
async function commit(pool,u,body){
 S.admin(u);
 const {items,existingMode}=inputRows(body,BATCH_LIMIT);
 return D.tx(pool,async db=>{
  const state=await snapshot(db,items,true);
  const assessed=classified(items,existingMode,state);
  if(assessed.some(x=>x.status==='error'))throw C.err(409,'advisor_import_conflict');
  const ids=new Map();
  let updated=0,assigned=0,replacedRooms=0,skipped=0;
  // Only create teacher accounts; never create admin accounts, elevate existing
  // roles or replace passwords on existing accounts.
  const accountsToCreate=[...new Map(items.filter(x=>!state.byAccount.has(x.username))
   .map(x=>[x.username,x])).values()];
  for(const row of accountsToCreate){
   const hash=C.freshPassword(row.password);
   const [inserted]=await db.execute(
    "INSERT INTO accounts(username,password_salt,password_hash,display_name,role,active) VALUES(?,?,?,?, 'teacher',1)",
    [row.username,hash.salt,hash.hash,row.full_name]);
   ids.set(row.username,String(inserted.insertId));
   await D.log(db,u.id,'advisor_teacher_created','accounts',inserted.insertId);
  }
  for(const row of items){
   const account=state.byAccount.get(row.username);
   if(account)ids.set(row.username,String(account.id));
  }
  if(existingMode==='replace'){
   const renamed=new Set();
   for(const row of items){
    const account=state.byAccount.get(row.username);
    if(account&&account.display_name!==row.full_name&&!renamed.has(row.username)){
     await db.execute('UPDATE accounts SET display_name=? WHERE id=?',
      [row.full_name,account.id]);
     await D.log(db,u.id,'advisor_teacher_name_updated','accounts',account.id);
     renamed.add(row.username);updated++;
    }
   }
  }
  const grouped=new Map();
  for(const row of items){
   if(!grouped.has(row.classroom))grouped.set(row.classroom,[]);
   grouped.get(row.classroom).push(row);
  }
  const changedRooms=new Set(),newLinks=new Set();
  for(const [label,group] of grouped){
   const room=state.byRoom.get(label),roomId=String(room.id);
   const old=state.assigned.get(roomId)||new Set();
   const desired=[...new Set(group.map(x=>ids.get(x.username)))].sort(cmpId);
   if(existingMode==='replace'){
    const isDifferent=desired.length!==old.size||
     desired.some(id=>!old.has(id));
    if(!isDifferent)continue;
    await db.execute('DELETE FROM classroom_advisors WHERE classroom_id=?',[roomId]);
    for(const teacher of desired){
     await db.execute('INSERT INTO classroom_advisors(classroom_id,teacher_id) VALUES(?,?)',
      [roomId,teacher]);
     if(!old.has(teacher)){assigned++;newLinks.add(roomId+':'+teacher)}
    }
    changedRooms.add(label);replacedRooms++;
    await D.log(db,u.id,'advisor_import_replaced','classrooms',roomId);
   }else{
    for(const teacher of desired){
     if(old.has(teacher))continue;
     await db.execute('INSERT INTO classroom_advisors(classroom_id,teacher_id) VALUES(?,?)',
      [roomId,teacher]);
     assigned++;newLinks.add(roomId+':'+teacher);changedRooms.add(label);
    }
    if(changedRooms.has(label))await D.log(db,u.id,'advisor_import_added','classrooms',roomId);
   }
  }
  const output=assessed.map((x,i)=>{
   const row=items[i],teacher=ids.get(row.username);
   const renamed=existingMode==='replace'&&state.byAccount.get(row.username)?.display_name!==row.full_name;
   const created=accountsToCreate.some(x=>x.username===row.username);
   const changed=created||renamed||newLinks.has(String(state.byRoom.get(row.classroom).id)+':'+teacher)||
    (existingMode==='replace'&&changedRooms.has(row.classroom));
   if(!changed){skipped++;return {...x,status:'skipped',mode:'skip',message:'ข้อมูลเดิมตรงกับไฟล์'}}
   return {...x,status:'imported',message:'บันทึกครูที่ปรึกษาเรียบร้อยแล้ว'};
  });
  return {ok:true,items:output,assigned,updated,skipped,replacedRooms};
 });
}
module.exports={BATCH_LIMIT,PREVIEW_LIMIT,inputRows,snapshot,classified,preview,commit};

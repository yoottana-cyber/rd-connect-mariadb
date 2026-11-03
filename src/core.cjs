'use strict';
const crypto=require('node:crypto');
const ROLES=Object.freeze(['admin','teacher','affairs','student','guardian']);
const ATTENDANCE=Object.freeze(['present','absent','leave','late']);
const PERIOD=Object.freeze(['present','absent','leave']);
const isId=v=>/^\d+$/.test(String(v))&&BigInt(String(v))>0n;
const id=v=>{if(!isId(v)||String(v).length>18)throw err(400,'invalid_id');return String(v)};
const err=(status,code)=>Object.assign(new Error(code),{status,code});
const saneString=(x,max=180)=>{if(typeof x!=='string'||!x.trim()||x.length>max||/[<>\x00-\x1f]/.test(x))throw err(400,'invalid_text');return x.trim()};
const ymd=s=>{if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))throw err(400,'invalid_date');const d=new Date(s+'T00:00:00.000Z');if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==s)throw err(400,'invalid_date');return s};
const weekday=s=>{const d=new Date(ymd(s)+'T00:00:00.000Z').getUTCDay();return d===0?7:d};
function bkkNow(date=new Date()){
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(date).filter(x=>x.type!=='literal').map(x=>[x.type,x.value]));
 return {day:`${parts.year}-${parts.month}-${parts.day}`,mins:Number(parts.hour)*60+Number(parts.minute)};
}
const schedule=v=>{
 const teacher_id=id(v.teacher_id),classroom_id=id(v.classroom_id);
 const day=Number(v.day_of_week),start=Number(v.period_start),end=Number(v.period_end);
 if(!Number.isInteger(day)||day<1||day>7||!Number.isInteger(start)||start<1||start>10||!Number.isInteger(end)||end<start||end>10||end-start>1)throw err(400,'invalid_timetable');
 return {teacher_id,classroom_id,day_of_week:day,period_start:start,period_end:end,subject_code:saneString(v.subject_code,40),subject:saneString(v.subject,140)};
};
const overlap=(a,b)=>Number(a.period_start)<=Number(b.period_end)&&Number(b.period_start)<=Number(a.period_end);
function passwordHash(password,salt){if(typeof password!=='string'||password.length<8||password.length>128)throw err(400,'password_minimum_8');return crypto.scryptSync(password,Buffer.from(salt,'hex'),64,{N:16384,r:8,p:1}).toString('hex')}
function freshPassword(password){const salt=crypto.randomBytes(16).toString('hex');return {salt,hash:passwordHash(password,salt)}}
function verifyPassword(pass,salt,hash){try{const v=passwordHash(pass,salt);return crypto.timingSafeEqual(Buffer.from(v,'hex'),Buffer.from(hash,'hex'))}catch{return false}}
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
const token=()=>crypto.randomBytes(32).toString('hex');
function scoreTotals(rows){const v={merit:0,conduct:0,adjustment:0};for(const row of rows){if(!row.is_void&&Object.hasOwn(v,row.score_type))v[row.score_type]+=Number(row.points)}return {...v,remaining:Math.max(0,v.conduct-v.adjustment)}}
function canAccessStudent(role,actorId,studentId,{studentLinked=false,guardianLinked=false,teaches=false}={}){
 if(role==='admin'||role==='affairs')return true;
 if(role==='student')return studentLinked;
 if(role==='guardian')return guardianLinked;
 if(role==='teacher')return teaches;
 return false;
}
module.exports={ROLES,ATTENDANCE,PERIOD,id,err,saneString,ymd,weekday,bkkNow,schedule,overlap,passwordHash,freshPassword,verifyPassword,sha,token,scoreTotals,canAccessStudent};

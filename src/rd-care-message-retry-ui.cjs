'use strict';
// Preserve the same idempotency key on retry if the HTTP response was lost.
// Patches the delivered Student Affairs module, never the archived RAR source.
const MARK='RD_CARE_AFFAIRS_MESSAGE_STABLE_RETRY_V1';
function patch(source){
 const original=String(source);
 if(original.includes(MARK))return original;
 const oldSubmit=[
  '   const f=new FormData(el),button=el.querySelector(\'button[type="submit"]\');',
  '   button.disabled=true;',
  '   try{',
  "    const result=await api('/api/affairs/messages/send',{method:'POST',body:{",
  "     student_id:student.id,request_id:crypto.randomUUID(),subject:String(f.get('subject')||''),body:String(f.get('body')||'')}});"
 ].join('\n');
 const startState=original.includes("messageSent:[],messageRecipientError:'',ruleQuery:")?
  "messageSent:[],messageRecipientError:'',ruleQuery:":"messageSent:[],ruleQuery:";
 const success="    toast(result.push_devices>0?";
 const cleanup=[
  "    state.messageStudent=null;state.messageMatches=[];state.messageSearch='';",
  "    await messages();",
  "   }finally{if(button.isConnected)button.disabled=false}"
 ].join('\n');
 const history="Number(x.push_delivered)>0?'Push ตอบรับแล้ว • ยังไม่อ่าน'";
 if(![oldSubmit,startState,success,cleanup,history].every(x=>original.includes(x)))
  return original; // never install a partial patch on a different RAR variant
 const newSubmit=[
  '   const f=new FormData(el),button=el.querySelector(\'button[type="submit"]\');',
  '   if(state.messageInFlight)return;',
  "   const subject=String(f.get('subject')||'').trim();",
  "   const body=String(f.get('body')||'').trim();",
  '   const fingerprint=JSON.stringify([student.id,subject,body]);',
  '   if(state.messageRequestFingerprint!==fingerprint||!state.messageRequestId){',
  '    state.messageRequestFingerprint=fingerprint;',
  '    state.messageRequestId=crypto.randomUUID();',
  '   }',
  '   state.messageInFlight=true;',
  '   button.disabled=true;',
  '   try{',
  "    const result=await api('/api/affairs/messages/send',{method:'POST',body:{",
  '     student_id:student.id,request_id:state.messageRequestId,subject,body}});',
  "    // The server has confirmed the request; clear before refreshing history.",
  "    state.messageRequestFingerprint='';state.messageRequestId=null;"
 ].join('\n');
 return original
  .replace(startState,startState.replace('ruleQuery:',"messageRequestFingerprint:'',messageRequestId:null,messageInFlight:false,ruleQuery:"))
  .replace(oldSubmit,newSubmit)
  .replace(success,"    toast(result.already_sent?'ข้อความนี้บันทึกไว้แล้ว ไม่ได้ส่งซ้ำ':result.push_devices>0?")
  .replace(cleanup,cleanup.replace(
   "   }finally{if(button.isConnected)button.disabled=false}",
   "   }finally{state.messageInFlight=false;if(button.isConnected)button.disabled=false}"))
  .replace(history,"Number(x.push_delivered)>0?'ผู้ให้บริการรับ Push แล้ว (ยังไม่ยืนยันว่ามือถือได้รับ) • ยังไม่อ่าน'")
  +'\n/* '+MARK+' */\n';
}
module.exports={patch,MARK};

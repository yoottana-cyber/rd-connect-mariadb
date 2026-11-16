'use strict';
// Safeguard the live student/guardian module against indefinitely pending
// read-only requests. The archived source, auth, writes and API stay intact.
const MARK='RD_CARE_PORTAL_READ_TIMEOUT_V1';
function patch(name,source){
 const original=String(source);
 if(name!=='portal-ui.js'||original.includes(MARK))return original;
 const start="  const response=await fetch(API_BASE_URL+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store'});\n  const data=await response.json().catch(()=>({}));";
 if(original.split(start).length!==2){
  console.warn('RD_CARE_PORTAL_READ_TIMEOUT_LAYOUT_VARIANT');
  return original;
 }
 const replacement=`  // ${MARK}: only GET is bounded. Never retry or abort writes automatically.
  const abort=method==='GET'&&typeof AbortController==='function'?new AbortController():null;
  const timeout=abort?setTimeout(()=>abort.abort(),15000):null;
  let response,data;
  try{
   response=await fetch(API_BASE_URL+path,{method,headers,
    body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',
    ...(abort?{signal:abort.signal}:{})});
   data=await response.json().catch(()=>({}));
  }catch(error){
   if(abort?.signal.aborted)
    throw Error('หมดเวลารอข้อมูลจากโรงเรียน กรุณากดลองอีกครั้ง');
   throw error;
  }finally{if(timeout!==null)clearTimeout(timeout)};`;
 return original.replace(start,replacement);
}
module.exports={patch,MARK};

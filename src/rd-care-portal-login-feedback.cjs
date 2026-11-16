'use strict';
// Login UI only. Do not modify passwords, tokens, auth roles or cookie behavior.
const MARK='RD_CARE_PORTAL_LOGIN_FEEDBACK_V1';
function patch(name,input){
 const source=String(input);
 if(name!=='portal-ui.js'||source.includes(MARK))return source;
 const start=source.indexOf("select('#portalLoginForm').addEventListener('submit'");
 const end=source.indexOf(' function showPasswordChange()',start);
 if(start<0||end<start){
  console.warn('RD_CARE_PORTAL_LOGIN_FEEDBACK_LAYOUT_VARIANT');
  return source;
 }
 let block=source.slice(start,end);
 const begin="e.preventDefault();const form=e.currentTarget,button=form.querySelector('button');button.disabled=true;";
 if(block.split(begin).length!==2){
  console.warn('RD_CARE_PORTAL_LOGIN_FEEDBACK_SUBMIT_VARIANT');
  return source;
 }
 block=block.replace(begin,`e.preventDefault();const form=e.currentTarget,button=form.querySelector('button[type="submit"]');
    if(!button||button.disabled)return;
    button.disabled=true;
    const originalLabel=button.textContent;
    button.textContent='กำลังตรวจสอบบัญชี…';
    message('กำลังเชื่อมต่อระบบ RD Care…');`);
 // Earlier LIVE adapter already translates invalid_credentials and lockout.
 // Retain its error handling and add role/deployment-specific feedback.
 const oldCatch="}catch(error){message(error.message,true)}";
 const newCatch=`}catch(error){
     const reason=String(error?.message||'');
     const messages={
      invalid_credentials:'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง หรือบัญชียังไม่ได้รับสิทธิ์สำหรับหน้าที่เลือก',
      invalid_portal_role:'ประเภทบัญชีไม่ตรงกับหน้าที่เลือก',
      login_temporarily_locked:'มีการใส่รหัสผ่านผิดหลายครั้ง กรุณารอแล้วลองใหม่',
      invalid_login:'กรุณาตรวจสอบชื่อผู้ใช้และรหัสผ่าน',
      unknown_api:'ระบบเข้าสู่ระบบยังไม่พร้อม กรุณาติดต่อผู้ดูแลระบบ'
     };
     message(messages[reason]||reason||'ไม่สามารถเข้าสู่ระบบได้',true);
    }`;
 if(block.includes(oldCatch))block=block.replace(oldCatch,newCatch);
 else if(block.includes('const safe={')){
  block=block.replace("  invalid_login:'รูปแบบชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง'",
   "  invalid_portal_role:'ประเภทบัญชีไม่ตรงกับหน้าที่เลือก',\n  unknown_api:'บริการเข้าสู่ระบบยังไม่พร้อม กรุณาติดต่อผู้ดูแลระบบ',\n  invalid_login:'รูปแบบชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง'");
 }
 const finish="}finally{if(button.isConnected)button.disabled=false}";
 if(block.split(finish).length!==2){
  console.warn('RD_CARE_PORTAL_LOGIN_FEEDBACK_FINALLY_VARIANT');
  return source;
 }
 block=block.replace(finish,`}finally{
     if(button.isConnected){button.disabled=false;button.textContent=originalLabel;}
    }`);
 // Make a recovery route reachable without a successful account login.
 const loginForm=source.indexOf('<form id="portalLoginForm"');
 const loginFormEnd=loginForm<0?-1:source.indexOf('</form>',loginForm);
 let original=source;
 if(loginFormEnd>loginForm&&loginForm>=0){
  original=source.slice(0,loginFormEnd+7)+
   '<p class="rd-portal-help"><a href="./api/ui-recovery">หน้าเว็บค้างหรืออัปเดตไม่ได้? ซ่อมแซมหน้าเว็บ</a></p>'+
   source.slice(loginFormEnd+7);
 }
 const formStart=original.indexOf("select('#portalLoginForm').addEventListener('submit'");
 const formEnd=original.indexOf(' function showPasswordChange()',formStart);
 if(formStart<0||formEnd<formStart)return source;
 return original.slice(0,formStart)+block+original.slice(formEnd)+'\n/* '+MARK+' */\n';
}
module.exports={patch,MARK};

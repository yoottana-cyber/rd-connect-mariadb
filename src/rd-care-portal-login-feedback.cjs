'use strict';
// RD Care portal login feedback. Keep the original authentication service,
// role checks, HttpOnly cookie and CSRF bridge unchanged.
const MARK='RD_CARE_PORTAL_LOGIN_FEEDBACK_V1';
function patch(name,input){
 const source=String(input);
 if(name!=='portal-ui.js'||source.includes(MARK))return source;
 const before="e.preventDefault();const form=e.currentTarget,button=form.querySelector('button');button.disabled=true;\n    try{\n     const f=new FormData(form);";
 const after=`e.preventDefault();const form=e.currentTarget,button=form.querySelector('button[type="submit"]');
    if(!button||button.disabled)return;
    button.disabled=true;
    const originalLabel=button.textContent;
    button.textContent='กำลังตรวจสอบบัญชี…';
    message('กำลังเชื่อมต่อระบบ RD Care…');
    try{
     const f=new FormData(form);`;
 const fail="}catch(error){message(error.message,true)}finally{if(button.isConnected)button.disabled=false}\n   });\n }\n function showPasswordChange(){";
 const failNew=`}catch(error){
     const code=String(error?.message||'');
     const explanation={
      invalid_credentials:'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง หรือบัญชีนี้ไม่ได้รับสิทธิ์สำหรับหน้าที่เลือก',
      invalid_portal_role:'ประเภทบัญชีไม่ตรงกับหน้าที่เลือก กรุณาเข้าสู่ระบบตามสิทธิ์นักเรียนหรือผู้ปกครอง',
      login_temporarily_locked:'มีการใส่รหัสผ่านผิดหลายครั้ง ระบบระงับการเข้าสู่ระบบชั่วคราว กรุณาลองใหม่ภายหลัง',
      unknown_api:'บริการเข้าสู่ระบบยังไม่พร้อม กรุณาแจ้งผู้ดูแลระบบ',
      invalid_login:'กรุณาตรวจสอบรูปแบบชื่อผู้ใช้และรหัสผ่าน'
     };
     message(explanation[code]||code||'ไม่สามารถเข้าสู่ระบบได้ กรุณาลองใหม่',true);
    }finally{
     if(button.isConnected){button.disabled=false;button.textContent=originalLabel;}
    }
   });
 }
 function showPasswordChange(){`;
 if(source.split(before).length!==2||source.split(fail).length!==2){
  console.warn('RD_CARE_PORTAL_LOGIN_FEEDBACK_LAYOUT_VARIANT');return source;
 }
 return source.replace(before,after).replace(fail,failNew)+'\n/* '+MARK+' */\n';
}
module.exports={patch,MARK};

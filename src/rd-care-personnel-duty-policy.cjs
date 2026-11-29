'use strict';
// Canonical personnel duties chosen by Admin in the existing two fields.
// Do not confuse this public classification with accounts.role (auth role).
const EXECUTIVE_POSITIONS=Object.freeze({
 '1':'ผู้อำนวยการ',
 '2':'รองผู้อำนวยการ',
 '4':'ปฏิบัติหน้าที่รองผู้อำนวยการ'
});
const WORK_LEVELS=Object.freeze({'0':'บุคคลทั่วไป','3':'ครู','4':'เจ้าหน้าที่','5':'ผู้บริหาร'});
function workLevel(value){const v=String(value??'');return Object.hasOwn(WORK_LEVELS,v)?v:null}
function position(value){return value==null?'':String(value)}
function executive(level,duty){
 return workLevel(level)==='5'&&Object.hasOwn(EXECUTIVE_POSITIONS,position(duty));
}
function affairs(duty){return position(duty)==='12'}
// Position 25 is explicitly assigned by Admin to academic staff. It does not grant an account role.
function academic(level,duty){return ['3','4'].includes(workLevel(level))&&position(duty)==='25'}
function title(level,duty,accountRole){
 if(accountRole==='admin')return 'ผู้ดูแลระบบ';
 const w=workLevel(level),p=position(duty);
 if(w==='5')return EXECUTIVE_POSITIONS[p]||'ผู้บริหาร';
 if(affairs(p))return 'เจ้าหน้าที่กิจการนักเรียน';
 if(w==='4')return 'เจ้าหน้าที่';
 if(w==='0')return 'บุคคลทั่วไป';
 if(w==='3')return 'ครู';
 return accountRole==='affairs'?'ฝ่ายกิจการนักเรียน':'ครู';
}
module.exports={EXECUTIVE_POSITIONS,WORK_LEVELS,workLevel,executive,affairs,academic,title};

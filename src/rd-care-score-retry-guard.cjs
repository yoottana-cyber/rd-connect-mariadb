'use strict';
// RD Care — score submission integrity overlay. Applied to served LIVE UI only.
// The MariaDB score_bulk_requests unique actor/request UUID remains the authority.
const CONDUCT_MARK='RD_CARE_SCORE_RETRY_GUARD_V1';
const ADJUST_MARK='RD_CARE_ADJUSTMENT_RETRY_GUARD_V1';
const BLOCK_MESSAGE='คำขอบันทึกก่อนหน้ายังไม่ทราบผล กรุณาใช้รายชื่อ เกณฑ์ วันที่ และเหตุผลเดิม แล้วกดบันทึกอีกครั้งเพื่อตรวจผลคำขอเดิม หากต้องการเปลี่ยนรายการให้ตรวจประวัติก่อน';

function patchScoreRecording(source){
 const original=String(source);
 if(original.includes(CONDUCT_MARK))return original;
 const fingerprint='   const fingerprint=JSON.stringify([ids,Number(u.ruleId),u.reason,u.schoolDate]);';
 const body='   if(u.pendingFingerprint!==fingerprint||!u.pendingRequestId){';
 const complete='    u.pendingFingerprint=\'\';u.pendingRequestId=null;';
 const end='   }finally{if(button?.isConnected)button.disabled=false}';
 if([fingerprint,body,complete,end,'maxlength="300"'].some(x=>!original.includes(x))||
  original.split(fingerprint).length!==2||original.split(end).length!==2){
  console.warn('RD_CARE_SCORE_RETRY_LAYOUT_VARIANT');
  return original;
 }
 let text=original.replace(fingerprint,[
  '   const selectedRule=filtered.find(rule=>String(rule.id)===String(u.ruleId));',
  "   const detail=String(u.reason||'').trim();",
  "   const title=String(selectedRule?.name||selectedRule?.title||'');",
  "   if(detail.length>255||(isGood&&detail.length&&title.length+3+detail.length>255)){",
  "    toast('รายละเอียดคะแนนยาวเกินที่ฐานข้อมูลรองรับ กรุณาลดข้อความเพิ่มเติม',true);return;",
  '   }',
  '   const fingerprint=JSON.stringify([ids.slice().sort((a,b)=>a-b),Number(u.ruleId),u.reason,u.schoolDate]);',
  "   if(u.pendingRequestId&&u.pendingFingerprint!==fingerprint){",
  '    toast('+JSON.stringify(BLOCK_MESSAGE)+',true);return;',
  '   }'
 ].join('\n'));
 text=text.replace(body,'   if(!u.pendingRequestId){');
 text=text.replace(end,[
  '   }catch(error){',
  "    // A definite client rejection is not an ambiguous committed write.",
  "    if(Number(error?.httpStatus)>=400&&Number(error?.httpStatus)<500){",
  "     u.pendingFingerprint='';u.pendingRequestId=null;",
  "    }else toast('ยังไม่สามารถยืนยันผลบันทึกคะแนนได้ หากคำขอถูกบันทึกแล้ว การลองซ้ำด้วยข้อมูลเดิมจะไม่เพิ่มคะแนนซ้ำ กรุณาอย่าเปลี่ยนข้อมูลก่อนตรวจผล',true);",
  '    throw error;',
  '   }finally{if(button?.isConnected)button.disabled=false}'
 ].join('\n'));
 text=text.replace('id="scoreReason" name="reason" maxlength="300"',
  'id="scoreReason" name="reason" maxlength="255"');
 return text+'\n/* '+CONDUCT_MARK+' */\n';
}

function patchBehaviorAdjustment(source){
 const original=String(source);
 if(original.includes(ADJUST_MARK))return original;
 // The existing LAB adapter MUST have inserted UUID support first. Fail closed
 // if an older browser/module does not provide the idempotency contract.
 const oldPreview=[
  "    const preview=await api('/api/affairs/behavior/adjust/preview',",
  "     {method:'POST',body:{student_ids:ids,adjustment_rule_id:ruleId}});",
  "    if(!active())return;",
  "    state.preview=preview;",
  "    if(!preview.all_eligible){",
  "     toast('บางคนมีคะแนนความผิดคงเหลือไม่พอ กรุณาตรวจสอบรายชื่อ',true);",
  "     render();return;",
  "    }"
 ].join('\n');
 const oldFingerprint='    const fingerprint=JSON.stringify([ids.slice().sort((a,b)=>a-b),ruleId,state.reason]);';
 const oldRequest='    if(state.pendingFingerprint!==fingerprint||!state.pendingRequestId){state.pendingFingerprint=fingerprint;state.pendingRequestId=crypto.randomUUID()}';
 const success="    state.pendingFingerprint='';state.pendingRequestId=null;";
 const end="   }finally{if(button?.isConnected)button.disabled=false}";
 if([oldPreview,oldFingerprint,oldRequest,success,end,'maxlength="300"'].some(x=>!original.includes(x))||
  original.split(oldPreview).length!==2||original.split(oldFingerprint).length!==2){
  console.warn('RD_CARE_ADJUSTMENT_RETRY_LAYOUT_VARIANT');
  return original;
 }
 let text=original.replace(oldPreview,[
  "    const fingerprint=JSON.stringify([ids.slice().sort((a,b)=>a-b),ruleId,state.reason]);",
  "    const chosenRule=state.rules.find(item=>Number(item.id)===ruleId);",
  "    const detail=String(state.reason||'').trim();",
  "    const label=String(chosenRule?.name||'');",
  "    if(detail.length>255||(detail.length&&label.length+3+detail.length>255)){",
  "     toast('รายละเอียดการปรับพฤติกรรมยาวเกินที่ฐานข้อมูลรองรับ กรุณาลดข้อความ',true);return;",
  "    }",
  "    if(state.pendingRequestId&&state.pendingFingerprint!==fingerprint){",
  '     toast('+JSON.stringify(BLOCK_MESSAGE)+',true);return;',
  '    }',
  '    // When a POST response was lost, the ledger may already be updated.',
  '    // Do not re-preview the reduced balance: replay the original UUID directly.',
  '    if(!state.pendingRequestId){',
  ...oldPreview.split('\n').map(x=>' '+x),
  '    }'
 ].join('\n'));
 const duplicate='\n'+oldFingerprint;
 if(!text.includes(duplicate))throw Error('adjustment_fingerprint_replacement_failed');
 const last=text.lastIndexOf(duplicate);
 if(last<0)throw Error('adjustment_fingerprint_missing');
 text=text.slice(0,last)+text.slice(last+duplicate.length);
 text=text.replace(oldRequest,
  "    if(!state.pendingRequestId){state.pendingFingerprint=fingerprint;state.pendingRequestId=crypto.randomUUID()}");
 text=text.replace(end,[
  '   }catch(error){',
  '    if(Number(error?.httpStatus)>=400&&Number(error?.httpStatus)<500){',
  "     state.pendingFingerprint='';state.pendingRequestId=null;",
  "    }else toast('ยังไม่สามารถยืนยันผลการปรับพฤติกรรมได้ กรุณาลองข้อมูลเดิมอีกครั้งเพื่อตรวจคำขอเดิม อย่าเพิ่งเปลี่ยนรายชื่อหรือเกณฑ์',true);",
  '    throw error;',
  '   }finally{if(button?.isConnected)button.disabled=false}'
 ].join('\n'));
 text=text.replace('id="adjustmentReason" name="reason" maxlength="300"',
  'id="adjustmentReason" name="reason" maxlength="255"');
 return text+'\n/* '+ADJUST_MARK+' */\n';
}
module.exports={patchScoreRecording,patchBehaviorAdjustment,CONDUCT_MARK,ADJUST_MARK,BLOCK_MESSAGE};

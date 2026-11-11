'use strict';
// Live-only DOM adapter: keep immutable legacy-original-web assets byte-for-byte.
// Every change is atomic for its module and fails closed on an unknown source revision.
const MARK='RD_CARE_STALE_SCHEDULE_GRADE_HEAD_V1';
const PAIRS={
  "affairs-people-table.js": [
    [
      "'<form class=\"rd-affairs-person\" data-affairs-head=\"'+grade+'\">'+",
      "'<form class=\"rd-affairs-person\" data-affairs-head=\"'+grade+'\" data-expected-head=\"'+\n    (Number(headFor(grade)?.teacher_user_id)||'')+'\">'+"
    ]
  ],
  "student-affairs.js": [
    [
      "grade:Number(el.dataset.affairsHead),teacher_user_id:value",
      "grade:Number(el.dataset.affairsHead),teacher_user_id:value,\n     expected_teacher_user_id:Number(el.dataset.expectedHead)||null"
    ]
  ],
  "my-timetable.js": [
    [
      "const periodName=slot=>slot.period===slot.end_period?String(slot.period):slot.period+'-'+slot.end_period;",
      "const periodName=slot=>slot.period===slot.end_period?String(slot.period):slot.period+'-'+slot.end_period;\nconst lessonSnapshot=slot=>({classroom_id:Number(slot.classroom_id),\n day_of_week:Number(slot.day_of_week),period_start:Number(slot.period_start),\n period_end:Number(slot.period_end),subject_code:String(slot.subject_code),subject:String(slot.subject)});"
    ],
    [
      "      subject_code:String(data.get('subject_code')).trim(),subject:String(data.get('subject')).trim()};\n    await api(editId?'/api/my-timetable/'+editId+'/update':'/api/my-timetable',{method:'POST',body:payload});",
      "      subject_code:String(data.get('subject_code')).trim(),subject:String(data.get('subject')).trim()};\n    if(editId){\n     const previous=lessons.find(row=>row.id===editId);\n     if(!previous)throw Error('ไม่พบตารางสอนเดิม กรุณาโหลดข้อมูลใหม่');\n     payload.expected=lessonSnapshot(previous);\n    }\n    await api(editId?'/api/my-timetable/'+editId+'/update':'/api/my-timetable',{method:'POST',body:payload});"
    ],
    [
      "await api('/api/my-timetable/'+lesson.id+'/archive',{method:'POST',body:{}});",
      "await api('/api/my-timetable/'+lesson.id+'/archive',{method:'POST',body:{expected:lessonSnapshot(lesson)}});"
    ]
  ]
};
function patch(name,input){
 const text=String(input);
 const pairs=PAIRS[name];if(!pairs||text.includes(MARK))return text;
 if(pairs.some(([needle])=>text.split(needle).length!==2)){
  console.warn('RD_CARE_SCHEDULE_HEAD_UI_LAYOUT_VARIANT',name);
  return text;
 }
 let out=text;
 for(const [needle,replacement] of pairs)out=out.replace(needle,replacement);
 return out+'\n/* '+MARK+' */\n';
}
module.exports={patch,MARK};

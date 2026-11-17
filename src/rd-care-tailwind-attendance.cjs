'use strict';
/*
 * Phase 2: only add existing, precompiled Tailwind v4 utility classes to the
 * LIVE staff attendance view. The RAR source, statuses, event handlers,
 * attendance draft protection, record date and backend authorization stay
 * unchanged. Never touch the .pill class: updateAttendanceControls reassigns
 * className when a teacher selects a status.
 */
const MARK='RD_CARE_TAILWIND_ATTENDANCE_V1';
function patch(name,input){
 const js=String(input);
 if(name!=='app.js'||js.includes(MARK))return js;
 const start=js.indexOf('function renderAttendance(){');
 const end=js.indexOf('\nfunction updateAttendanceControls(){',start);
 if(start<0||end<=start||!js.includes('RD_CARE_ATTENDANCE_STAGED_V1')){
  console.warn('RD_CARE_TW_ATTENDANCE_RENDER_NOT_FOUND');
  return js;
 }
 let render=js.slice(start,end);
 const substitutions=[
  ['<div class="student" data-id="${s.id}">',
   '<div class="student tw:min-w-0 tw:!rounded-2xl tw:!p-4" data-id="${s.id}">'],
  ['<div class="pills">',
   '<div class="pills tw:min-w-0">'],
  ['mount(\`<section class="stack">',
   'mount(\`<section class="stack tw:font-sarabun tw:min-w-0 tw:space-y-4">'],
  ['<div class="card stack">',
   '<div class="card stack tw:min-w-0 tw:!rounded-2xl tw:!p-5 tw:!shadow-sm">'],
  ['<div class="row between">',
   '<div class="row between tw:min-w-0 tw:!gap-4">'],
  ['<div class="attendance-list">',
   '<div class="attendance-list tw:min-w-0">'],
  ['<section class="teaching-note-card"',
   '<section class="teaching-note-card tw:!rounded-2xl tw:!p-4"'],
  ['class="rd-attendance-draft-notice">',
   'class="rd-attendance-draft-notice tw:!rounded-xl tw:!p-4">'],
  ['id="markAll" class="button ghost"',
   'id="markAll" class="button ghost tw:!rounded-xl tw:focus-visible:!outline-2 tw:focus-visible:!outline-offset-2"'],
  ['id="saveAttendance" class="button full"',
   'id="saveAttendance" class="button full tw:!rounded-xl tw:!min-h-12 tw:focus-visible:!outline-2 tw:focus-visible:!outline-offset-2"']
 ];
 const required=[1,1,1,2,1,1,1,1,1,1];
 if(substitutions.some(([old],i)=>render.split(old).length-1!==required[i])){
  console.warn('RD_CARE_TW_ATTENDANCE_LAYOUT_VARIANT');
  return js; // fail-safe: never lose a working attendance screen
 }
 for(const [old,newValue] of substitutions)render=render.replaceAll(old,newValue);
 return js.slice(0,start)+render+js.slice(end)+'\n/* '+MARK+' */\n';
}
module.exports={patch,MARK};

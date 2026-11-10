'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const Live=require('../src/legacy-live-ui.cjs');
const Guard=require('../src/rd-care-attendance-draft-guard.cjs');
const archive=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/app.js'),'utf8');
const served=Live.cleanLiveUi('app.js',archive);
const strip=source=>source.replace(/^import .*?;\s*$/gm,'').replace(/^export /gm,'');

test('LIVE staff attendance protects unsaved teaching notes on period date change',()=>{
 assert.match(served,/RD_CARE_ATTENDANCE_DATE_DRAFT_GUARD_V1/);
 assert.doesNotMatch(archive,/RD_CARE_ATTENDANCE_DATE_DRAFT_GUARD_V1/);
 assert.equal(Live.cleanLiveUi('app.js',served),served);
 assert.doesNotThrow(()=>new Function(strip(served)));
 const section=served.slice(served.indexOf('function renderAttendance(){'),
  served.indexOf('function updateAttendanceControls(){'));
 assert.match(section,/if\(!confirmAttendanceExit\(\)\)\{e\.target\.value=state\.date;return\}/);
 assert.match(section,/state\.date=e\.target\.value;state\.slotId=null;await loadAttendance\(\)/);
 // The already guarded empty-timetable handler must remain untouched.
 assert.match(served,/if\(!confirmAttendanceExit\(\)\)\{e\.target\.value=state\.date;return\}\s*state\.date=e\.target\.value;state\.slotId=null;await loadAttendance\(\)/);
});
function harness(permission){
 const section=served.slice(served.indexOf('function renderAttendance(){'),
  served.indexOf('function updateAttendanceControls(){'));
 const start=section.indexOf(" $('#periodDay')?.addEventListener('change',");
 const end=section.indexOf("\n $('#slot')?.addEventListener",start);
 assert.ok(start>=0&&end>start,'period date listener exists inside attendance screen');
 const code=section.slice(start,end).trim();
 const state={date:'2026-11-09',slotId:55,teachingNote:'บันทึกกิจกรรมที่ยังไม่บันทึก'};
 const input={value:'2026-11-10'},listeners=new Map();
 let checks=0,load=0;
 const safeRun=cb=>cb();
 const dollar=selector=>selector==='#periodDay'?{
  addEventListener:(type,cb)=>listeners.set(type,cb)
 }:null;
 new Function('$','safeRun','state','confirmAttendanceExit','loadAttendance',code)(
  dollar,safeRun,state,()=>{checks++;return permission},async()=>{load++});
 return {state,input,checks:()=>checks,loads:()=>load,listener:listeners.get('change')};
}
test('canceling date change preserves unsaved attendance draft and restores old picker value',async()=>{
 const h=harness(false);
 await h.listener({target:h.input});
 assert.equal(h.checks(),1);
 assert.equal(h.loads(),0);
 assert.equal(h.state.date,'2026-11-09');
 assert.equal(h.state.slotId,55);
 assert.equal(h.input.value,'2026-11-09');
 assert.equal(h.state.teachingNote,'บันทึกกิจกรรมที่ยังไม่บันทึก');
});
test('confirming date change reloads exactly once and clears prior timetable selection',async()=>{
 const h=harness(true);
 await h.listener({target:h.input});
 assert.equal(h.checks(),1);
 assert.equal(h.loads(),1);
 assert.equal(h.state.date,'2026-11-10');
 assert.equal(h.state.slotId,null);
});
test('unknown older staff layout is returned unchanged instead of partially patched',()=>{
 const old="export const legacy=true;";
 assert.equal(Guard.patchAttendanceDraftGuard(old),old);
});

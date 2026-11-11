'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const Live=require('../src/legacy-live-ui.cjs');
const UI=require('../src/rd-care-period-report-ui.cjs');
const original=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/period-center.js'),'utf8');
const served=Live.cleanLiveUi('period-center.js',original);
test('course report column does not invent a zero for unrecorded period lateness',()=>{
 assert.match(served,/RD_CARE_PERIOD_REPORT_LATE_NOT_TRACKED_V1/);
 assert.match(served,/สายรายคาบ\*/);
 assert.match(served,/สถานะมาสายเก็บในรายวัน ไม่ใช่รายคาบ/);
 assert.match(served,/title="ยังไม่มีการบันทึกสถานะมาสายแยกรายคาบ">—/);
 assert.doesNotMatch(served,/<td>\$\{number\(x\.late\)\}<\/td>/);
 assert.equal(UI.patch(served),served);
 assert.equal(Live.cleanLiveUi('period-center.js',served),served);
 assert.match(original,/<td>\$\{number\(x\.late\)\}<\/td>/);
 assert.doesNotThrow(()=>new Function(served.replace(/^import .*?;\s*$/gm,'').replace(/^export /gm,'')));
});
test('unexpected asset layout remains unchanged rather than partially rewriting the report',()=>{
 const altered=original.replace('เฉพาะรายการไม่เข้าคาบ มาสาย และลาในช่วงที่เลือก','different');
 assert.equal(UI.patch(altered),altered);
});

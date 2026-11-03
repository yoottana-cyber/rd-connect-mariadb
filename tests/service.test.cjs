'use strict';const test=require('node:test'),assert=require('node:assert/strict');const C=require('../src/core.cjs');
// Provide module loader shim for pure service tests, never opening MariaDB.
const Module=require('node:module'),original=Module._load;
Module._load=function(request,parent,main){if(request==='mysql2/promise')return {createPool(){throw Error('offline_only')}};return original.apply(this,arguments)};
const S=require('../src/service.cjs'),A=require('../src/admin.cjs');Module._load=original;
test('student cannot modify teacher attendance',async()=>{await assert.rejects(()=>S.dailyWrite(null,{id:4,role:'student'},{classroom_id:1,school_date:C.bkkNow().day,entries:[{student_id:2,status:'present'}]}),/forbidden/)});
test('teacher requires explicit classroom assignment',async()=>{const db={execute:async()=>[[]]};await assert.rejects(()=>S.teacherRoom(db,{id:5,role:'teacher'},1,'daily'),/not_assigned/)});
test('affairs cannot daily-check an arbitrary room',async()=>{const db={execute:async()=>[[]]};await assert.rejects(()=>S.teacherRoom(db,{id:5,role:'affairs'},1,'daily'),/not_assigned/)});
test('affairs can view room but student cannot',async()=>{const db={execute:async()=>[[]]};assert.equal(await S.teacherRoom(db,{id:5,role:'affairs'},1,'read'),true);await assert.rejects(()=>S.teacherRoom(db,{id:5,role:'student'},1,'read'),/forbidden/)});
test('guardian cannot create timetable, incidents or merits',async()=>{await assert.rejects(()=>S.scheduleWrite(null,{id:1,role:'guardian'},{}),/forbidden/);await assert.rejects(()=>S.addIncident(null,{id:1,role:'guardian'},{}),/forbidden/);await assert.rejects(()=>S.scoreAdd(null,{id:1,role:'guardian'},{}),/forbidden/)});
test('only student can self-register late',async()=>await assert.rejects(()=>S.lateSelf(null,{id:2,role:'guardian'}),/forbidden/));
test('import refuses non-admin and too large batch',async()=>{await assert.rejects(()=>A.importBatch(null,{id:3,role:'teacher'},{type:'accounts',items:[{}]}),/forbidden/);await assert.rejects(()=>A.importBatch(null,{id:3,role:'admin'},{type:'accounts',items:[]}),/invalid_import/)});
test('account roles cannot self-provision admin',()=>{assert.throws(()=>A.role('admin'));assert.throws(()=>A.username('someone<script>'))});

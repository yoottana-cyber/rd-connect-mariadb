'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const Live=require('../src/legacy-live-ui.cjs');
const Policy=require('../src/legacy-notification-policy-live.cjs');
const D=require('../src/database.cjs');
const root=path.resolve(__dirname,'..');
test('served portal has student and guardian notification history and opt-in event controls without changing archived sources',()=>{
 const original=fs.readFileSync(path.join(root,'legacy-original-web/portal-ui.js'),'utf8');
 const adapted=Live.cleanLiveUi('portal-ui.js',original);
 assert.match(adapted,/RD_CARE_PORTAL_PUSH_HISTORY_V1/,'portal adapter must match served source');
 assert.match(adapted,/notificationHistoryMarkup/);
 assert.match(adapted,/notificationSettingsMarkup/);
 assert.match(adapted,/data-portal-notice-pref/);
 assert.match(adapted,/\/api\/notification-preferences/);
 assert.match(adapted,/\/api\/notifications/);
 assert.match(adapted,/warning_number/);
 assert.match(adapted,/points_applied/);
 assert.match(adapted,/data-portal-panel='alerts'/,'students should see an alerts tab');
 assert.match(original,/guardian\?\x60<section class="rd-portal-panel" data-portal-panel="truancyHistory">/);
 const check=spawnSync(process.execPath,['--input-type=module','--check'],{
  input:adapted,encoding:'utf8',timeout:10000});
 assert.equal(check.status,0,check.stderr?.slice(0,1500));
 assert.equal(Live.cleanLiveUi('portal-ui.js',adapted),adapted,'idempotent served module');
});
test('school Admin UI has bulk enable/disable controls, and still displays per-event switches',()=>{
 const source=fs.readFileSync(path.join(root,'legacy-original-web/admin-notification-policy.js'),'utf8');
 const adapted=Live.cleanLiveUi('admin-notification-policy.js',source);
 assert.match(adapted,/RD_CARE_PUSH_BULK_V1/);
 assert.match(adapted,/data-push-all/);
 assert.match(adapted,/admin\/notification-preferences\/all/);
 assert.match(adapted,/data-push-policy/);
 const check=spawnSync(process.execPath,['--input-type=module','--check'],{
  input:adapted,encoding:'utf8',timeout:10000});
 assert.equal(check.status,0,check.stderr?.slice(0,1500));
});
test('bulk school notification toggle requires Admin, is atomic, and never requeues old jobs',async()=>{
 const before={tx:D.tx,log:D.log};
 const calls=[];
 D.tx=async(_pool,cb)=>{
  const db={execute:async(sql,args=[])=>{calls.push({sql,args});return [{affectedRows:1}]}};
  return cb(db);
 };
 D.log=async(_db,user,action,entity,id)=>{calls.push({action,user,entity,id})};
 try{
  await assert.rejects(()=>Policy.saveAll({}, {id:4,role:'teacher'},{enabled:true}),
   {status:403});
  await assert.rejects(()=>Policy.saveAll({}, {id:1,role:'admin'},{enabled:1}),
   {status:400});
  assert.equal(calls.length,0);
  const on=await Policy.saveAll({}, {id:1,role:'admin'},{enabled:true});
  assert.equal(on.updated,7);
  assert.equal(on.delivery_confirmed,false);
  assert.equal(calls.filter(c=>c.sql?.startsWith('INSERT INTO app_settings')).length,7);
  assert.equal(calls.some(c=>c.sql?.includes('UPDATE notification_outbox')),false);
  assert.equal(calls.some(c=>c.sql?.includes('state=\\'queued\\'')),false);
  const off=await Policy.saveAll({}, {id:1,role:'admin'},{enabled:false});
  assert.equal(off.enabled,false);
  assert.equal(calls.filter(c=>c.sql?.includes("UPDATE notification_outbox SET state='failed'")).length,1);
  assert.ok(calls.some(c=>c.action==='school_push_all_enabled'));
  assert.ok(calls.some(c=>c.action==='school_push_all_disabled'));
 }finally{Object.assign(D,before)}
});
test('account event switches are scoped to authenticated portal accounts and do not enable device consent',()=>{
 const bridge=fs.readFileSync(path.join(root,'src/legacy-compat-preview.js'),'utf8');
 const server=fs.readFileSync(path.join(root,'src/server.cjs'),'utf8');
 assert.match(bridge,/route==='notification-preferences'/);
 assert.match(bridge,/portal\/auth\/me/);
 assert.match(bridge,/upstream\('notification-preferences','POST'/);
 assert.match(server,/WHERE account_id=\?/);
 assert.match(server,/attendance_reminder/);
 assert.match(server,/notification_outbox WHERE recipient_id=\?/);
 const devices=fs.readFileSync(path.join(root,'src/legacy-push-delivery-live.cjs'),'utf8');
 assert.match(devices,/COALESCE\(n.enabled,1\)=1/);
});

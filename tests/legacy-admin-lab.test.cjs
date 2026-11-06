'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../src/core.cjs'),L=require('../src/legacy-admin-lab.cjs');
function pool(role='teacher',active=1){
 const calls=[],current={id:4,username:'lab_t4',display_name:'LAB',role,active},db={
  async beginTransaction(){calls.push('begin')},
  async commit(){calls.push('commit')},
  async rollback(){calls.push('rollback')},
  release(){calls.push('release')},
  async execute(sql,args=[]){
   calls.push({sql,args});
   if(sql.startsWith('SELECT id,role,active FROM accounts')||sql.startsWith('SELECT id,username,role,active FROM accounts'))return [[current]];
   return [[]];
  }
 };
 return {p:{async getConnection(){return db}},calls,current};
}
test('admin can update teacher display, activate affairs capability and revoke sessions atomically',async()=>{
 const {p,calls}=pool();
 const result=await L.updateUser(p,{id:1,role:'admin'},4,{
  display_name:'ครูตัวอย่าง',active:1,student_affairs:true
 });
 assert.equal(result.role,'affairs');
 assert.equal(result.active,1);
 const update=calls.find(x=>typeof x==='object'&&x.sql.startsWith('UPDATE accounts'));
 assert.deepEqual(update.args,['ครูตัวอย่าง',1,'affairs','4']);
 assert.ok(calls.some(x=>x.sql?.includes('DELETE FROM sessions WHERE account_id')));
 assert.ok(calls.some(x=>x.sql?.includes('INSERT INTO audit_logs')));
 assert.ok(calls.includes('commit'));
 assert.ok(!calls.includes('rollback'));
});
test('account disable requires exact username, revokes sessions and preserves history',async()=>{
 const a=pool(),actor={id:1,role:'admin'};
 await assert.rejects(()=>L.disableUser(a.p,actor,4,'wrong'),{code:'confirmation_username_mismatch'});
 assert.ok(a.calls.includes('rollback'));
 assert.ok(!a.calls.some(x=>x.sql?.startsWith('UPDATE accounts')));
 const r=await L.disableUser(a.p,actor,4,'lab_t4');
 assert.equal(r.archived,true);assert.equal(r.history_retained,true);
 assert.ok(a.calls.some(x=>x.sql?.startsWith('UPDATE accounts SET active=0')));
 assert.ok(a.calls.some(x=>x.sql?.includes('DELETE FROM sessions')));
 assert.ok(!a.calls.some(x=>x.sql?.startsWith('DELETE FROM accounts')));
});
test('admin module rejects teacher, self-change, admin target, extra fields and malformed active',async()=>{
 const a=pool('teacher');
 await assert.rejects(()=>L.updateUser(a.p,{id:2,role:'teacher'},4,{display_name:'x',active:1}),{code:'forbidden'});
 await assert.rejects(()=>L.updateUser(a.p,{id:4,role:'admin'},4,{display_name:'x',active:1}),{code:'cannot_change_own_account'});
 await assert.rejects(()=>L.updateUser(a.p,{id:1,role:'admin'},4,{display_name:'x',active:1,teacher_id:1}),{code:'invalid_account_update'});
 await assert.rejects(()=>L.updateUser(a.p,{id:1,role:'admin'},4,{display_name:'x',active:2}),{code:'invalid_account_status'});
 const b=pool('admin');
 await assert.rejects(()=>L.disableUser(b.p,{id:1,role:'admin'},4,'lab_t4'),{code:'protected_or_missing_account'});
 assert.ok(!b.calls.some(x=>x.sql?.startsWith('UPDATE accounts')));
});
test('server keeps every legacy admin write disabled by default, behind authenticated CSRF',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const source=fs.readFileSync(path.resolve(__dirname,'../src/server.cjs'),'utf8');
 const route=source.indexOf("if(req.method==='POST'&&(uri.pathname==='/api/legacy-preview/admin/students'");
 const auth=source.indexOf("const u=await activeAccount(db,req)");
 assert.ok(route>auth);
 assert.match(source.slice(route,route+900),/!writeEnabled\(cfg,'admin'\)/);
 assert.match(source.slice(route,route+1000),/S\.admin\(u\)/);
});

'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),
 Policy=require('../src/legacy-score-policy-lab.cjs');
const admin={id:1,role:'admin'},affairs={id:2,role:'affairs'},teacher={id:3,role:'teacher'};
function setup(){
 const state={merit:[{id:1,code:'G01',title:'ทำความดี',points:7,active:1}],
  adjust:[{id:2,code:'A02',title:'ปรับพฤติกรรม',points:5,active:1}],
  audits:[],commits:0,rollbacks:0,updates:0};
 const clone=()=>structuredClone({merit:state.merit,adjust:state.adjust,audits:state.audits});
 const db={async beginTransaction(){state.before=clone()},
  async commit(){state.commits++;delete state.before},
  async rollback(){state.rollbacks++;Object.assign(state,state.before);delete state.before},
  release(){},
  async execute(sql,args=[]){
   if(sql.includes("TABLE_NAME IN ('merit_rules','score_bulk_requests','merit_awards')"))
    return [[{TABLE_NAME:'merit_rules'},{TABLE_NAME:'score_bulk_requests'},{TABLE_NAME:'merit_awards'}]];
   if(sql.includes("TABLE_NAME IN ('adjustment_rules','adjustment_awards')"))
    return [[{TABLE_NAME:'adjustment_rules'},{TABLE_NAME:'adjustment_awards'}]];
   if(sql.startsWith('SELECT id,code,title,category,points,warnings_free,active FROM conduct_rules'))
    return [[{id:10,code:'C01',title:'ความผิดเล็กน้อย',category:'minor',points:5,warnings_free:2,active:1}]];
   if(sql.startsWith('SELECT id,code,title,points,active FROM merit_rules'))
    return [state.merit];
   if(sql.startsWith('SELECT id,code,title,points,active FROM adjustment_rules'))
    return [state.adjust];
   if(sql.startsWith('SELECT id,active FROM merit_rules'))
    return [state.merit.filter(x=>String(x.id)===String(args[0])).map(x=>({...x}))];
   if(sql.startsWith('SELECT id,active FROM adjustment_rules'))
    return [state.adjust.filter(x=>String(x.id)===String(args[0])).map(x=>({...x}))];
   if(sql.startsWith('UPDATE merit_rules SET active=')){
    state.updates++;state.merit[0].active=args[0];return [{}];
   }
   if(sql.startsWith('UPDATE adjustment_rules SET active=')){
    state.updates++;state.adjust[0].active=args[0];return [{}];
   }
   if(sql.startsWith('INSERT INTO audit_logs')){state.audits.push(args);return [{}]}
   throw Error('unexpected '+sql);
  }
 };
 return {state,db,pool:{async getConnection(){return db}}};
}
test('policy catalog is strictly admin/affairs and does not hide inactive approved criteria',async()=>{
 const r=setup();
 const c=await Policy.catalog(r.db,admin);
 assert.equal(c.merit_available,true);assert.equal(c.adjustment_available,true);
 assert.equal(c.conduct[0].warnings_free,2);
 assert.equal(c.merit[0].points,7);
 assert.equal(c.adjustment[0].points,5);
 assert.equal((await Policy.catalog(r.db,affairs)).merit.length,1);
 await assert.rejects(()=>Policy.catalog(r.db,teacher),{code:'forbidden'});
 assert.equal(r.state.audits.length,0);
});
test('suspending and reactivating a criterion preserves the original row and creates audit logs',async()=>{
 const r=setup();
 const off=await Policy.setActive(r.pool,admin,'merit',1,{active:false});
 assert.equal(off.changed,true);assert.equal(off.active,0);
 assert.equal(r.state.merit[0].active,0);
 const repeat=await Policy.setActive(r.pool,admin,'merit',1,{active:false});
 assert.equal(repeat.changed,false);
 assert.equal(r.state.updates,1);
 const on=await Policy.setActive(r.pool,affairs,'merit',1,{active:true});
 assert.equal(on.changed,true);
 const adjust=await Policy.setActive(r.pool,admin,'adjustment',2,{active:false});
 assert.equal(adjust.active,0);
 assert.equal(r.state.audits.length,3);
 assert.equal(r.state.commits,4);
});
test('policy writer rejects teachers, invalid states, missing rules or unsupported kinds',async()=>{
 const r=setup();
 await assert.rejects(()=>Policy.setActive(r.pool,teacher,'merit',1,{active:false}),{code:'forbidden'});
 await assert.rejects(()=>Policy.setActive(r.pool,admin,'conduct',1,{active:false}),{code:'invalid_policy_kind'});
 await assert.rejects(()=>Policy.setActive(r.pool,admin,'merit',1,{active:0}),{code:'invalid_policy_state'});
 await assert.rejects(()=>Policy.setActive(r.pool,admin,'adjustment',99,{active:false}),{code:'policy_rule_not_found'});
 assert.equal(r.state.updates,0);assert.equal(r.state.audits.length,0);
});

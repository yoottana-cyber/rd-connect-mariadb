'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Module=require('node:module');
const oldLoad=Module._load;
Module._load=function(request,parent,isMain){if(request==='mysql2/promise')return {createPool:()=>{throw Error('offline pool not allowed')}};return oldLoad.call(this,request,parent,isMain)};
let safety;try{({safety}=require('../scripts/rd-live-check.cjs'))}finally{Module._load=oldLoad}
const env={RD_DB_HOST:'localhost',RD_DB_PORT:'3306',RD_DB_NAME:'ratsadaa_rebuild_lab',RD_DB_USER:'lab_user',RD_DB_PASSWORD:'not-a-real-secret',RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',RD_APP_SECRET:'x'.repeat(60)};
test('target guard allows exact isolated LAB only',()=>assert.equal(safety(env).db.database,'ratsadaa_rebuild_lab'));
test('target guard refuses legacy database',()=>assert.throws(()=>safety({...env,RD_DB_NAME:'ratsadaa_connect_lab'})));
test('target guard refuses any other lab database',()=>assert.throws(()=>safety({...env,RD_DB_NAME:'ratsadaa_unexpected_lab'}),/unexpected_lab_target/));
test('target guard refuses changing application mount',()=>assert.throws(()=>safety({...env,RD_APP_MOUNT:'/web/rd-connect'}),/unexpected_lab_target/));
test('target guard refuses changing origin',()=>assert.throws(()=>safety({...env,RD_PUBLIC_ORIGIN:'https://rd-connect.ratsada.ac.th'}),/unexpected_lab_target/));

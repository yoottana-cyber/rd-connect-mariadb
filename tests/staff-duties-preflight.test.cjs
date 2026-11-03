'use strict';
const t=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs');
const Module=require('node:module'),old=Module._load;
Module._load=function(n,p,m){if(n==='mysql2/promise')return {createPool(){throw Error('offline')}};return old.apply(this,arguments)};
const script=require('../scripts/duties-preflight.cjs');Module._load=old;
const env={RD_DB_HOST:'localhost',RD_DB_NAME:'ratsadaa_rebuild_lab',RD_DB_USER:'dummy',RD_DB_PASSWORD:'dummy'};
t('staff duties preparation is read only and LAB-only',()=>{
 a.equal(script.guard(env).database,'ratsadaa_rebuild_lab');
 a.throws(()=>script.guard({...env,RD_DB_NAME:'ratsadaa_connect_lab'}));
 a.throws(()=>script.guard({...env,RD_DB_NAME:'ratsadaa_prod'}));
});
t('proposed duties SQL has 2 tables, exactly 4 foreign keys, no destructive commands',()=>{
 const sql=fs.readFileSync(require.resolve('../db/002_staff_duties.sql'),'utf8');
 a.equal((sql.match(/CREATE TABLE /g)||[]).length,2);
 a.equal((sql.match(/FOREIGN KEY\(/g)||[]).length,4);
 a.match(sql,/CREATE TABLE staff_affairs_assignments/);
 a.match(sql,/CREATE TABLE grade_level_heads/);
 a.match(sql,/grade BETWEEN 1 AND 6/);
 a.doesNotMatch(sql,/\bDROP\b|\bTRUNCATE\b|\bDELETE FROM\b/i);
});
t('proposed schema cannot be run by a package script yet',()=>{
 const pkg=JSON.parse(fs.readFileSync(require.resolve('../package.json'),'utf8'));
 a.equal(Object.keys(pkg.scripts).some(x=>/duties:install|staff:install/.test(x)),false);
});

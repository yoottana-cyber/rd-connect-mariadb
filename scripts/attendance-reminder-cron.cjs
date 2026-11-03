'use strict';
// LAB ONLY, opt-in. Schedule manually via DirectAdmin Cron; never auto-start.
const D=require('../src/database.cjs'),M=require('../src/attendance-monitor.cjs');
const CONFIRM='ALLOW_REBUILD_LAB_SYNTHETIC_REMINDERS_ONLY';
function guard(env){D.settings(env);if(env.RD_DB_NAME!=='ratsadaa_rebuild_lab'||env.RD_REMINDER_CONFIRM!==CONFIRM)throw Error('lab_reminder_confirmation_required')}
async function run(env=process.env,deps={}){guard(env);const p=(deps.pool||D.pool)(env);try{return await M.automaticRun(p)}finally{await p.end()}}
if(require.main===module)run().then(x=>console.log('RD_REMINDER_LAB_REPORT='+JSON.stringify(x))).catch(e=>{console.error('RD_REMINDER_BLOCKED '+(/^[a-z0-9_]+$/.test(e.message)?e.message:'reminder_error'));process.exitCode=1});
module.exports={CONFIRM,guard,run};

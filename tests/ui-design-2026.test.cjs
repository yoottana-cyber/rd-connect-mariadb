'use strict';
// Offline static smoke checks for RD CONNECT REBUILD UI. No DB/network calls.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const js=read('public/app.js'),css=read('public/style.css'),html=read('public/index.html');
test('RD CONNECT visual source and login UI are present',()=>{
 assert.match(js,/function loginView\(/);
 for(const name of ['บุคลากร','นักเรียน','ผู้ปกครอง'])assert.ok(js.includes(name));
 assert.match(js,/data-form=\\?"login/);
 assert.match(js,/login-role:/);
 assert.match(html,/style\.css\?v=ui20261103/);
 assert.ok(html.includes('legacy-parity.css?v=legacy20261104'));
});
test('desktop sidebar, search, collapse and accessible mobile menu exist',()=>{
 for(const needle of ['data-nav-search','sidebar-collapse','mobile-more','mobile-close','aria-modal','mobile-sheet','navItems()'])assert.ok(js.includes(needle),needle);
 for(const needle of ['.sidebar','.nav-group','.mobile-bar','.mobile-sheet','@media(max-width:780px)'])assert.ok(css.includes(needle),needle);
});
test('dashboard quick actions and role boundaries remain server-authorized',()=>{
 for(const needle of ['data-action','quickCard(','/api/dashboard','/api/me','/api/admin/accounts','/api/attendance/daily'])assert.ok(js.includes(needle),needle);
 assert.ok(js.includes("if(r==='admin')nav.push("));
 for(const name of ['admin:students','admin:portal-students','admin:portal-guardians','lateGate','scoreMonitor'])assert.ok(js.includes(name),name);
 assert.match(js,/CSRF|X-RD-CSRF/);
});
test('ui preserves reduced motion, focus outlines and offline-safe resources',()=>{
 assert.match(css,/prefers-reduced-motion/);
 assert.match(css,/:focus-visible/);
 assert.doesNotMatch(css,/@import\s+url\(https?:/i);
 assert.doesNotMatch(html,/<script[^>]*src=["']https?:/i);
});
test('server whitelists original-style UI assets',()=>{
 const server=read('src/server.cjs');
 for(const name of ['index.html','app.js','style.css','legacy-parity.css','brand.png'])assert.ok(server.includes(name),name);
 assert.match(server,/Content-Security-Policy/);
});

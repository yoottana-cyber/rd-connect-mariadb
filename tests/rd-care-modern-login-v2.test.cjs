'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const css=read('src/rd-care-modern-school-v2.css');
const original=read('legacy-original-web/app.js');
const preview=read('src/legacy-preview.cjs');

test('staff login redesign is scoped to the real login form and does not alter identity or session behavior',()=>{
 const marker='RD Care V2 Staff Sign-in';
 assert.equal(css.split(marker).length,2);
 assert.match(css,/\.login-wrap:has\(> \.login-card #loginForm\)/);
 assert.match(css,/\.login-wrap>\.login-card:has\(#loginForm\)/);
 assert.match(css,/grid-template-areas:"brand content" "brand credit"/);
 assert.match(css,/\.login-card:has\(#loginForm\)>\.login-brand/);
 assert.match(css,/\.login-card:has\(#loginForm\)>\.login-content/);
 assert.match(css,/\.login-card:has\(#loginForm\)>\.login-credit/);
 assert.doesNotMatch(css.split(marker)[1],/display:none!important[^\n]*(?:#loginForm|#rememberStaff|login-install)/);
 for(const id of ['loginForm','username','password','rememberStaff','loginInstallApp','staffBackToChoice']){
  assert.ok(original.includes(id),'original authentication / optional action must remain available: '+id);
 }
 assert.match(original,/autocomplete="current-password"/);
 assert.match(original,/autocomplete="username"/);
 assert.match(original,/id="loginForm"/);
 assert.match(original,/data-theme-toggle/);
});

test('staff sign-in has accessible high-contrast headings, primary CTA and visible secondary navigation',()=>{
 const scope=css.split('RD Care V2 Staff Sign-in')[1];
 assert.match(scope,/\.login-brand :is\(h1,p,\.brand-code\)/);
 assert.match(scope,/color:#f6fbff!important/);
 assert.match(scope,/\.login-brand h1\{[\s\S]*?color:#fff!important/);
 assert.match(scope,/\.login-brand \.brand-system-name\{[\s\S]*?color:#e8f4ff!important/);
 assert.match(scope,/#loginForm>button\[type="submit"\]/);
 assert.match(scope,/background:#4b5ccf!important;color:#fff!important/);
 assert.match(scope,/\.rd-portal-role-links a/);
 assert.match(scope,/\.login-links \.button/);
 assert.match(scope,/\.login-install button/);
 assert.match(scope,/\.theme-switch-login button/);
 assert.match(scope,/\.remember-login/);
 assert.match(scope,/#rememberStaff/);
});

test('phone, tablet and dark-mode sign in maintain readable controls',()=>{
 assert.match(css,/@media\(max-width:850px\)/);
 assert.match(css,/@media\(max-width:480px\)/);
 assert.match(css,/grid-template-areas:"brand" "content" "credit"!important/);
 assert.match(css,/@media\(prefers-reduced-motion:reduce\)/);
 assert.match(css,/rd-modern-school\[data-theme="dark"\] \.login-wrap/);
 assert.match(css,/rd-modern-school\[data-theme="dark"\] \.login-card:has\(#loginForm\) #loginForm :is\(#username,#password\)/);
 assert.match(css,/color:#f4f6ff!important;border-color:#536681!important/);
 assert.equal((css.match(/{/g)||[]).length,(css.match(/}/g)||[]).length);
});

test('V2 sign-in styles are loaded last in LIVE, with staff safe fallback supported',()=>{
 assert.match(preview,/modern-school-v2\.css\?rd_design=20261130_v2/);
 assert.match(preview,/modern-school\.css\?rd_design=20261130_v1/);
 assert.ok(preview.indexOf('modern-school-v2.css?rd_design=20261130_v2') >
  preview.indexOf('modern-school.css?rd_design=20261130_v1'));
 assert.match(preview,/const staffSafe=live&&!portalRoute&&/);
 assert.match(preview,/live&&!staffSafe\?'<link rel="stylesheet" href="\.\/modern-school-v2\.css/);
});

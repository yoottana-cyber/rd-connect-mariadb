'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.resolve(__dirname,'../src/server.cjs'),'utf8');
test('LAB advisor-room endpoint requires both preview flags and existing authenticated account',()=>{
 assert.match(source,/cfg\.env\.RD_LEGACY_UI_PREVIEW==='1'&&cfg\.env\.RD_LEGACY_AUTH_PREVIEW==='1'&&uri\.pathname==='\/api\/legacy-preview\/advisor-rooms'/);
 const auth=source.indexOf('const u=await activeAccount(db,req)');
 const query=source.indexOf("uri.pathname==='/api/legacy-preview/advisor-rooms'");
 assert.ok(query>auth,'advisor-room route must be after cookie authorization');
 const block=source.slice(query,source.indexOf("// Explicit LAB-only legacy daily attendance bridge",query));
 assert.match(block,/S\.staff\(u\)/);
 assert.match(block,/const selectedDate=C\.ymd\(/);
 assert.match(block,/WHERE a\.teacher_id=\?/);
 assert.match(block,/\[selectedDate,u\.id\]/);
 assert.doesNotMatch(block,/\b(?:INSERT|UPDATE|DELETE|REPLACE|ALTER|DROP|CREATE|TRUNCATE)\s+(?:INTO|TABLE|FROM|\w+)/i);
});

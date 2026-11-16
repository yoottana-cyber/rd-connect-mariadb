'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../src');
const css=fs.readFileSync(path.join(root,'rd-care-school-theme-live.css'),'utf8');
const red=fs.readFileSync(path.join(root,'rd-care-reference-sarabun-v8.css'),'utf8');
const green=fs.readFileSync(path.join(root,'rd-care-emerald-ui-v6.css'),'utf8');
const preview=fs.readFileSync(path.join(root,'legacy-preview.cjs'),'utf8');
const marker='/* RD_CARE_TRITHEME_CONTRAST_V11';
const start=css.indexOf(marker);
const end=css.indexOf('/* RD_CARE_ATTENDANCE_STATUS_CONTRAST_V12');
const patch=start<0?'':css.slice(start,end>start?end:undefined);
const statusPatch=end<0?'':css.slice(end);
const statusRules=[...statusPatch.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
 .map(m=>({selector:m[1],declarations:m[2]}));
const rules=[...patch.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
 .map(m=>({selector:m[1],declarations:m[2]}));
function rule(needle){
 const found=rules.find(r=>r.selector.includes(needle));
 assert.ok(found,'missing scoped rule '+needle);
 return found;
}
function color(declarations,name){
 const found=declarations.match(new RegExp('(?:^|;)\\s*'+name+'\\s*:\\s*(#[0-9a-f]{6}|#[0-9a-f]{3})(?![0-9a-f])','i'));
 assert.ok(found,'missing literal '+name+' in '+declarations);
 const hex=found[1].toLowerCase();
 return hex.length===4?'#'+[...hex.slice(1)].map(c=>c+c).join(''):hex;
}
function colorsInGradient(declarations){
 const gradient=declarations.match(/background\s*:\s*linear-gradient\([^)]+\)/i);
 assert.ok(gradient,'expected gradient');
 const colors=gradient[0].match(/#[0-9a-f]{6}/ig)||[];
 assert.ok(colors.length>=2,'expected at least two gradient stops');
 return colors;
}
function lum(hex){
 const linear=[0,2,4].map(i=>parseInt(hex.slice(1+i,3+i),16)/255)
  .map(c=>c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4);
 return linear[0]*0.2126+linear[1]*0.7152+linear[2]*0.0722;
}
function contrast(a,b){
 const x=lum(a),y=lum(b);
 return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05);
}
test('burgundy active navigation has opaque light background and readable labels/icons',()=>{
 assert.ok(start>=0,'final contrast layer must load last');
 const active=rule('.rd-sidebar-nav .rd-sidebar-link.active');
 const fg=color(active.declarations,'color');
 const bg=color(active.declarations,'background');
 assert.match(active.selector,/data-rd-school-theme="burgundy"/);
 assert.match(active.selector,/:not\(\[data-theme="dark"\]\)/);
 assert.ok(contrast(fg,bg)>=4.5,fg+' on '+bg);
 assert.doesNotMatch(active.declarations,/background\s*:\s*rgba\(/);
 const icons=rule('.rd-sidebar-label,.rd-sidebar-symbol,.rd-svg-icon-box,svg.rd-svg-icon');
 assert.equal(color(icons.declarations,'color').toLowerCase(),fg.toLowerCase());
 assert.match(active.declarations,/!important/);
 assert.match(icons.declarations,/!important/);
});
test('burgundy shortcut SVG gradient meets AA on both ends, not just its dark end',()=>{
 const shortcut=rule('.rd-workspace .quick-symbol');
 assert.match(shortcut.selector,/data-rd-school-theme="burgundy"/);
 assert.match(shortcut.selector,/:not\(\[data-theme="dark"\]\)/);
 assert.ok(red.includes('#4395f6'),'regression covers the actual original pale blue stop');
 assert.ok(contrast('#ffffff','#4395f6')<4.5,'original white-on-pale-blue failed AA');
 const fg=color(shortcut.declarations,'color');
 for(const bg of colorsInGradient(shortcut.declarations))
  assert.ok(contrast(fg,bg)>=4.5,fg+' on '+bg+' fails AA');
 assert.match(css,/\.quick-symbol \.rd-svg-icon-box > svg\.rd-svg-icon\{/);
 assert.match(css,/stroke:#fff!important/);
});
test('three themes retain accessible primary shortcut, selected present and table palettes',()=>{
 // Read literal palette declarations in the shipped stylesheets, not screenshots.
 for(const [name,source,token] of [
  ['green',green,'background:linear-gradient(125deg,#064e3b,#0a8060)!important'],
  ['ocean',css,'background:linear-gradient(112deg,#174c7a,#276db0)!important'],
  ['burgundy',patch,'background:linear-gradient(125deg,#75202d,#92333b)!important']
 ]){
  assert.ok(source.includes(token),name+' shortcut color missing');
  for(const bg of token.match(/#[0-9a-f]{6}/ig)||[])
   assert.ok(contrast('#ffffff',bg)>=4.5,name+' white-on-'+bg);
 }
 for(const [fg,bg] of [
  ['#ffffff','#075b45'],['#ffffff','#087253'], // selected present
  ['#155741','#e2f5e9'],['#155741','#effbf4'], // green table
  ['#1e507c','#e8f2fe'], // ocean table
  ['#78332e','#fff0ef'], // burgundy table
  ['#ffffff','#164a7f'], // ocean reporting heading
  ['#ffffff','#7a1f1b'] // burgundy reporting heading
 ])assert.ok(contrast(fg,bg)>=4.5,fg+' on '+bg+' insufficient');
});
test('contrast layer changes no attendance meanings, authentication or dark mode colors',()=>{
 assert.match(patch,/data-rd-school-theme="burgundy"/);
 assert.ok(rules.every(r=>r.selector.includes('data-rd-school-theme="burgundy"')));
 assert.doesNotMatch(patch,/\.pill\[data-status|\.status-(?:absent|late|leave)|\/api\/|\.rd-photo-shared/);
 assert.doesNotMatch(patch,/\b(?:display\s*:\s*none|pointer-events\s*:\s*none)\b/i);
 assert.match(patch,/:not\(\[data-theme="dark"\]\)/);
});
test('browser receives versioned contrast CSS after burgundy theme, without cached v10 URL',()=>{
 const old='reference-sarabun-v8.css?rd_visual=20261116_sarabun_ref_v8';
 const newest='school-theme.css?rd_theme=20261116_v13_responsive';
 assert.ok(preview.indexOf(old)>=0);
 assert.ok(preview.indexOf(newest)>preview.indexOf(old));
 assert.ok(!preview.includes('school-theme.css?rd_theme=20261116_v10_contrast'));
 assert.match(preview,/\['school-theme\.js','school-theme\.css'\]/);
});

test('all attendance states remain individually recognizable and readable in idle/pressed forms',()=>{
 assert.ok(end>start,'new attendance contrast layer must follow three-theme fixes');
 const show=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-attendance-showcase.css'),'utf8');
 const base=[...show.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .map(m=>({selector:m[1],declarations:m[2]}));
 const original=(status,pressed)=>{
  const needle='.pill[data-status="'+status+'"]'+(pressed?'[aria-pressed="true"]':'');
  const entry=base.find(r=>r.selector.includes(needle));
  assert.ok(entry,'missing original '+needle);
  return entry.declarations;
 };
 const fix=(status,pressed)=>{
  const needle='.pill[data-status="'+status+'"]'+
   (pressed?'[aria-pressed="true"]':':not([aria-pressed="true"])');
  const entry=statusRules.find(r=>r.selector.includes(needle));
  assert.ok(entry,'missing light-mode fix for '+needle);
  assert.match(entry.selector,/:root:not\(\[data-theme="dark"\]\)/);
  return entry.declarations;
 };
 for(const status of ['present','leave','truancy']){
  const bg=color(original(status,false),'background');
  const fg=color(fix(status,false),'color');
  assert.ok(contrast(fg,bg)>=4.5,status+' idle: '+fg+' on '+bg);
  assert.ok(!fix(status,false).includes('background:'),
   'idle patch should not erase original status background '+status);
 }
 for(const status of ['late','absent','truancy']){
  const decl=fix(status,true);
  const bg=color(decl,'background'),fg=color(decl,'color');
  assert.ok(contrast(fg,bg)>=4.5,status+' pressed: '+fg+' on '+bg);
  assert.ok(original(status,true).includes('color:#fff'),
   'retain white-on-status meaning');
 }
 for(const status of ['present','leave','late','absent','truancy'])
  assert.ok(show.includes('.pill[data-status="'+status+'"]'),
   'original five attendance categories stay present: '+status);
 assert.doesNotMatch(statusPatch,/\.rd-sidebar|\.quick-symbol|\/api\/|display\s*:\s*none/i);
});

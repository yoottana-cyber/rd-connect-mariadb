'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../src/rd-care-svg-icons.js'),'utf8');
const css=fs.readFileSync(path.join(__dirname,'../src/rd-care-school-theme-live.css'),'utf8');
const {preview}=require('../src/legacy-preview.cjs');
function page(name,mode='live',method='GET'){
 const result={status:0,body:'',headers:{}};
 const res={writeHead(status,headers){result.status=status;result.headers=headers;},
  end(body){result.body=String(body||'');}};
 const cfg={mount:'/',env:{RD_LEGACY_UI_PREVIEW:'1',
  RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:mode}};
 const answered=(res,status,body)=>{result.status=status;result.body=JSON.stringify(body);return true;};
 assert.equal(preview({method},res,{pathname:'/original-ui/'+name},cfg,
  ()=>({'Content-Security-Policy':"default-src 'self'"}),answered),true);
 return result;
}
test('SVG icon bundle is served before original UI modules on both logical mounts',()=>{
 const html=page('index.html').body;
 assert.ok(html.includes('./ui-svg-icons.js?rd_icons=20261116_v1'));
 assert.ok(html.indexOf('./ui-svg-icons.js?')<html.indexOf('./app.js?rd_build='));
 assert.equal(page('ui-svg-icons.js').status,200);
 assert.match(page('ui-svg-icons.js').headers['Content-Type'],/javascript/);
 assert.equal(page('ui-svg-icons.js').headers['Cache-Control'],'no-store');
 assert.equal(page('ui-svg-icons.js','live','HEAD').body,'');
 assert.equal(page('ui-svg-icons.js','lab').status,404);
 assert.doesNotMatch(page('index.html','lab').body,/ui-svg-icons\.js/);
});
test('SVG library is self-contained and covers navigation, stats, daily and portal icons',()=>{
 new Function(source);
 assert.match(source,/createElementNS\(NS,'svg'\)/);
 assert.match(source,/setAttribute\('aria-hidden','true'\)/);
 assert.match(source,/new MutationObserver\(records=>/);
 assert.match(source,/characterData:true,subtree:true/);
 assert.match(source,/closest\(skip\)/);
 assert.doesNotMatch(source,/https?:\/\/(?!www\.w3\.org\/2000\/svg)/);
 for(const value of ['🏠','📅','✅','🏫','📊','🔔','⏰','📌','📷','🔎',
  '🗑','👤','👥','👨‍👩‍👧','🎓','📚','📝','🩺','♧','☰','↻','✉','🎨','🌈','⚡']){
  assert.ok(source.includes(value),'missing source glyph: '+value);
 }
 for(const selector of ['.rd-care-dash-stat-icon','.rd-sidebar-symbol',
  '.rd-svg-icon-box','.quick-symbol','.rd-portal-quick-icon']){
  assert.ok(css.includes(selector),'missing SVG legibility rule: '+selector);
 }
});
test('statistic SVG strokes have direct high-contrast colors in every school palette',()=>{
 const patch=css.slice(css.indexOf('/* RD Care SVG legibility V2'));
 assert.ok(patch.length>1000,'final dashboard icon override must be present');
 assert.match(patch,/\.rd-svg-icon-box > svg\.rd-svg-icon\{/);
 assert.match(patch,/stroke:var\(--rd-stat-svg-fg\)!important/);
 assert.match(patch,/background:var\(--rd-stat-svg-bg\)!important/);
 assert.match(patch,/\.stats\.stat-amber/);
 assert.match(patch,/\.stats\.stat-rose/);
 assert.match(patch,/\.stats\.stat-blue/);
 assert.match(patch,/\.stats\.stat-cyan/);
 assert.match(patch,/\.stats:is\(\.stat-violet,\.stat-indigo\)/);
 const pairs=[
  ['#07543e','#eaf8f0'],['#694200','#fff1d2'],['#86203b','#ffe9ee'],
  ['#174f84','#e7f2ff'],['#07576c','#e6f7fc'],['#4d2d86','#f1eaff'],
  ['#e7fff3','#174937'],['#fff1c3','#594313'],['#ffe5ed','#59263a']
 ];
 const lum=h=>[0,2,4].map(i=>parseInt(h.slice(1+i,3+i),16)/255)
  .map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4)
  .reduce((v,n,i)=>v+n*[.2126,.7152,.0722][i],0);
 for(const [fg,bg] of pairs){
  assert.ok(patch.includes('--rd-stat-svg-fg:'+fg),'ink token missing: '+fg);
  assert.ok(patch.includes('--rd-stat-svg-bg:'+bg),'tile token missing: '+bg);
  const contrast=(Math.max(lum(fg),lum(bg))+.05)/
   (Math.min(lum(fg),lum(bg))+.05);
  assert.ok(contrast>=4.5,fg+' on '+bg+' has insufficient contrast: '+contrast);
 }
 // The colors of attendance meanings and numeric values remain unchanged.
 assert.doesNotMatch(patch,/\.pill\[data-status|\.attendance-list/);
});

test('icon rendering replaces decorative glyphs with SVG and keeps editable text untouched',async()=>{
 class Node {
  constructor(type,text=''){this.nodeType=type;this.nodeValue=type===3?text:null;
   this.childNodes=[];this.parentNode=null;this.attributes={};
   this.className='';this.isConnected=true;}
  appendChild(child){child.parentNode=this;this.childNodes.push(child);return child;}
  replaceChild(replacement,old){
   const pos=this.childNodes.indexOf(old);assert.ok(pos>=0);
   const children=replacement.nodeType===11?replacement.childNodes:[replacement];
   for(const c of children)c.parentNode=this;
   this.childNodes.splice(pos,1,...children);
  }
  setAttribute(k,v){this.attributes[k]=v;if(k==='class')this.className=v;}
  hasAttribute(k){return Object.hasOwn(this.attributes,k);}
  matches(selector){
   if(selector==='button'&&this.tag==='button')return true;
   if(selector.split(',').some(part=>part.trim()===this.tag))return true;
   if(this.className&&selector.split(',').some(part=>part.trim().startsWith('.'+this.className)))return true;
   if(selector.includes('[contenteditable]')&&this.hasAttribute('contenteditable'))return true;
   if(selector.includes('.rd-svg-icon-box')&&this.className==='rd-svg-icon-box')return true;
   if(selector.includes('svg')&&this.tag==='svg')return true;
   return false;
  }
  closest(selector){
   let p=this;while(p){if(p.matches(selector))return p;p=p.parentNode;}
   return null;
  }
  get parentElement(){return this.parentNode&&this.parentNode.nodeType===1?this.parentNode:null;}
  get textContent(){return this.nodeType===3?this.nodeValue:this.childNodes.map(x=>x.textContent).join('');}
 }
 const element=(tag,text)=>{
  const e=new Node(1);e.tag=tag;
  if(text)e.appendChild(new Node(3,text));
  return e;
 };
 const body=element('body');
 const heading=body.appendChild(element('h3','📊 สถานะการมาเรียนวันนี้'));
 const menu=body.appendChild(element('button','☰'));
 const warning=body.appendChild(element('span','!'));
 warning.className='stat-icon';
 const editable=body.appendChild(element('div'));
 editable.setAttribute('contenteditable','true');
 editable.appendChild(element('span','📷 รูปของนักเรียน'));
 let observer;
 class Observer{constructor(cb){this.callback=cb;observer=this;}
  observe(target,options){this.options=options;}}
 const doc={body,readyState:'complete',
  createElement:tag=>element(tag),
  createElementNS:(ns,tag)=>element(tag),
  createDocumentFragment:()=>new Node(11),
  createTextNode:text=>new Node(3,text),
  createTreeWalker:root=>{
   const pending=[];
   const collect=node=>{for(const c of node.childNodes){
    if(c.nodeType===3)pending.push(c);else collect(c);}};
   collect(root);let i=0;
   return {nextNode:()=>pending[i++]||null};
  }};
 new Function('document','MutationObserver','NodeFilter','queueMicrotask','Intl',source)(
  doc,Observer,{SHOW_TEXT:4},queueMicrotask,Intl);
 const all=(n,p)=>n.nodeType===1&&n.className===p?
  [n]:n.childNodes.flatMap(c=>all(c,p));
 assert.equal(all(heading,'rd-svg-icon-box').length,1);
 assert.equal(heading.textContent,' สถานะการมาเรียนวันนี้');
 assert.equal(all(menu,'rd-svg-icon-box').length,1);
 assert.equal(all(warning,'rd-svg-icon-box').length,1,'absence KPI must use warning SVG');
 assert.equal(warning.childNodes[0].attributes['data-rd-svg-icon'],'warning');
 assert.equal(menu.attributes['aria-label'],'เมนู');
 assert.equal(editable.textContent,'📷 รูปของนักเรียน');
 assert.ok(observer.options.characterData);
 const userNote=body.appendChild(element('p','📅 วันเกิดของนักเรียน'));
 assert.equal(userNote.textContent,'📅 วันเกิดของนักเรียน',
  'data text must retain its original symbols');
 const unknown=body.appendChild(element('h3','😀 ข้อความส่วนตัว'));
 assert.equal(unknown.textContent,'😀 ข้อความส่วนตัว');
 const dynamic=body.appendChild(element('h3','🔔 การแจ้งเตือน'));
 observer.callback([{type:'childList',addedNodes:[dynamic]}]);
 await Promise.resolve();
 assert.equal(all(dynamic,'rd-svg-icon-box').length,1);
 assert.equal(dynamic.textContent,' การแจ้งเตือน');
});

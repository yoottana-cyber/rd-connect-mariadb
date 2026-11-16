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
  '🗑','👤','👥','👨‍👩‍👧','🎓','📚','📝','🩺','♧','☰','↻','✉']){
  assert.ok(source.includes(value),'missing source glyph: '+value);
 }
 for(const selector of ['.rd-care-dash-stat-icon','.rd-sidebar-symbol',
  '.rd-svg-icon-box','.quick-symbol','.rd-portal-quick-icon']){
  assert.ok(css.includes(selector),'missing SVG legibility rule: '+selector);
 }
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
 assert.equal(menu.attributes['aria-label'],'เมนู');
 assert.equal(editable.textContent,'📷 รูปของนักเรียน');
 assert.ok(observer.options.characterData);
 const dynamic=body.appendChild(element('p','🔔 การแจ้งเตือน'));
 observer.callback([{type:'childList',addedNodes:[dynamic]}]);
 await Promise.resolve();
 assert.equal(all(dynamic,'rd-svg-icon-box').length,1);
 assert.equal(dynamic.textContent,' การแจ้งเตือน');
});

'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const iconSource=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-svg-icons.js'),'utf8');
const css=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-school-theme-live.css'),'utf8');

function fakeDOM(){
 class Node{
  constructor(type,tag='',text=''){
   this.nodeType=type;this.tag=tag;this.nodeValue=type===3?text:null;
   this.childNodes=[];this.parentNode=null;this.attributes={};
   this.isConnected=true;this.className='';
  }
  appendChild(c){c.parentNode=this;this.childNodes.push(c);return c}
  replaceChild(replacement,old){
   const i=this.childNodes.indexOf(old);assert.ok(i>=0);
   const children=replacement.nodeType===11?replacement.childNodes:[replacement];
   for(const c of children)c.parentNode=this;
   this.childNodes.splice(i,1,...children);
  }
  setAttribute(k,v){this.attributes[k]=v;if(k==='class')this.className=v}
  hasAttribute(k){return Object.hasOwn(this.attributes,k)}
  matches(sel){
   if(sel==='button')return this.tag==='button';
   if(sel.includes('[contenteditable]')&&this.hasAttribute('contenteditable'))return true;
   if(sel.includes('.rd-svg-icon-box')&&this.className==='rd-svg-icon-box')return true;
   if(sel.includes('.rd-photo-shared')&&this.className==='rd-photo-shared')return true;
   if(sel.includes('svg')&&this.tag==='svg')return true;
   if(sel.includes('.rd-mobile-icon')&&this.className==='rd-mobile-icon')return true;
   return false;
  }
  closest(sel){let p=this;while(p){if(p.matches(sel))return p;p=p.parentNode}return null}
  contains(n){let p=n;while(p){if(p===this)return true;p=p.parentNode}return false}
  get parentElement(){return this.parentNode?.nodeType===1?this.parentNode:null}
  get textContent(){return this.nodeType===3?this.nodeValue:this.childNodes.map(x=>x.textContent).join('')}
 }
 const element=(tag,text='')=>{
  const e=new Node(1,tag);if(text)e.appendChild(new Node(3,'',text));return e;
 };
 const body=element('body'),animations=[];
 let walked=0,walkers=0;
 const doc={body,readyState:'complete',
  createElement:tag=>element(tag),createElementNS:(_,tag)=>element(tag),
  createTextNode:text=>new Node(3,'',text),
  createDocumentFragment:()=>new Node(11),
  // The real DOM TreeWalker is lazy: constructing it must not visit the table.
  createTreeWalker:root=>{
   walkers++;
   let current=root,done=false;
   const following=node=>{
    if(node.childNodes.length)return node.childNodes[0];
    while(node&&node!==root){
     const siblings=node.parentNode.childNodes;
     const index=siblings.indexOf(node);
     if(siblings[index+1])return siblings[index+1];
     node=node.parentNode;
    }
    return null;
   };
   return {nextNode(){
    if(done)return null;
    let next=following(current);
    while(next&&next.nodeType!==3)next=following(next);
    if(!next){done=true;return null}
    current=next;walked++;return next;
   }};
  }
 };
 let observer;class Observer{constructor(fn){this.callback=fn;observer=this}
  observe(_,opts){this.options=opts}}
 const mount=()=>{
  new Function('document','MutationObserver','NodeFilter','requestAnimationFrame',
   'queueMicrotask','Intl',iconSource)(doc,Observer,{SHOW_TEXT:4},
    fn=>{animations.push(fn);return animations.length},queueMicrotask,Intl);
 };
 const icons=n=>n.nodeType===1&&n.className==='rd-svg-icon-box'?1:
  n.childNodes.reduce((sum,c)=>sum+icons(c),0);
 return {body,doc,element,animations,mount,getObserver:()=>observer,icons,
  getWalked:()=>walked,getWalkers:()=>walkers};
}
test('SVG renderer yields after 120 text nodes and resumes on animation frames',()=>{
 const f=fakeDOM(),rows=[];
 for(let i=0;i<420;i++)rows.push(f.body.appendChild(f.element('h3','📊 สรุป '+i)));
 f.mount();
 assert.equal(rows.slice(0,120).reduce((n,x)=>n+f.icons(x),0),120);
 assert.equal(rows.slice(120).reduce((n,x)=>n+f.icons(x),0),0);
 assert.ok(f.getWalked()<=121,'initial pass must not traverse the entire roster');
 assert.equal(f.animations.length,1,'must yield to browser paint before a full roster');
 let frames=0;
 while(f.animations.length&&frames<10){f.animations.shift()();frames++}
 assert.equal(frames,3,'remaining 300 icon nodes need three animation frames');
 assert.equal(rows.reduce((n,x)=>n+f.icons(x),0),420);
});
test('bursty mutations coalesce to one frame, and generated SVGs never cause a repaint loop',()=>{
 const f=fakeDOM();f.mount();const observer=f.getObserver();
 for(let i=0;i<80;i++){
  const n=f.body.appendChild(f.element('div','🔔 แจ้งเตือน '+i));
  observer.callback([{type:'childList',addedNodes:[n]}]);
 }
 assert.equal(f.animations.length,1,'one pending paint regardless of mutation count');
 while(f.animations.length)f.animations.shift()();
 assert.equal(f.icons(f.body),80);
 const generated=f.body.childNodes[0].childNodes.find(x=>x.className==='rd-svg-icon-box');
 observer.callback([{type:'childList',addedNodes:[generated]}]);
 assert.equal(f.animations.length,0,'generated SVG must not re-trigger conversion');
});
test('thousands of separate icon mutations cannot create every walker in one frame',()=>{
 const f=fakeDOM();f.mount();const observer=f.getObserver();
 for(let i=0;i<600;i++){
  const node=f.body.appendChild(f.element('p','📊 นักเรียน '+i));
  observer.callback([{type:'childList',addedNodes:[node]}]);
 }
 assert.equal(f.getWalkers(),1,'new subtrees are queued until browser paint');
 assert.equal(f.animations.length,1,'one scheduled paint for the burst');
 f.animations.shift()();
 assert.ok(f.getWalkers()<=49,'maximum 48 new subtree walkers per frame');
 assert.equal(f.icons(f.body),48,'only the first chunk of separate roots is painted');
 let frames=0;
 while(f.animations.length&&frames++<20)f.animations.shift()();
 assert.equal(f.icons(f.body),600);
 assert.ok(frames<20,'all queued rows make forward progress');
});
test('unrecognized pupil/message emoji stay meaningful instead of converting to info icon',()=>{
 const f=fakeDOM(),notice=f.body.appendChild(f.element('p','😵 ข้อความจากนักเรียน'));
 const heading=f.body.appendChild(f.element('h3','📊 สถิติ'));
 f.mount();
 assert.equal(notice.textContent,'😵 ข้อความจากนักเรียน');
 assert.equal(f.icons(notice),0);
 assert.equal(f.icons(heading),1);
 assert.doesNotMatch(iconSource,/\[\.\.\.symbols\.keys\(\)\]/);
 assert.match(iconSource,/requestAnimationFrame\(flush\)/);
 assert.match(iconSource,/const FRAME_TEXT_LIMIT=120/);
});
function contrast(a,b){
 const lum=h=>[0,2,4].map(i=>parseInt(h.slice(1+i,3+i),16)/255)
  .map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4)
  .reduce((v,n,i)=>v+n*[.2126,.7152,.0722][i],0);
 return (Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
}
test('new action gradient endpoints, selected attendance pill and captions meet WCAG AA text',()=>{
 assert.match(css,/RD_CARE_SVG_CONTRAST_AND_WCAG_AA_V1/);
 const pairs=[
  ['#ffffff','#075b45'],['#ffffff','#087253'],
  ['#ffffff','#07543e'],['#ffffff','#08735a'],
  ['#ffffff','#4e2c8a'],['#ffffff','#6540a0'],
  ['#ffffff','#085b52'],['#ffffff','#08736a'],
  ['#ffffff','#75420c'],['#ffffff','#915210'],
  ['#ffffff','#812447'],['#ffffff','#a62e56'],
  ['#ffffff','#164b81'],['#ffffff','#1e5993'],
  ['#465f56','#f2f7f6'],['#465f56','#f5f8fb'],
  ['#185c9b','#e8f4ff']
 ];
 for(const [fg,bg] of pairs)assert.ok(contrast(fg,bg)>=4.5,
  fg+' on '+bg+' contrast '+contrast(fg,bg).toFixed(2));
 for(const token of ['--rd-access-ink','#173d32','#415f76','#65515a',
  '.pill[data-status="present"][aria-pressed="true"]',
  '.rd-portal-bottom button:not(.active)', 'svg.rd-svg-icon']){
  assert.ok(css.includes(token),'missing palette component: '+token);
 }
 assert.doesNotMatch(css.slice(css.indexOf('/* RD_CARE_SVG_CONTRAST_AND_WCAG_AA_V1')),
  /(?:\.pill\.late|\.pill\.absent|\.pill\.leave)/);
});

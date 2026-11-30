'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(
 path.resolve(__dirname,'../src/rd-care-face-recognition-ui.js'),'utf8');

function createLoader(window,document){
 const begin=source.indexOf('  async function ensureEngine(){');
 const end=source.indexOf('  async function getVector(source){',begin);
 assert.ok(begin>=0&&end>begin,'the browser loader must be present in the recognition module');
 // Execute exactly the served Human constructor resolution and initialization.
 return new Function('window','document',
  'let loading=null,model=null;\n'+source.slice(begin,end)+
  '\nreturn ensureEngine;')(window,document);
}
function workingHuman(records){
 return class Human {
  constructor(config){records.config=config;records.created++}
  async load(){records.loaded++}
  async detect(){return {face:[]}}
 };
}
function harness(globalValue=undefined,inject=null){
 const records={created:0,loaded:0,scripts:0,config:null};
 const window={};if(globalValue!==undefined)window.Human=globalValue;
 const document={
  createElement(tag){
   assert.equal(tag,'script');
   return {tagName:tag,async:false,src:'',onload:null,onerror:null};
  },
  head:{append(script){
   records.scripts++;
   assert.match(script.src,/^\.\/face-human\/human\.js\?rd_face=/);
   if(inject)inject(window,script,records);
   else script.onload();
  }}
 };
 return {window,document,records};
}
test('Human 3.3.6 IIFE exports a namespace object with Human constructor',async()=>{
 const records={created:0,loaded:0,scripts:0,config:null};
 const Human=workingHuman(records);
 const h=harness({Human});
 const engine=await createLoader(h.window,h.document)();
 assert.ok(engine instanceof Human);
 assert.equal(records.created,1);
 assert.equal(records.loaded,1);
 assert.equal(h.records.scripts,0,'do not load the same IIFE a second time');
 assert.equal(records.config.backend,'webgl');
 assert.equal(records.config.modelBasePath,'./face-human/models/');
 assert.equal(records.config.face.description.modelPath,'faceres.json');
});
test('a direct Human constructor export stays supported',async()=>{
 const records={created:0,loaded:0};
 const Human=workingHuman(records);
 const h=harness(Human);
 await createLoader(h.window,h.document)();
 assert.equal(records.created,1);
 assert.equal(h.records.scripts,0);
});
test('script injection resolves the namespace after local Human IIFE loads',async()=>{
 const records={created:0,loaded:0};
 const Human=workingHuman(records);
 const h=harness(undefined,(window,script)=>{
  window.Human={Human};
  script.onload();
 });
 const load=createLoader(h.window,h.document);
 const [a,b]=await Promise.all([load(),load()]);
 assert.equal(a,b,'a concurrent scan and enrollment share the model instance');
 assert.equal(records.created,1);
 assert.equal(h.records.scripts,1,'one script request per model initialization');
});
test('a loaded non-Human script fails with a clear library error',async()=>{
 const h=harness({},(_window,script)=>script.onload());
 await assert.rejects(()=>createLoader(h.window,h.document)(),
  e=>e.message==='face_recognition_library_invalid');
 assert.equal(h.records.scripts,1);
});
test('failed local script load is not mistaken for a recognized face',async()=>{
 const h=harness(undefined,(_window,script)=>script.onerror());
 await assert.rejects(()=>createLoader(h.window,h.document)(),
  e=>e.message==='face_recognition_assets_missing');
 assert.equal(h.records.scripts,1);
});

'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),
 fs=require('node:fs'),path=require('node:path');
const {preview}=require('../src/legacy-preview.cjs');
const moduleFile=path.resolve(__dirname,'../src/legacy-personnel-xls-reader.js');
async function parser(){
 const raw=fs.readFileSync(moduleFile);
 return import('data:text/javascript;base64,'+raw.toString('base64'));
}
function syntheticBiff8(){
 // No school data or real person is embedded in tests.
 const columns=['username','password','id_national','titlename','name','surname',
  'ตำแหน่งROLE','position','person_type','SUBJECT ','MOBILE'];
 const cells=[columns,[
  't001','ExamplePassword2026','0000000000000','นาย','ตัวอย่าง',
  'ครูทดลอง','3','0','1','2','0811111111'
 ]];
 const strings=cells.flat();
 const rec=(type,data)=>{
  const h=Buffer.alloc(4);h.writeUInt16LE(type,0);h.writeUInt16LE(data.length,2);
  return Buffer.concat([h,data]);
 };
 const bof=()=>{
  const p=Buffer.alloc(16);p.writeUInt16LE(0x0600,0);
  p.writeUInt16LE(0x0005,2);return rec(0x0809,p);
 };
 const shared=[];
 const head=Buffer.alloc(8);head.writeUInt32LE(strings.length,0);head.writeUInt32LE(strings.length,4);
 shared.push(head);
 for(const text of strings){
  const s=Buffer.from(text,'utf16le');
  const h=Buffer.alloc(3);h.writeUInt16LE(text.length,0);h[2]=1;
  shared.push(h,s);
 }
 const sst=rec(0x00fc,Buffer.concat(shared));
 const cellsBiff=[];
 for(let r=0;r<cells.length;r++){
  for(let c=0;c<cells[r].length;c++){
   const p=Buffer.alloc(10);
   p.writeUInt16LE(r,0);p.writeUInt16LE(c,2);
   p.writeUInt32LE(r*11+c,6);
   cellsBiff.push(rec(0x00fd,p));
  }
 }
 const sheet=Buffer.concat([bof(),...cellsBiff,rec(0x000a,Buffer.alloc(0))]);
 const bs=Buffer.alloc(8+6);bs[6]=6;bs.write('Sheet1',8,'ascii');
 const globalBefore=Buffer.concat([bof(),rec(0x0085,bs),sst,rec(0x000a,Buffer.alloc(0))]);
 bs.writeUInt32LE(globalBefore.length,0);
 const globals=Buffer.concat([bof(),rec(0x0085,bs),sst,rec(0x000a,Buffer.alloc(0))]);
 const original=Buffer.concat([globals,sheet]);
 assert.ok(original.length<4096,'fixture workbook should fit exactly 8 standard sectors');
 const workbook=Buffer.alloc(4096);original.copy(workbook);
 const file=Buffer.alloc(512+10*512);
 file.set([0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1],0);
 file.writeUInt16LE(0x3e,24);file.writeUInt16LE(3,26);
 file.writeUInt16LE(0xfffe,28);file.writeUInt16LE(9,30);
 file.writeUInt16LE(6,32);file.writeUInt32LE(1,44);
 file.writeUInt32LE(8,48);file.writeUInt32LE(4096,56);
 file.writeUInt32LE(0xfffffffe,60);file.writeUInt32LE(0,64);
 file.writeUInt32LE(0xfffffffe,68);file.writeUInt32LE(0,72);
 file.writeUInt32LE(9,76);
 workbook.copy(file,512);
 const dir=Buffer.alloc(512),writeEntry=(i,name,type,start,size)=>{
  const off=i*128,txt=Buffer.from(name+'\0','utf16le');
  txt.copy(dir,off);dir.writeUInt16LE(txt.length,off+64);
  dir[off+66]=type;dir[off+67]=1;
  for(const t of [68,72,76])dir.writeUInt32LE(0xffffffff,off+t);
  dir.writeUInt32LE(start,off+116);
  dir.writeUInt32LE(size,off+120);
 };
 writeEntry(0,'Root Entry',5,0xfffffffe,0);
 writeEntry(1,'Workbook',2,0,4096);
 dir.copy(file,512+8*512);
 const FAT=Buffer.alloc(512,0xff);
 for(let i=0;i<7;i++)FAT.writeUInt32LE(i+1,i*4);
 FAT.writeUInt32LE(0xfffffffe,7*4);
 FAT.writeUInt32LE(0xfffffffe,8*4);
 FAT.writeUInt32LE(0xfffffffd,9*4);
 FAT.copy(file,512+9*512);
 return file;
}
function response(name,mode='live'){
 const result={code:0,body:'',headers:{}};
 const handled=preview({method:'GET'},{
  writeHead(code,headers){result.code=code;result.headers=headers},
  end(body){result.body=String(body||'')}
 },{pathname:'/original-ui/'+name},{
  mount:'/web/rd-connect-rebuild-lab',
  env:{RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:mode}
 },()=>({'Content-Security-Policy':"script-src 'self'"}),
 (_res,code,obj)=>{result.code=code;result.body=JSON.stringify(obj);return true});
 assert.equal(handled,true);
 return result;
}
test('synthetic real OLE2/BIFF8 .xls first sheet reads all eleven exact school headings',async()=>{
 const {parseXlsBytes,readXlsRows}=await parser();
 const data=syntheticBiff8();
 const rows=parseXlsBytes(new Uint8Array(data));
 assert.equal(rows.length,2);
 assert.deepEqual(rows[0].slice(0,11),[
  'username','password','id_national','titlename','name','surname',
  'ตำแหน่งROLE','position','person_type','SUBJECT ','MOBILE'
 ]);
 assert.equal(rows[1][2],'0000000000000','national ID leading zero preserved');
 assert.equal(rows[1][6],'3');
 assert.equal(rows[1][7],'0');
 assert.equal(rows[1][10],'0811111111','mobile leading zero preserved');
 assert.equal(rows[1].source_row,2);
 const file={name:'teacher.xls',size:data.length,arrayBuffer:async()=>data};
 assert.equal((await readXlsRows(file)).length,2);
});
test('XLS parsing fails closed on untrusted file signatures, truncation and excessive upload sizes',async()=>{
 const {parseXlsBytes,readXlsRows}=await parser();
 assert.throws(()=>parseXlsBytes(new Uint8Array(512)),/ไม่ใช่ Excel/);
 assert.throws(()=>parseXlsBytes(new Uint8Array(syntheticBiff8().subarray(0,1024))));
 await assert.rejects(()=>readXlsRows({
  name:'teacher.xls',size:9_000_000,arrayBuffer:async()=>new Uint8Array(0)
 }),/8 MB/);
});
test('original LIVE Admin Settings importer exposes optional XLS parser without Login changes',()=>{
 const html=response('index.html');
 assert.equal(html.code,200);
 assert.match(html.body,/personnel-import-addon\.js\?rd_personnel=20261107_v66/);
 const js=response('personnel-xls-reader.js');
 assert.equal(js.code,200);
 assert.equal(js.headers['Content-Type'],'application/javascript; charset=utf-8');
 assert.equal(js.headers['Cache-Control'],'no-store');
 assert.match(js.body,/parseXlsBytes/);
 assert.match(js.body,/readXlsRows/);
 assert.equal(response('personnel-xls-reader.js','lab').code,404);
 assert.equal(response('app.js').code,200);
 assert.doesNotMatch(response('app.js').body,/personnel-xls-reader\.js/);
 const ui=response('personnel-import-addon.js');
 assert.match(ui.body,/schoolFields/);
 assert.match(ui.body,/ตำแหน่งrole/);
 assert.ok(ui.body.includes(".xls,.xlsx,.csv"));
 assert.match(ui.body,/personnel-xls-reader\.js/);
});
test('existing client parser maps original teacher.xls headings to personnel import record fields',()=>{
 const src=fs.readFileSync(path.resolve(__dirname,'../src/legacy-personnel-import-addon.js'),'utf8');
 const begin=src.indexOf(' function readRows(raw){'),end=src.indexOf(' async function readFile(file){',begin);
 assert.ok(begin>=0&&end>begin);
 const setup=[
  "const extended=['title','firstname','lastname','username2','password','role','national_id','position','person_type','subject','mobile_no'];",
  "const legacy=['username','full_name','role','password'];",
  "const school=['username','password','id_national','titlename','name','surname','ตำแหน่งrole','position','person_type','subject','mobile'];",
  "const schoolFields=['username2','password','national_id','title','firstname','lastname','role','position','person_type','subject','mobile_no'];",
  "const maxRows=5000;"
 ].join('\n');
 const fn=new Function(setup+src.slice(begin,end)+';return readRows;')();
 const raw=[
  ['username','password','id_national','titlename','name','surname',
   'ตำแหน่งROLE','position','person_type','SUBJECT ','MOBILE'],
  ['teacher_example','PrivateInput2026','0000000000000','นาย','สมชาย','ตัวอย่าง',
   '3','0','1','2','0811111111']
 ];
 const out=fn(raw);
 assert.equal(out.length,1);
 assert.equal(out[0].username2,'teacher_example');
 assert.equal(out[0].password,'PrivateInput2026');
 assert.equal(out[0].national_id,'0000000000000');
 assert.equal(out[0].title,'นาย');
 assert.equal(out[0].firstname,'สมชาย');
 assert.equal(out[0].lastname,'ตัวอย่าง');
 assert.equal(out[0].role,'3');
 assert.equal(out[0].position,'0');
 assert.equal(out[0].subject,'2');
 assert.equal(out[0].mobile_no,'0811111111');
 assert.throws(()=>fn([raw[0],raw[1],raw[1]]),/Username ซ้ำ/);
 const bad=[...raw[1]];bad[2]='000000000000';
 assert.throws(()=>fn([raw[0],bad]),/13 หลัก/);
});
test('old school role=administrator cannot create RD CONNECT administrator',()=>{
 const P=require('../src/legacy-personnel-import-live.cjs');
 assert.ok(P.POSITION.has('0'),'school employees position code supported');
 assert.throws(()=>P.normalize({
  username2:'test1',password:'PrivateInput2026',national_id:'0000000000000',
  title:'นาย',firstname:'ทดสอบ',lastname:'ตัวอย่าง',role:'6',
  position:'1',person_type:'1',subject:'0',mobile_no:'0811111111'
 }),{code:'invalid_personnel_source_role'});
});

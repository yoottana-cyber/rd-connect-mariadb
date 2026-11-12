'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {Readable}=require('node:stream');
const {reqBody}=require('../src/server.cjs');
function request(chunks,{type='application/json; charset=utf-8',size}={}){
 const req=Readable.from(chunks);
 req.headers={'content-type':type};
 if(size!==undefined)req.headers['content-length']=String(size);
 return req;
}
test('Thai text and emoji survive JSON split in the middle of each multi-byte UTF-8 character',async()=>{
 const record={
  student_no:'0001751',full_name:'เด็กหญิง ณัฐชา บุญช่วย',
  reason:'ตักเตือนเรื่องการมาเรียน 📚 แก้ไขพฤติกรรมสำเร็จ ✅',
  students:[{classroom:'ม.1/1',full_name:'เด็กชาย ก้องภพ',roll_no:1}]
 };
 const all=Buffer.from(JSON.stringify(record),'utf8');
 const chunks=Array.from(all,byte=>Buffer.from([byte]));
 const decoded=await reqBody(request(chunks,{size:all.length}));
 assert.deepEqual(decoded,record);
 assert.ok(all.length>JSON.stringify(record).length,'Thai JSON byte count must exceed character count');
});
test('JSON may arrive as mixed buffers or strings and still be decoded exactly',async()=>{
 const body={name:'ภาษาไทย',notes:'สวัสดีค่ะ'};
 const serialized=JSON.stringify(body);
 assert.deepEqual(await reqBody(request([serialized.slice(0,11),serialized.slice(11)])),body);
});
test('body parser retains validation for invalid content type, non-object, bad JSON and overlarge bodies',async()=>{
 await assert.rejects(()=>reqBody(request(['{}'],{type:'text/plain'})),
  {status:415,code:'json_required'});
 for(const text of ['[]','null','123','""','{broken']){
  await assert.rejects(()=>reqBody(request([Buffer.from(text)])),
   {status:400,code:'invalid_json'});
 }
 await assert.rejects(()=>reqBody(request([Buffer.from('{}')],{size:512001})),
  {status:413,code:'request_too_large'});
 await assert.rejects(()=>reqBody(request([Buffer.alloc(250001,32),Buffer.alloc(262000,32)])),
  {status:413,code:'request_too_large'});
});
test('maximum permitted 512000-byte JSON body can be reconstructed safely',async()=>{
 const prefix='{"value":"',suffix='"}';
 const padding='ก'.repeat(1000);
 const base=Buffer.byteLength(prefix+suffix);
 const rest=512000-base-Buffer.byteLength(padding);
 const value=padding+'z'.repeat(rest);
 const b=Buffer.from(prefix+value+suffix);
 assert.equal(b.length,512000);
 const result=await reqBody(request([b.subarray(0,6),b.subarray(6,1001),b.subarray(1001)]));
 assert.equal(result.value,value);
});

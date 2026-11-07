// Bounded, dependency-free Excel 97–2003 BIFF8 reader for the school
// personnel import center. First worksheet only; no formulas or macros run.
const LIMIT=8_000_000;
const signature=[0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1];
const fail=(message='ไฟล์ Excel .xls ไม่ถูกต้องหรือไม่รองรับ')=>{throw Error(message)};
export function parseXlsBytes(input){
 const bytes=input instanceof Uint8Array?input:new Uint8Array(input);
 if(bytes.length<512||bytes.length>LIMIT)fail('ไฟล์ .xls ต้องมีขนาดไม่เกิน 8 MB');
 if(!signature.every((v,i)=>bytes[i]===v))fail('ไฟล์นี้ไม่ใช่ Excel .xls แบบ 97–2003');
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const has=(i,n=1)=>Number.isSafeInteger(i)&&i>=0&&i+n<=bytes.length;
 const U16=i=>has(i,2)?view.getUint16(i,true):fail();
 const U32=i=>has(i,4)?view.getUint32(i,true):fail();
 const major=U16(26),sectorSize=1<<U16(30);
 if(![3,4].includes(major)||![512,4096].includes(sectorSize)||
    (major===3&&sectorSize!==512)||(major===4&&sectorSize!==4096))
  fail('ไฟล์ .xls ใช้รูปแบบ OLE ที่ไม่รองรับ');
 const sectorCount=Math.floor((bytes.length-sectorSize)/sectorSize);
 const sector=(sid)=>{
  if(!Number.isInteger(sid)||sid<0||sid>=sectorCount)fail('แฟ้ม Excel มี Sector ที่ไม่ถูกต้อง');
  const start=(sid+1)*sectorSize;
  if(!has(start,sectorSize))fail();
  return bytes.subarray(start,start+sectorSize);
 };
 const difat=[];
 for(let i=0;i<109;i++){
  const sid=U32(76+i*4);
  if(sid<0xfffffffa)difat.push(sid);
 }
 let nextDifat=U32(68);
 const difatCount=U32(72);
 if(difatCount>256)fail('รายการ Sector ของ Excel ยาวผิดปกติ');
 const visitedDifat=new Set();
 for(let i=0;i<difatCount;i++){
  if(visitedDifat.has(nextDifat))fail('พบรายการ Sector วนซ้ำ');
  visitedDifat.add(nextDifat);
  const sec=sector(nextDifat),v=new DataView(sec.buffer,sec.byteOffset,sec.byteLength);
  for(let j=0;j<sectorSize/4-1;j++){
   const sid=v.getUint32(j*4,true);
   if(sid<0xfffffffa)difat.push(sid);
  }
  nextDifat=v.getUint32(sectorSize-4,true);
 }
 const fatCount=U32(44);
 if(fatCount>256||difat.length<fatCount)fail('ตาราง Sector ของ Excel ไม่ครบ');
 const FAT=[];
 for(const sid of difat.slice(0,fatCount)){
  const data=sector(sid),v=new DataView(data.buffer,data.byteOffset,data.byteLength);
  for(let i=0;i<sectorSize/4;i++)FAT.push(v.getUint32(i*4,true));
 }
 function chain(first,limit=LIMIT){
  const chunks=[],seen=new Set();let sid=first,size=0;
  while(sid<0xfffffffa){
   if(seen.has(sid)||chunks.length>sectorCount)fail('พบห่วงโซ่ Sector ไม่ถูกต้อง');
   seen.add(sid);
   const chunk=sector(sid);size+=chunk.length;
   if(size>limit+sectorSize)fail('ข้อมูล Excel มีขนาดเกินกำหนด');
   chunks.push(chunk);
   if(sid>=FAT.length)fail();
   sid=FAT[sid];
  }
  const merged=new Uint8Array(size);let at=0;
  for(const part of chunks){merged.set(part,at);at+=part.length}
  return merged;
 }
 const directory=chain(U32(48)),dv=new DataView(directory.buffer,directory.byteOffset,directory.byteLength);
 const dirEntries=[];
 for(let i=0;i+128<=directory.length;i+=128){
  const len=dv.getUint16(i+64,true),typ=directory[i+66];
  if(!typ||len<2||len>64||len%2)continue;
  const name=new TextDecoder('utf-16le').decode(directory.subarray(i,i+len-2));
  dirEntries.push({name,typ,start:dv.getUint32(i+116,true),
   size:dv.getUint32(i+120,true)});
 }
 const workbook=dirEntries.find(e=>e.typ===2&&(e.name==='Workbook'||e.name==='Book'));
 if(!workbook)fail('ไม่พบข้อมูล Workbook ใน .xls');
 if(workbook.size<4096)fail('ไฟล์ .xls รูปแบบเก่าเกินไป กรุณาบันทึกใหม่เป็น Excel 97–2003');
 if(workbook.size>LIMIT)fail('ไฟล์ Excel ใหญ่เกินกำหนด');
 const data=chain(workbook.start).subarray(0,workbook.size);
 const BIFF=new DataView(data.buffer,data.byteOffset,data.byteLength);
 const entries=[];
 for(let at=0;at+4<=data.length;){
  const type=BIFF.getUint16(at,true),length=BIFF.getUint16(at+2,true);
  if(at+4+length>data.length)fail('ข้อมูลภายใน Excel ไม่ครบ');
  entries.push({type,at,payload:data.subarray(at+4,at+4+length)});
  at+=4+length;
  if(entries.length>150000)fail('Excel มีรายการมากเกินกำหนด');
 }
 if(entries.some(e=>e.type===0x2f))fail('ไฟล์ Excel นี้ตั้งรหัสผ่านป้องกันไฟล์');
 const sheets=[];
 for(const entry of entries){
  if(entry.type!==0x85)continue;
  const p=entry.payload;
  if(p.length<8)fail();
  const v=new DataView(p.buffer,p.byteOffset,p.byteLength);
  const nameLength=p[6],wide=Boolean(p[7]&1);
  if(p.length<8+nameLength*(wide?2:1))fail();
  const name=new TextDecoder(wide?'utf-16le':'latin1').decode(p.subarray(8,8+nameLength*(wide?2:1)));
  if((p[5]&3)===0)sheets.push({offset:v.getUint32(0,true),name});
 }
 if(!sheets.length)fail('ไม่พบชีตข้อมูลในไฟล์ Excel');
 const sstIndex=entries.findIndex(e=>e.type===0xfc);
 let strings=[];
 if(sstIndex>=0){
  const parts=[entries[sstIndex].payload];
  for(let i=sstIndex+1;i<entries.length&&entries[i].type===0x3c;i++)parts.push(entries[i].payload);
  let part=0,pos=0;
  const readRaw=()=>{
   while(part<parts.length&&pos>=parts[part].length){part++;pos=0}
   if(part>=parts.length)fail('ตารางข้อความ Excel ไม่ครบ');
   return parts[part][pos++];
  };
  const next16=()=>readRaw()|(readRaw()<<8);
  const next32=()=>((readRaw()|(readRaw()<<8)|(readRaw()<<16)|(readRaw()<<24))>>>0);
  const total=next32(),distinct=next32();
  if(total>150000||distinct>150000)fail('ไฟล์ Excel มีข้อความมากเกินกำหนด');
  for(let i=0;i<distinct;i++){
   const count=next16(),flags=readRaw();
   const runs=(flags&8)?next16():0;
   const extra=(flags&4)?next32():0;
   if(count>32767||runs>8192||extra>500000)fail('ข้อความ Excel ยาวผิดปกติ');
   let wide=Boolean(flags&1),value='';
   for(let k=0;k<count;k++){
    if(part>=parts.length)fail();
    if(pos>=parts[part].length){
     part++;pos=0;
     if(part>=parts.length)fail();
     wide=Boolean(readRaw()&1);
    }
    const c=wide?next16():readRaw();
    value+=String.fromCharCode(c);
   }
   for(let j=0;j<runs*4+extra;j++)readRaw();
   strings.push(value);
  }
 }
 const sorted=[...sheets].sort((a,b)=>a.offset-b.offset);
 const start=sorted[0].offset,end=sorted[1]?.offset??data.length;
 if(start>=end||end>data.length)fail('ตำแหน่งแผ่นงาน Excel ไม่ถูกต้อง');
 const rows=new Map();
 const cell=(row,col,val)=>{
  if(row<0||row>5000||col<0||col>=30)return;
  if(!rows.has(row))rows.set(row,[]);
  rows.get(row)[col]=String(val??'');
 };
 const rkValue=rk=>{
  let num;
  if(rk&2)num=(rk>>2);
  else{
   const v=new DataView(new ArrayBuffer(8));v.setUint32(0,0,true);
   v.setUint32(4,rk&0xfffffffc,true);num=v.getFloat64(0,true);
  }
  if(rk&1)num/=100;
  if(!Number.isFinite(num))fail('ข้อมูลตัวเลข Excel ไม่ถูกต้อง');
  return String(num);
 };
 for(const entry of entries){
  if(entry.at<start||entry.at>=end)continue;
  const p=entry.payload;
  const dv=new DataView(p.buffer,p.byteOffset,p.byteLength);
  const u16=i=>i+2<=p.length?dv.getUint16(i,true):fail();
  const u32=i=>i+4<=p.length?dv.getUint32(i,true):fail();
  if(entry.type===0xfd){
   if(p.length<10)fail();
   const n=u32(6);if(n>=strings.length)fail('ข้อมูลข้อความ Excel มีอ้างอิงไม่ถูกต้อง');
   cell(u16(0),u16(2),strings[n]);
  }else if(entry.type===0x27e){
   if(p.length<10)fail();cell(u16(0),u16(2),rkValue(u32(6)));
  }else if(entry.type===0xbd){
   if(p.length<12||(p.length-6)%6!==0)fail();
   const row=u16(0),first=u16(2),last=u16(p.length-2);
   if(last<first||last-first!==(p.length-6)/6-1)fail();
   for(let col=first;col<=last;col++)cell(row,col,rkValue(u32(6+(col-first)*6)));
  }else if(entry.type===0x203){
   if(p.length<14)fail();
   const num=dv.getFloat64(6,true);if(!Number.isFinite(num))fail();
   cell(u16(0),u16(2),num);
  }else if(entry.type===0x204){
   if(p.length<9)fail();
   const count=u16(6),wide=Boolean(p[8]&1),len=count*(wide?2:1);
   if(9+len>p.length)fail();
   const str=new TextDecoder(wide?'utf-16le':'latin1').decode(p.subarray(9,9+len));
   cell(u16(0),u16(2),str);
  }else if(entry.type===0x6){
   fail('ไฟล์มีสูตร Excel ในแผ่นข้อมูลบุคลากร กรุณาแทนสูตรด้วยค่าข้อความก่อนนำเข้า');
  }
 }
 const indexes=[...rows.keys()].sort((a,b)=>a-b);
 if(!indexes.length||indexes[0]!==0)
  fail('ไม่พบหัวตารางบุคลากรในชีตแรก');
 // A blank, freshly downloaded template has headers but no personnel rows;
 // the UI reports this as an empty file after the workbook is safely parsed.
 return indexes.map(row=>{
  const values=rows.get(row)||[];
  const result=Array.from({length:Math.max(11,values.length)},(_,col)=>values[col]||'');
  result.source_row=row+1;return result;
 });
}
export async function readXlsRows(file){
 if(!file||!/\.xls$/i.test(file.name))fail('โปรดเลือกไฟล์ .xls');
 if(file.size>LIMIT)fail('ไฟล์ .xls ใหญ่เกิน 8 MB');
 return parseXlsBytes(new Uint8Array(await file.arrayBuffer()));
}

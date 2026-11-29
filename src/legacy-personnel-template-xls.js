// Single authorized personnel-import template for RD CONNECT.
// Generates native OLE2 / BIFF8 Excel 97-2003 .xls with two sheets:
// Sheet1 (the exact 11 original columns) and คำแนะนำ (school instructions).
// No real account credentials or national IDs are ever bundled in this file.
export const PERSONNEL_COLUMNS=Object.freeze([
 'username','password','id_national','titlename','name','surname',
 'ตำแหน่งROLE','position','person_type','SUBJECT ','MOBILE'
]);
export const PERSONNEL_GUIDE=Object.freeze([
 ['คำแนะนำ','คู่มือไฟล์นำเข้าบุคลากร RD CONNECT — เปิดและบันทึกเป็น Excel 97–2003 (.xls) เท่านั้น'],
 ['การใช้งาน','กรอกบุคลากรใน Sheet1 เริ่มแถว 2 โดยคงหัวตารางทั้ง 11 คอลัมน์เดิม ห้ามเปลี่ยนชื่อ/สลับคอลัมน์'],
 ['ขั้นตอน','1) ดาวน์โหลดไฟล์นี้  2) กรอก Sheet1  3) อัปโหลดที่ผู้ดูแลระบบ > ศูนย์นำเข้าข้อมูล > บุคลากร'],
 ['ขั้นตอน','4) ตรวจสอบผลรายแถว  5) กดยืนยันบันทึก • ใช้ Username เป็นคีย์จับคู่บัญชีเดิม'],
 ['ไฟล์','รองรับเฉพาะ .xls; ไฟล์ .xlsx และ .csv ไม่ใช่รูปแบบนำเข้าบุคลากรของโรงเรียน'],
 ['username','ภาษาอังกฤษ a-z, เลข 0-9, จุด/ขีด ความยาว 3–40 ตัว ต้องไม่ซ้ำกันในระบบ'],
 ['password','รหัสผ่านของบัญชีใหม่: ครูอย่างน้อย 10 ตัว / ฝ่ายกิจการอย่างน้อย 12 ตัว • ห้ามใช้เลขบัตรประชาชน'],
 ['password','สำหรับบัญชีที่มี Username อยู่แล้ว เว้นว่างได้ • ระบบไม่เปลี่ยนรหัสผ่านเดิม'],
 ['id_national','ตัวเลข 13 หลัก ไม่ใส่ขีด • ต้องเป็นข้อมูลจริงและไม่ซ้ำกัน • ตั้งรูปแบบเซลล์เป็น Text เพื่อรักษา 0 นำหน้า'],
 ['titlename','คำนำหน้า เช่น นาย / นาง / นางสาว (หรือคำนำหน้าที่ใช้จริง)'],
 ['name','ชื่อจริงของบุคลากร ภาษาไทยหรืออังกฤษ'],['surname','นามสกุลของบุคลากร ภาษาไทยหรืออังกฤษ'],
 ['ตำแหน่งROLE','รหัสกลุ่มบุคคลเดิมด้านล่าง • ไม่ใช่สิทธิ์ Admin ของ RD CONNECT'],
 ['ROLE','0 = บุคคลทั่วไป (เก็บทะเบียนบุคลากรเท่านั้น)'],
 ['ROLE','1 = นักเรียน • ใช้ศูนย์นำเข้านักเรียน ไม่ใช้ไฟล์บุคลากร'],
 ['ROLE','2 = ผู้ปกครอง • ใช้เมนูผู้ปกครอง ไม่ใช้ไฟล์บุคลากร'],
 ['ROLE','3 = ครู • เพิ่มบัญชีครูได้เมื่อข้อมูลและรหัสผ่านถูกต้อง'],
 ['ROLE','4 = เจ้าหน้าที่ • เก็บทะเบียน; ถ้า position=12 จึงจัดเป็นฝ่ายกิจการได้'],
 ['ROLE','5 = ผู้บริหาร • เก็บทะเบียนเท่านั้น ไม่สร้างบัญชีผู้ดูแลโดยอัตโนมัติ'],
 ['ROLE','6 = ผู้ดูแลระบบเดิม • ไม่อนุญาตให้นำเข้าเป็นสิทธิ์ Admin'],
 ['POSITION','รหัสตำแหน่ง/หน้าที่หลักตามระบบโรงเรียน'],
 ['POSITION','0 ลูกจ้าง | 1 ผู้อำนวยการ | 2 รองผู้อำนวยการ | 3 ครู'],
 ['POSITION','4 ปฏิบัติหน้าที่รองผู้อำนวยการ | 5 ครูอัตราจ้าง | 6 เจ้าหน้าที่ธุรการ'],
 ['POSITION','7 เจ้าหน้าที่บุคคล | 8 เจ้าหน้าที่พัสดุ | 9 เจ้าหน้าที่การเงิน'],
 ['POSITION','10 เจ้าหน้าที่แผนงาน | 11 เจ้าหน้าที่ประกันคุณภาพ | 12 เจ้าหน้าที่กิจการนักเรียน'],
 ['POSITION','13 เจ้าหน้าที่วัดและประเมินผล | 14 เจ้าหน้าที่สารสนเทศ | 15 เจ้าหน้าที่ดูแลช่วยเหลือนักเรียน'],
 ['POSITION','16 เจ้าหน้าที่ดูแลสุขภาพนักเรียน | 17 เจ้าหน้าที่เรียนรวม | 18 เจ้าหน้าที่กิจกรรมชุมนุม'],
 ['POSITION','19 เจ้าหน้าที่ห้องสมุด | 20 เจ้าหน้าที่สารบรรณกลุ่มงาน | 21 หัวหน้ากลุ่มงาน'],
 ['POSITION','22 เจ้าหน้าที่จัดทำเว็บไซต์ | 23 เจ้าหน้าที่จัดการวิชาเพิ่มเติม | 24 หัวหน้าระดับชั้น'],
 ['POSITION','25 เจ้าหน้าที่วิชาการ | 26 เจ้าหน้าที่ระบบผลการเรียนนักเรียน'],
 ['person_type','1 ข้าราชการครู | 2 ครูพิเศษ | 3 เจ้าหน้าที่ | 4 ลูกจ้างประจำ | 5 ลูกจ้างชั่วคราว'],
 ['SUBJECT','0 ฝ่ายบริหาร | 1 ภาษาไทย | 2 คณิตศาสตร์ | 3 วิทยาศาสตร์และเทคโนโลยี'],
 ['SUBJECT','4 สังคมศึกษา ศาสนาและวัฒนธรรม | 5 สุขศึกษาและพลศึกษา | 6 ศิลปะ'],
 ['SUBJECT','7 การงานอาชีพ | 8 ภาษาต่างประเทศ | 9 กิจกรรมพัฒนาผู้เรียน | 10 อื่นๆ'],
 ['MOBILE','เบอร์โทรศัพท์ 10 หลักขึ้นต้นด้วย 0 • ตั้งรูปแบบเซลล์เป็น Text เพื่อรักษา 0 นำหน้า'],
 ['บัญชีเดิม','เลือกตรวจและบันทึก: อัปเดตชื่อ/ข้อมูลทะเบียนบุคลากร โดยคงรหัสผ่าน สิทธิ์เดิม และข้อมูลเช็คชื่อ'],
 ['ครูที่ปรึกษา','หลังนำเข้าให้มอบหมายครูที่ปรึกษาและหัวหน้าระดับในเมนูฝ่ายกิจการ ไม่เดาห้องจากตำแหน่ง'],
 ['ความปลอดภัย','ห้ามแชร์ไฟล์ที่มีเลขบัตรประชาชน/รหัสผ่าน • บันทึกไฟล์ต้นฉบับไว้ในพื้นที่ปลอดภัย'],
 ['ผลตรวจ','ระบบจะแสดงชื่อ/Username/ผลตรวจ ไม่แสดงเลขบัตรประชาชนหรือรหัสผ่านจากไฟล์']
]);
function writeU16(arr,n){arr.push(n&255,(n>>>8)&255)}
function writeU32(arr,n){arr.push(n&255,(n>>>8)&255,(n>>>16)&255,(n>>>24)&255)}
function unicode(str){
 const out=[];
 for(let i=0;i<str.length;i++)writeU16(out,str.charCodeAt(i));
 return out;
}
function record(type,bytes){
 if(bytes.length>8224)throw Error('Excel record exceeds BIFF8 limit');
 const out=[];writeU16(out,type);writeU16(out,bytes.length);
 return Uint8Array.from([...out,...bytes]);
}
function concat(parts){
 const total=parts.reduce((sum,p)=>sum+p.length,0);
 const out=new Uint8Array(total);let offset=0;
 for(const part of parts){out.set(part,offset);offset+=part.length}
 return out;
}
function bof(kind){
 const bytes=[];writeU16(bytes,0x0600);writeU16(bytes,kind);
 writeU16(bytes,0x0dbb);writeU16(bytes,0x07cc);
 writeU32(bytes,0x00000041);writeU32(bytes,0x00000006);
 return record(0x0809,bytes);
}
function strRecord(value){
 const text=String(value),b=unicode(text);
 if(text.length>32767)throw Error('Excel text too long');
 const out=[];writeU16(out,text.length);out.push(1);out.push(...b);
 return out;
}
function makeSST(values){
 const data=[];writeU32(data,values.length);writeU32(data,values.length);
 for(const value of values)data.push(...strRecord(value));
 if(data.length>8224)throw Error('Template instructions exceed single SST record');
 return record(0x00fc,data);
}
function boundSheet(name,offset){
 const encoded=unicode(name),p=[];writeU32(p,offset);
 p.push(0,0,name.length,1);p.push(...encoded);
 return record(0x0085,p);
}
function simpleFont(bold=false){
 const bytes=[];writeU16(bytes,220);writeU16(bytes,0);
 writeU16(bytes,0x7fff);writeU16(bytes,bold?700:400);
 writeU16(bytes,0);bytes.push(0,0,134,0);
 const name='Tahoma';bytes.push(name.length,1,...unicode(name));
 return record(0x31,bytes);
}
function xf(font,format){
 const bytes=new Array(20).fill(0);
 bytes[0]=font&255;bytes[1]=font>>>8;
 bytes[2]=format&255;bytes[3]=format>>>8;
 bytes[4]=1; // cell XF; preserve text format
 return record(0xe0,bytes);
}
function dimensions(rows,cols){
 const b=[];writeU32(b,0);writeU32(b,rows);
 writeU16(b,0);writeU16(b,cols);writeU16(b,0);
 return record(0x200,b);
}
function columnInfo(col,width,xfIndex=1){
 const b=[];writeU16(b,col);writeU16(b,col);
 writeU16(b,width*256);writeU16(b,xfIndex);
 writeU16(b,0);writeU16(b,0);
 return record(0x7d,b);
}
function labelSst(row,col,index,xfIndex=1){
 const b=[];writeU16(b,row);writeU16(b,col);
 writeU16(b,xfIndex);writeU32(b,index);
 return record(0xfd,b);
}
function makeSheet(grid,map,widths){
 const parts=[bof(0x10),dimensions(Math.max(grid.length,100),widths.length)];
 widths.forEach((w,i)=>parts.push(columnInfo(i,w,1)));
 grid.forEach((row,r)=>row.forEach((value,c)=>{
  if(value!==''&&value!==null&&value!==undefined)
   parts.push(labelSst(r,c,map.get(value),r===0||c===0?2:1));
 }));
 parts.push(record(0xa,[]));
 return concat(parts);
}
function directoryEntry(name,type,start,size,child=0xffffffff){
 const b=new Uint8Array(128),v=new DataView(b.buffer);
 const nameData=unicode(name+'\0');
 if(nameData.length>64)throw Error('Directory name too long');
 b.set(nameData,0);v.setUint16(64,nameData.length,true);
 b[66]=type;b[67]=1;
 v.setUint32(68,0xffffffff,true);v.setUint32(72,0xffffffff,true);
 v.setUint32(76,child,true);
 v.setUint32(116,start,true);v.setUint32(120,size,true);
 return b;
}
function wrapOle(workbook){
 const sectorSize=512;
 const paddedSize=Math.max(4096,Math.ceil(workbook.length/sectorSize)*sectorSize);
 const workbookSectors=paddedSize/sectorSize;
 // A single 512-byte FAT sector covers at most 128 sectors total.
 if(workbookSectors+2>128)throw Error('Template too large for one FAT sector');
 const directorySector=workbookSectors,fatSector=workbookSectors+1;
 const out=new Uint8Array((workbookSectors+3)*sectorSize);
 const v=new DataView(out.buffer);
 out.set([0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1],0);
 v.setUint16(24,0x003e,true);v.setUint16(26,3,true);
 v.setUint16(28,0xfffe,true);v.setUint16(30,9,true);
 v.setUint16(32,6,true);v.setUint32(44,1,true);
 v.setUint32(48,directorySector,true);v.setUint32(56,4096,true);
 v.setUint32(60,0xfffffffe,true);v.setUint32(64,0,true);
 v.setUint32(68,0xfffffffe,true);v.setUint32(72,0,true);
 v.setUint32(76,fatSector,true);
 for(let i=1;i<109;i++)v.setUint32(76+i*4,0xffffffff,true);
 out.set(workbook,sectorSize);
 const d=new Uint8Array(sectorSize);
 d.set(directoryEntry('Root Entry',5,0xfffffffe,0,1),0);
 d.set(directoryEntry('Workbook',2,0,paddedSize),128);
 out.set(d,sectorSize*(directorySector+1));
 for(let i=0;i<128;i++)v.setUint32(sectorSize*(fatSector+1)+i*4,0xffffffff,true);
 for(let i=0;i<workbookSectors;i++)
  v.setUint32(sectorSize*(fatSector+1)+i*4,
   i+1<workbookSectors?i+1:0xfffffffe,true);
 v.setUint32(sectorSize*(fatSector+1)+directorySector*4,0xfffffffe,true);
 v.setUint32(sectorSize*(fatSector+1)+fatSector*4,0xfffffffd,true);
 return out;
}
export function createPersonnelXlsTemplate(){
 const data=[PERSONNEL_COLUMNS],guide=PERSONNEL_GUIDE;
 const unique=[...new Set(data.flat().concat(guide.flat()))];
 const indices=new Map(unique.map((value,index)=>[value,index]));
 const formats=[simpleFont(false),simpleFont(true),
  xf(0,0),xf(0,49),xf(1,49)];
 const first=makeSheet(data,indices,[22,26,22,18,24,25,17,16,17,16,18]);
 const second=makeSheet(guide,indices,[28,88]);
 const globally=(offsetA,offsetB)=>concat([
  bof(0x5),record(0x42,[0xb0,0x04]),
  ...formats,boundSheet('Sheet1',offsetA),
  boundSheet('คำแนะนำ',offsetB),
  makeSST(unique),record(0xa,[])
 ]);
 const before=globally(0,0);
 const global=globally(before.length,before.length+first.length);
 const bytes=wrapOle(concat([global,first,second]));
 return bytes;
}

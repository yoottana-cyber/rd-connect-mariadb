'use strict';
const {spawn}=require('node:child_process');
const C=require('./core.cjs');
const {teacherRoom,staff}=require('./service.cjs');

// FFmpeg's mpjpeg muxer supplies explicit Content-Length for each complete JPEG.
function reader(onFrame){
 let pending=Buffer.alloc(0),size=0;
 return chunk=>{
  pending=Buffer.concat([pending,chunk]);
  while(pending.length){
   if(!size){
    const end=pending.indexOf('\r\n\r\n');
    if(end<0){if(pending.length>1024)throw Error('header');return}
    const header=pending.subarray(0,end).toString('ascii');
    size=Number(/(?:^|\r\n)Content-length:\s*(\d+)/i.exec(header)?.[1]);
    if(!Number.isSafeInteger(size)||size<4||size>1024*1024)throw Error('size');
    pending=pending.subarray(end+4);
   }
   if(pending.length<size)return;
   const jpeg=pending.subarray(0,size);
   if(jpeg.readUInt16BE(0)!==0xffd8||jpeg.readUInt16BE(size-2)!==0xffd9)throw Error('jpeg');
   onFrame(jpeg);pending=pending.subarray(size);size=0;
  }
 };
}

function relay(launch=spawn){
 let child=null,latest=null,sequence=0,idle=null,lastStart=0,failure='',lastFrame=0;
 function close(){
  clearTimeout(idle);const old=child;child=null;latest=null;old?.kill('SIGKILL');
 }
 function read(env,after){
  const now=Date.now();
  if(child&&now-lastFrame>12000){close();failure='ip_camera_timeout';lastStart=now}
  if(!child){
   if(failure&&now-lastStart<3000)throw C.err(503,failure);
   let source;try{source=new URL(env.RD_GATE_CAMERA_RTSP_URL)}catch{throw C.err(503,'ip_camera_config')}
   if(source.protocol!=='rtsp:'||!source.hostname)throw C.err(503,'ip_camera_config');
   const args=['-nostdin','-hide_banner','-loglevel','error','-rtsp_transport','tcp','-i',source.href,
    '-an','-vf','fps=4,scale=800:800:force_original_aspect_ratio=decrease','-c:v','mjpeg','-threads','1','-q:v','4','-f','mpjpeg','pipe:1'];
   const proc=launch(env.RD_FFMPEG_PATH||'ffmpeg',args,{stdio:['ignore','pipe','ignore'],windowsHide:true});
   child=proc;lastStart=lastFrame=now;failure='';
   function fail(code){if(child===proc){close();failure=code;lastStart=Date.now()}}
   const consume=reader(jpeg=>{latest=Buffer.from(jpeg);sequence++;lastFrame=Date.now()});
   proc.stdout.on('data',part=>{if(child===proc)try{consume(part)}catch{fail('ip_camera_stream')}});
   proc.on('error',err=>fail(err.code==='ENOENT'?'ip_camera_ffmpeg_missing':'ip_camera_unavailable'));
   proc.on('exit',()=>fail('ip_camera_unavailable'));
  }
  clearTimeout(idle);idle=setTimeout(close,15000);idle.unref?.();
  return latest&&now-lastFrame<1800&&sequence!==after?
   {sequence,jpeg:latest.toString('base64')}:{waiting:true};
 }
 return {read,close};
}
const shared=relay();
async function handle(db,u,env,action,body){
 staff(u);await teacherRoom(db,u,C.id(body.classroom_id),'daily');
 const allowed=Boolean(env.RD_GATE_CAMERA_RTSP_URL)&&(u.role==='admin'||
  String(env.RD_GATE_CAMERA_STAFF_IDS||'').split(',').map(s=>s.trim()).includes(String(u.id)));
 if(action==='camera-status')return {available:allowed};
 if(!allowed)throw C.err(403,'ip_camera_forbidden');
 return shared.read(env,Number(body.after)||0);
}
module.exports={handle,reader,relay,readConfigured:(env,after)=>shared.read(env,after),close:shared.close};

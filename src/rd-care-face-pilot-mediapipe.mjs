// Locally hosted @mediapipe/tasks-vision 1.2.3 + BlazeFace model.
// Does not identify people. All camera inference runs on this browser/device.
// No externally hosted JS, model, or inference endpoint is used.
import {FilesetResolver,FaceDetector} from './face-vision/vision_bundle.mjs';
export async function createDetector(){
 const root=new URL('./face-vision/',import.meta.url);
 const wasm=new URL('wasm/',root).href.replace(/\/$/,'');
 const fileset=await FilesetResolver.forVisionTasks(wasm);
 const detector=await FaceDetector.createFromOptions(fileset,{
  baseOptions:{
   modelAssetPath:new URL('blaze_face_short_range.tflite',root).href,
   delegate:'CPU'
  },
  runningMode:'VIDEO',
  minDetectionConfidence:0.55
 });
 let last=0;
 return {
  engine:'mediapipe',
  detect(video){
   // The API is synchronous and requires monotonically increasing timestamps.
   last=Math.max(last+1,performance.now());
   const result=detector.detectForVideo(video,last);
   return (result?.detections||[]).slice(0,5).flatMap(hit=>{
    const b=hit?.boundingBox;
    if(!b||![b.originX,b.originY,b.width,b.height].every(Number.isFinite))return [];
    return [{boundingBox:{x:b.originX,y:b.originY,width:b.width,height:b.height}}];
   });
  },
  close(){detector.close()}
 };
}

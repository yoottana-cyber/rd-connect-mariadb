// Locally hosted MediaPipe Tasks Vision 1.2.3 + BlazeFace.
// Detection only. No image/frame upload, identity recognition or persistence.
// Safely tries standard WASM loader, then MediaPipe's alternate ES module loader.
import {FilesetResolver,FaceDetector} from './face-vision/vision_bundle.mjs';

export async function createDetector({onStage}={}){
 const report=typeof onStage==='function'?onStage:()=>{};
 const root=new URL('./face-vision/',import.meta.url);
 const wasm=new URL('wasm/',root).href.replace(/\/$/,'');
 const modelUrl=new URL('blaze_face_short_range.tflite',root).href;
 let lastError=null,failures=[];
 for(const alternative of [
  {label:'standard',useModule:false},
  {label:'module',useModule:true}
 ]){
  let phase='wasm_resolve_'+alternative.label;
  try{
   report(phase);
   const fileset=await FilesetResolver.forVisionTasks(wasm,alternative.useModule);
   phase='detector_init_'+alternative.label;
   report(phase);
   const detector=await FaceDetector.createFromOptions(fileset,{
    baseOptions:{modelAssetPath:modelUrl,delegate:'CPU'},
    runningMode:'VIDEO',
    minDetectionConfidence:0.55
   });
   report('ready');
   let last=0;
   return {
    engine:'mediapipe',
    loader:alternative.label,
    detect(video){
     // Strictly increasing timestamps required by MediaPipe's VIDEO graph.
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
  }catch(error){
   lastError=error;
   // Only the stage and error class are carried forward; no user data or
   // camera frame leaves the browser.
   failures.push({loader:alternative.label,
    stage:phase,
    name:String(error?.name||'Error').slice(0,45),
    message:String(error?.message||error||'unknown').slice(0,320)});
  }
 }
 const failure=new Error('mediapipe_initialization_failed');
 failure.name='FaceDetectorInitializationError';
 failure.stage='mediapipe_initialization';
 failure.attempts=failures;
 failure.cause=lastError;
 throw failure;
}

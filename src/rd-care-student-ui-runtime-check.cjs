'use strict';
// Read-only deployment probe. Unlike a file-existence check, this executes
// the very same compatibility -> LIVE UI -> branding pipeline as static serving.
const fs=require('node:fs'),path=require('node:path');
const LegacyPreview=require('./legacy-preview.cjs');
const LiveUI=require('./legacy-live-ui.cjs');
const Branding=require('./rd-care-branding.cjs');
const ORIGINAL=path.resolve(__dirname,'../legacy-original-web/portal-ui.js');
const MARK='/* RD_CARE_STUDENT_DASHBOARD_V3 */';
function inspectText(assembled){
 const text=String(assembled||'');
 const v3=text.includes(MARK)&&
  text.includes('data-student-dashboard="v3"')&&
  text.includes('studentV3Markup()')&&
  text.includes('studentV3Load()');
 return {student_dashboard:v3?'v3':'legacy',
  student_dashboard_rendered:v3,
  portal_ui_status:v3?'ready':'renderer_not_applied'};
}
function inspectRuntime(){
 try{
  const raw=fs.readFileSync(ORIGINAL,'utf8');
  const compat=LegacyPreview.patchPortalUi(raw).text;
  const live=LiveUI.cleanLiveUi('portal-ui.js',compat);
  const output=Branding.branding('portal-ui.js',live);
  return inspectText(output);
 }catch{
  // No stack traces, paths or credentials in the public diagnostic endpoint.
  return {student_dashboard:'unavailable',
   student_dashboard_rendered:false,portal_ui_status:'runtime_error'};
 }
}
module.exports={inspectRuntime,inspectText,MARK};

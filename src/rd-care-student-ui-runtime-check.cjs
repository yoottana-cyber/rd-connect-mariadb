'use strict';
// Read-only deployment probe, using the same compatibility -> LIVE UI -> branding pipeline
// as static serving. Only feature flags and a truncated source digest are exposed.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const LegacyPreview=require('./legacy-preview.cjs');
const LiveUI=require('./legacy-live-ui.cjs');
const Branding=require('./rd-care-branding.cjs');
const ORIGINAL=path.resolve(__dirname,'../legacy-original-web/portal-ui.js');
const MARK='/* RD_CARE_STUDENT_DASHBOARD_V3 */';
const ANCHORS=Object.freeze({
  student_state:' const pushParams=new URLSearchParams(location.search);',
  records_reset:'  const version=++requestVersion;\n  state.records=null;state.truancy=[];',
  dashboard_function:' function renderDashboard(){',
  home_section:'<section class="rd-portal-hero" data-portal-panel="home">',
  next_section:'<section class="rd-portal-panel" data-portal-panel="attendance">',
  date_filter_binding:'  bindDateFilters();'
});
function inspectText(assembled){
 const text=String(assembled||'');
 const v3=text.includes(MARK)&&
  text.includes('data-student-dashboard="v3"')&&
  text.includes('studentV3Markup()')&&
  text.includes('studentV3Load()');
 const guardianV3=v3&&
  text.includes('guardian?guardianV3Markup():studentV3Markup()')&&
  text.includes('function guardianV3Markup()')&&
  text.includes("['student','guardian'].includes(state.account?.role)");
 return {student_dashboard:v3?'v3':'legacy',
  student_dashboard_rendered:v3,
  guardian_dashboard:guardianV3?'v3':'legacy',
  guardian_dashboard_rendered:guardianV3,
  portal_ui_status:v3?'ready':'renderer_not_applied'};
}
function inspectRuntime(){
 try{
  const raw=fs.readFileSync(ORIGINAL,'utf8');
  const compat=LegacyPreview.patchPortalUi(raw).text;
  const live=LiveUI.cleanLiveUi('portal-ui.js',compat);
  const output=Branding.branding('portal-ui.js',live);
  const result=inspectText(output);
  // The school-settings UI is assembled from a separate served source file.
  // Check the actual adapter result, not whether a file happens to exist.
  try{
   const school=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/school-settings.js'),'utf8');
   result.admin_semester_management_rendered=
    LiveUI.cleanLiveUi('school-settings.js',school).includes('/* RD_CARE_SEMESTER_MANAGEMENT_V3 */');
  }catch{result.admin_semester_management_rendered=false}
  // Verify the affairs late report is actually wired into the served menu and page.
  try{
   const root=path.resolve(__dirname,'../legacy-original-web');
   const gate=LiveUI.cleanLiveUi('late-gate.js',fs.readFileSync(path.join(root,'late-gate.js'),'utf8'));
   const app=LiveUI.cleanLiveUi('app.js',fs.readFileSync(path.join(root,'app.js'),'utf8'));
   const nav=LiveUI.cleanLiveUi('navigation-ui.js',fs.readFileSync(path.join(root,'navigation-ui.js'),'utf8'));
   result.affairs_late_statistics_rendered=
    gate.includes('/* RD_CARE_LATE_STATISTICS_UI_V1 */')&&
    app.includes('/* RD_CARE_LATE_STATISTICS_APP_V1 */')&&
    nav.includes('/* RD_CARE_LATE_STATISTICS_NAV_V1 */');
   result.affairs_late_statistics_v2_rendered=
    result.affairs_late_statistics_rendered&&
    gate.includes('/* RD_CARE_LATE_STATISTICS_TERM_AUDIT_V2 */');
   result.late_followups_rendered=
    app.includes('/* RD_CARE_LATE_FOLLOWUPS_APP_V1 */')&&
    nav.includes('/* RD_CARE_LATE_FOLLOWUPS_NAV_V1 */');
  }catch{result.affairs_late_statistics_rendered=false;
   result.affairs_late_statistics_v2_rendered=false;
   result.late_followups_rendered=false}
  // This diagnostic does not return any student data, source text or secrets.
  // On a partial deployment, report exactly which V3 prerequisites are absent.
  if(!result.student_dashboard_rendered){
   const missing=Object.entries(ANCHORS)
    .filter(([,needle])=>live.split(needle).length!==2)
    .map(([label])=>label);
   result.portal_ui_diagnostic={
    source_bytes:Buffer.byteLength(raw),
    source_sha256_16:crypto.createHash('sha256').update(raw).digest('hex').slice(0,16),
    compat_changed:compat!==raw,
    live_dashboard_v2:live.includes('/* RD_CARE_PORTAL_DASHBOARD_V2 */'),
    v3_marker_before_branding:live.includes(MARK),
    v3_marker_after_branding:output.includes(MARK),
    missing_v3_anchors:missing
   };
  }
  return result;
 }catch{
  // No stack traces, source paths or credentials in this public endpoint.
  return {student_dashboard:'unavailable',guardian_dashboard:'unavailable',
   student_dashboard_rendered:false,guardian_dashboard_rendered:false,
   admin_semester_management_rendered:false,affairs_late_statistics_rendered:false,
   affairs_late_statistics_v2_rendered:false,late_followups_rendered:false,
   portal_ui_status:'runtime_error'};
 }
}
module.exports={inspectRuntime,inspectText,MARK};

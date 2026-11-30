'use strict';
/* V3 bridge transforms only the LIVE served staff module; archived RAR is untouched.
   This is a presentation adapter: no fetch, SQL, route dispatch or auth changes. */
const SIGNATURE='/* RD_CARE_APP_SHELL_V3 */';
const PAIRS=[
 ['<main class="shell rd-shell">','<main class="shell rd-shell rd-v3-app" data-rd-ui="v3">'],
 ['<header class="top"><div class="brand">','<header class="top rd-v3-topbar"><div class="brand">'],
 ['<aside class="rd-sidebar" aria-label="เมนูด้านข้าง">',
  '<aside class="rd-sidebar rd-v3-sidebar" aria-label="เมนูด้านข้าง">'],
 ['<div class="rd-workspace">','<div class="rd-workspace rd-v3-content" id="rdWorkspace">'],
 ['<section class="stack rd-care-dashboard tw:font-sarabun tw:min-w-0"',
  '<section class="stack rd-care-dashboard rd-v3-dashboard tw:font-sarabun tw:min-w-0"'],
 ['<div class="rd-care-dash-board rd-v2-dashboard-grid">',
  '<div class="rd-care-dash-board rd-v3-dashboard-grid">'],
 ['<header class="dashboard-hero rd-care-dash-hero tw:!rounded-3xl">',
  '<header class="dashboard-hero rd-care-dash-hero rd-v3-hero tw:!rounded-3xl">'],
 ['<p class="rd-v2-hero-kicker">','<p class="rd-v3-hero-kicker">'],
 ['    ${advisory}\n    <section class="rd-care-dash-section rd-care-dash-summary"',
  '    <div class="rd-v3-advisory">${advisory}</div>\n    <section class="rd-care-dash-section rd-care-dash-summary rd-v3-kpis"'],
 ['<div class="rd-care-dash-column rd-care-dash-main">',
  '<div class="rd-care-dash-column rd-care-dash-main rd-v3-dashboard-main">'],
 ['<div class="rd-care-dash-analysis">',
  '<div class="rd-care-dash-analysis rd-v3-analytics">'],
 ['<aside class="rd-care-dash-column" aria-label="งานติดตามและตัวกรอง">',
  '<aside class="rd-care-dash-column rd-v3-dashboard-aside" aria-label="งานติดตามและตัวกรอง">']
];
function findAnchor(source,anchor,replacement){
 if(source.split(anchor).length===2)return {from:anchor,to:replacement};
 // The existing Tailwind LIVE adapter adds classes to main before V3.
 // Keep the original markup, classes and event bindings unchanged.
 if(anchor==='<main class="shell rd-shell">'){
  const options=[...source.matchAll(/<main class="shell rd-shell(?: [^"]*)?"[^>]*>/g)];
  if(options.length!==1)return null;
  const from=options[0][0];
  if(/\brd-v3-app\b/.test(from)||/\bdata-rd-ui=/.test(from))return null;
  return {from,to:from.replace('class="shell rd-shell',
   'class="shell rd-shell rd-v3-app').replace(/>$/,' data-rd-ui="v3">')};
 }
 if(anchor==='<div class="rd-workspace">'){
  const options=[...source.matchAll(/<div class="rd-workspace(?: [^"]*)?"[^>]*>/g)];
  if(options.length!==1)return null;
  const from=options[0][0];
  if(/\brd-v3-content\b/.test(from)||/\bid=/.test(from))return null;
  return {from,to:from.replace('class="rd-workspace',
   'class="rd-workspace rd-v3-content').replace(/>$/,' id="rdWorkspace">')};
 }
 return null;
}
function patch(input){
 const original=String(input);
 if(original.includes(SIGNATURE))return original;
 if(!original.includes('RD_CARE_DASHBOARD_V1')){
  console.warn('RD_CARE_V3_DASHBOARD_BASE_MISSING');
  return original;
 }
 const changes=PAIRS.map(([anchor,replacement])=>findAnchor(original,anchor,replacement));
 const missing=changes.map((change,i)=>change?null:PAIRS[i][0].slice(0,72)).filter(Boolean);
 if(missing.length){
  console.warn('RD_CARE_V3_ANCHOR_MISMATCH: '+missing.join(' | '));
  return original;
 }
 let result=original;
 for(const {from,to} of changes)result=result.replace(from,to);
 return result+'\n'+SIGNATURE+'\n';
}
module.exports={patch,SIGNATURE,PAIRS,findAnchor};

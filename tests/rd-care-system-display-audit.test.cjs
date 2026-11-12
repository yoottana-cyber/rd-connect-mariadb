'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const Live=require('../src/legacy-live-ui.cjs');
const {patchPortalMobileCss}=require('../src/rd-care-portal-dashboard-ui.cjs');
test('small-screen portal date choices use two columns and navigation stays readable',()=>{
 const src=fs.readFileSync(path.join(__dirname,'../legacy-original-web/portal-mobile.css'),'utf8');
 const rendered=patchPortalMobileCss(src);
 assert.match(rendered,/\.rd-portal-mobile \.rd-portal-date-modes\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)\}/);
 assert.match(rendered,/\.rd-portal-mobile \.rd-portal-date-modes button\{font-size:12px;min-height:44px\}/);
 assert.match(rendered,/\.rd-portal-mobile\[data-role="guardian"\] \.rd-portal-bottom button/);
 assert.match(rendered,/font-size:12px;min-height:68px/);
 assert.match(rendered,/\.rd-portal-mobile \.rd-portal-record-field small\{font-size:12px\}/);
 assert.equal(patchPortalMobileCss(rendered),rendered);
 assert.doesNotMatch(src,/\.rd-portal-mobile \.rd-portal-record-field small\{font-size:12px\}/);
});
test('serving current-term scores uses one displayed filter helper and remains valid JavaScript',()=>{
 const original=fs.readFileSync(path.join(__dirname,'../legacy-original-web/portal-ui.js'),'utf8');
 const source=fs.readFileSync(path.join(__dirname,'../src/rd-care-portal-term-scores-ui.cjs'),'utf8');
 assert.match(source,/EXTRA_HELPERS\+HELPERS\+" function renderDashboard\(\)\{"\);/);
 const ui=Live.cleanLiveUi('portal-ui.js',original);
 assert.equal(ui.split('function scoreDateFilterMarkup(){').length-1,1,'never inject duplicate semester render helpers');
 assert.equal(ui.split('function downloadScoreCsv(){').length-1,1,'never duplicate export action');
 assert.match(ui,/RD_CARE_CURRENT_SEMESTER_SCORES_V1/);
});

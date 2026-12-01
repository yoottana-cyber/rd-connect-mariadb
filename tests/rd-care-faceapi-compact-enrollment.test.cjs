'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=fs.readFileSync(path.join(__dirname,'../src/rd-care-face-enrollment-ui.js'),'utf8');
const reuse=vm.runInNewContext(src.slice(src.indexOf(' function reusableConsent('),src.indexOf(' function mount('))+'\nreusableConsent');
test('reuse only valid current consent',()=>{
 const r={status:'approved',sample_present:true,consent_reference:'CONSENT-123',consent_date:'2026-10-01',expires_on:'2027-01-01'};
 assert.equal(reuse(r,'2026-12-01').ref,'CONSENT-123');
 assert.equal(reuse({...r,status:'revoked'},'2026-12-01'),null);
 assert.equal(reuse({...r,sample_present:false},'2026-12-01'),null);
 assert.equal(reuse(r,'2027-01-01'),null);
});

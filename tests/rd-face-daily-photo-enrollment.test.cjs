'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const ui=fs.readFileSync(path.join(__dirname,'../src/rd-face-daily.js'),'utf8');
const css=fs.readFileSync(path.join(__dirname,'../src/rd-school-gate.css'),'utf8');
const photoSave=ui.slice(ui.indexOf('photoUi.save.onclick'),ui.indexOf('registration.next.onclick();',ui.indexOf('photoUi.save.onclick')));
test('photo enrollment reads the private portrait API or a local file only',()=>{
 assert.match(ui,/photoBase\+'api\/student-photos\/'\+encodeURIComponent\(id\)\+'\/image',\{credentials:'same-origin',cache:'no-store'\}/);
 assert.match(ui,/accept="image\/jpeg,image\/png,image\/webp" data-photo-file/);
 // CSP allows only 'self' and data: images, so never create blob: URLs.
 assert.doesNotMatch(ui,/createObjectURL/);
});
test('photo enrollment requires exactly one sufficiently large face',()=>{
 assert.match(ui,/if\(!faces\.length\)throw Error/);
 assert.match(ui,/if\(faces\.length>1\)\{faces\.forEach\(face=>face\.descriptor\.fill\(0\)\)/);
 assert.match(ui,/box\.width<64\|\|box\.height<64/);
});
test('photo save needs consent, visual confirmation and sends only the descriptor',()=>{
 assert.match(photoSave,/const hint=consentHint\(\);/);
 assert.match(photoSave,/if\(!photoUi\.ack\.checked\)/);
 assert.match(photoSave,/window\.confirm\(/);
 assert.match(photoSave,/faceStore\('register',\{student_id:id,embedding:Array\.from\(pending\.descriptor\)/);
 assert.match(photoSave,/recognition_consent_reference:find\('\[data-ref\]'\)\.value\.trim\(\)/);
 assert.doesNotMatch(photoSave,/base64|toDataURL|image_base64/);
 assert.match(photoSave,/registration\.ids\.add\(id\)/);
});
test('a stale photo descriptor never carries over to another pupil',()=>{
 assert.match(ui,/if\(photoPending&&photoPending\.id!==select\.value\)clearPhoto\(\);/);
 assert.match(ui,/pending\.id!==id\)return;/);
 assert.match(ui,/photoPending\?\.descriptor\.fill\(0\);photoPending=null;/);
});
test('consent and photo tools stay available while the camera is closed',()=>{
 assert.match(ui,/cameraBox=camera;camera\.hidden=true;body\.hidden=false;body\.classList\.add\('camera-off'\);/);
 assert.match(ui,/body\.hidden=!registration;/);
 assert.match(css,/\[data-body\]\.camera-off:not\(\[hidden\]\)\{grid-template-columns:minmax\(0,1fr\)\}/);
});

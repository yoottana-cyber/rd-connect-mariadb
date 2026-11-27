'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const Release=require('../src/rd-release-management.cjs');
const Bundle=require('../scripts/rd-release-bundle.cjs');
const Status=require('../src/rd-release-status-live.cjs');
const D=require('../src/database.cjs');
const sha='a'.repeat(40),base='b'.repeat(40);
function workspace(){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'rd-release-check-'));
 const root=path.join(tmp,'app');fs.mkdirSync(root);
 const contents={
  'app.js':'require("./src/server.cjs")',
  'package.json':'{"name":"rd-care"}',
  'src/server.cjs':'module.exports={ok:true}',
  'src/rd-care-later-feature.cjs':'module.exports=true',
  'public/sw.js':'// service worker',
  'legacy-original-web/index.html':'<h1>RD Care</h1>'
 };
 for(const [file,data] of Object.entries(contents)){
  const dest=path.join(root,file);fs.mkdirSync(path.dirname(dest),{recursive:true});
  fs.writeFileSync(dest,data);
 }
 fs.writeFileSync(path.join(root,'.env'),'DATABASE_PASSWORD=secret');
 fs.mkdirSync(path.join(root,'tests'));fs.writeFileSync(path.join(root,'tests/private.txt'),'student information');
 return {tmp,root,cleanup(){fs.rmSync(tmp,{recursive:true,force:true})}};
}
test('release fingerprint covers new runtime modules and excludes .env/tests and its own build metadata',()=>{
 const w=workspace();
 try{
  const files=Release.runtimeFiles(w.root);
  assert.ok(files.includes('src/rd-care-later-feature.cjs'));
  assert.ok(files.includes('legacy-original-web/index.html'));
  assert.ok(!files.some(x=>x.startsWith('tests/')||x.includes('.env')));
  const before=Release.fingerprint(w.root);
  fs.writeFileSync(path.join(w.root,'src/rd-care-later-feature.cjs'),'module.exports=false');
  assert.notEqual(Release.fingerprint(w.root),before);
  const build=Release.build(w.root,{commit:sha});
  assert.equal(build.fingerprint,Release.fingerprint(w.root));
  fs.writeFileSync(path.join(w.root,Release.MANIFEST),JSON.stringify(build));
  assert.equal(Release.fingerprint(w.root),build.fingerprint);
  assert.equal(Release.diagnose(w.root,build.fingerprint).status,'VERIFIED');
 }finally{w.cleanup()}
});
test('a release bundle stages all runtime files and includes commit+file checksums without credentials',()=>{
 const w=workspace();
 try{
  const dest=path.join(w.tmp,'bundle');
  const result=Bundle.make({root:w.root,out:dest,commit:sha,
   now:'2026-11-12T09:00:00.000Z'});
  assert.equal(result.commit,sha);assert.equal(result.base,null);
  const build=JSON.parse(fs.readFileSync(path.join(dest,Release.MANIFEST),'utf8'));
  assert.equal(build.commit,sha);
  assert.equal(build.fingerprint,result.fingerprint);
  assert.equal(build.files.length,result.file_count);
  assert.match(fs.readFileSync(path.join(dest,'DEPLOY_INSTRUCTIONS.txt'),'utf8'),
   /WinSCP Local -> Remote/);
  assert.match(fs.readFileSync(path.join(dest,'CHANGED_RUNTIME_FILES.txt'),'utf8'),
   /Base Commit/);
  assert.ok(!fs.existsSync(path.join(dest,'.env')));
  assert.ok(!fs.existsSync(path.join(dest,'tests/private.txt')));
  assert.ok(!fs.existsSync(path.join(dest,'db')));
  assert.equal(Release.diagnose(dest,result.fingerprint).status,'VERIFIED');
  assert.throws(()=>Bundle.make({root:w.root,out:dest,commit:sha}),/EEXIST/);
  assert.throws(()=>Bundle.make({root:w.root,out:path.join(w.root,'package'),commit:sha}),
   /release_stage_must_be_outside_repository/);
 }finally{w.cleanup()}
});
test('release checker detects edited, missing, extra and not-restarted files, and rejects tampered manifests',()=>{
 const w=workspace();
 try{
  const build=Release.build(w.root,{commit:sha,base});
  fs.writeFileSync(path.join(w.root,Release.MANIFEST),JSON.stringify(build));
  assert.equal(Release.diagnose(w.root,build.fingerprint).status,'VERIFIED');
  fs.writeFileSync(path.join(w.root,'src/server.cjs'),'CHANGED');
  let r=Release.diagnose(w.root,build.fingerprint);
  assert.equal(r.status,'MISMATCH');
  assert.deepEqual(r.changed,['src/server.cjs']);
  assert.equal(r.restart_required,true);
  fs.writeFileSync(path.join(w.root,'src/server.cjs'),'module.exports={ok:true}');
  fs.rmSync(path.join(w.root,'public/sw.js'));
  r=Release.diagnose(w.root,build.fingerprint);
  assert.deepEqual(r.missing,['public/sw.js']);
  fs.writeFileSync(path.join(w.root,'public/sw.js'),'// service worker');
  fs.writeFileSync(path.join(w.root,'src/untracked.cjs'),'local server customization');
  // After a Node restart the fingerprint includes the locally managed file;
  // tracked release files still match, but deployment remains a warning.
  r=Release.diagnose(w.root,Release.fingerprint(w.root));
  assert.ok(r.extra.includes('src/untracked.cjs'));
  assert.equal(r.status,'EXTRA_FILES');
  assert.equal(r.tracked_files_match,true,
   'the committed files match but locally managed server-only modules remain');
  const modified={...build,files:[...build.files]};
  modified.files[0]={...modified.files[0],path:'../.env'};
  fs.writeFileSync(path.join(w.root,Release.MANIFEST),JSON.stringify(modified));
  assert.equal(Release.diagnose(w.root,build.fingerprint).status,'UNVERIFIED');
  assert.match(Release.diagnose(w.root,build.fingerprint).reason,/manifest/);
 }finally{w.cleanup()}
});
test('manifest cannot reference symlinks, duplicate paths, directory traversal or invalid Git refs',()=>{
 const w=workspace();
 try{
  assert.throws(()=>Release.build(w.root,{commit:'HEAD'}),/invalid_release_git_commit/);
  const m=Release.build(w.root,{commit:sha});
  assert.equal(Release.safeManifest(m),true);
  assert.equal(Release.safeManifest({...m,files:[...m.files,m.files[0]]}),false);
  assert.equal(Release.safeManifest({...m,commit:'main'}),false);
  assert.equal(Release.safeManifest({...m,fingerprint:'0'.repeat(20)}),false);
  fs.symlinkSync('server.cjs',path.join(w.root,'src/linked.cjs'));
  assert.throws(()=>Release.runtimeFiles(w.root),/release_symlink_not_allowed/);
 }finally{w.cleanup()}
});
test('admin-only read-only report checks SELECT 1 and never sends student or credential data',async()=>{
 const w=workspace(),original=D.one;
 try{
  const build=Release.build(w.root,{commit:sha});
  fs.writeFileSync(path.join(w.root,Release.MANIFEST),JSON.stringify(build));
  const queried=[];
  D.one=async(db,sql)=>{queried.push(sql);return {ok:1}};
  const result=await Status.scan({}, {id:1,role:'admin'},{root:w.root});
  assert.equal(result.read_only,true);
  assert.equal(result.db_readonly,'PASS');
  assert.equal(result.release.commit,sha);
  assert.equal(queried[0],'SELECT 1 AS ok');
  assert.ok(queried.every(sql=>/^SELECT/.test(sql)));
  const publicText=JSON.stringify(result);
  assert.doesNotMatch(publicText,/DATABASE_PASSWORD|student information|secret/);
  await assert.rejects(()=>Status.scan({}, {id:2,role:'teacher'},{root:w.root}),
   {status:403});
  assert.equal(queried.length,1);
 }finally{D.one=original;w.cleanup()}
});
test('existing public app-version remains 20-digit fingerprint without a deploy-confirmation endpoint',()=>{
 const code=fs.readFileSync(path.join(__dirname,'../src/server.cjs'),'utf8');
 const web=require('../src/web-release.cjs');
 assert.match(web.version,/^[0-9a-f]{20}$/);
 assert.match(code,/if\(uri.pathname==='\/api\/app-version'&&req.method==='GET'\)return \{version:WebRelease.version\}/);
 assert.doesNotMatch(code,/rd-release-status-live\.cjs/);
 assert.doesNotMatch(code,/uri\.pathname==='\/api\/admin\/rd-care\/release-status'/);
});
test('LIVE retains a diagnostic release fingerprint without a visible caption or modifying LAB',()=>{
 const preview=fs.readFileSync(path.join(__dirname,'../src/legacy-preview.cjs'),'utf8');
 const ui=fs.readFileSync(path.join(__dirname,'../src/rd-care-readiness-ui.cjs'),'utf8');
 const Legacy=require('../src/legacy-preview.cjs');
 // Check served HTML rather than the retired caption injector's source text.
 function page(mode){
  const out={status:null,html:''};
  const res={writeHead(code){out.status=code},end(body){out.html=String(body||'')}};
  const url='/web/rd-care/original-ui/index.html?login=staff';
  const cfg={mount:'/web/rd-care',env:{
   RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:mode
  }};
  assert.equal(Legacy.preview({method:'GET',url},res,
   {pathname:'/original-ui/index.html'},cfg,
   ()=>({'Content-Security-Policy':"default-src 'self'; script-src 'self'; img-src 'self' data:"}),
   (_,code,data)=>{out.status=code;out.html=JSON.stringify(data);return true}),true);
  assert.equal(out.status,200);
  return out.html;
 }
 const live=page('live'),lab=page('lab');
 assert.match(live,/<meta name="rd-connect-release" content="[a-f0-9]{20}">/);
 assert.match(live,/id="rdLaunchScreen"/);
 assert.doesNotMatch(live,/rd-care-version-label|aria-label="เวอร์ชัน RD Care"/);
 assert.doesNotMatch(preview,/rd-care-version-label/);
 assert.doesNotMatch(lab,/name="rd-connect-release"|rdLaunchScreen/);
 assert.match(lab,/type="module" src="\.\/app\.js"/);
 assert.doesNotMatch(ui,/rdCareReleaseCheck/);
 assert.doesNotMatch(ui,/rdCareReleaseResult/);
 assert.doesNotMatch(ui,/api\/admin\/rd-care\/release-status/);
 assert.doesNotMatch(preview,/ยังไม่ยืนยันชุด Deploy/);
 const workflow=fs.readFileSync(path.join(__dirname,'../.github/workflows/check.yml'),'utf8');
 assert.match(workflow,/needs: test/);
 assert.match(workflow,/actions\/upload-artifact@v4/);
 assert.match(workflow,/zip -q -r/);
 assert.doesNotMatch(workflow,/rsync.*--delete|scp.*school/i);
});

test('operator postcheck uses only anonymous HTTPS GET and fails when version differs',async()=>{
 const Post=require('../scripts/rd-release-postcheck.cjs');
 assert.equal(Post.baseUrl('https://school.example/rd-care/'),'https://school.example/rd-care');
 for(const wrong of ['http://school.example/app','https://admin:secret@school.example/app',
  'https://school.example/app?secret=x']){
  assert.throws(()=>Post.baseUrl(wrong));
 }
 const expected='a'.repeat(20),calls=[];
 const fetcher=async(url,options)=>{
  calls.push({url,options});
  const route=new URL(url).pathname;
  if(route.endsWith('/api/app-version'))return {
   status:200,async json(){return {version:expected}}
  };
  if(route.endsWith('/api/health'))return {
   status:200,async json(){return {ok:true,production_ready:false}}
  };
  if(route.endsWith('/original-ui/'))return {
   status:200,async text(){return '<meta name="rd-connect-release" content="'+expected+'">'}
  };
  throw Error('unexpected GET '+url);
 };
 const report=await Post.run({url:'https://school.example/app/',expected,fetcher});
 assert.equal(report.status,'PASS');
 assert.equal(report.passed,3);
 assert.ok(calls.every(x=>x.options.method==='GET'&&
  x.options.credentials==='omit'&&x.options.redirect==='manual'));
 const wrong=await Post.run({url:'https://school.example/app/',expected:'b'.repeat(20),fetcher});
 assert.equal(wrong.status,'NOT_VERIFIED');
 assert.equal(wrong.failed,2,'version and matching HTML release meta must both fail');
 assert.throws(()=>Post.options(['--url','http://school.example']));
});

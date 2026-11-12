'use strict';
// Optional operator-side post-deploy check. GET only, anonymous, no cookies,
// no student details, no SQL writes. Never run automatically against a school.
const fs=require('node:fs');
const SHA20=/^[a-f0-9]{20}$/;
function baseUrl(value){
 const url=new URL(String(value||''));
 if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||
    url.pathname.includes('..')||url.pathname.includes('//'))
  throw Error('postcheck_requires_explicit_https_url');
 return url.origin+url.pathname.replace(/\/+$/,'');
}
function check(name,ok){return {name,result:ok?'PASS':'FAIL'}}
async function run({url,expected,fetcher=fetch}={}){
 if(!SHA20.test(String(expected||'')))throw Error('postcheck_expected_fingerprint_required');
 const base=baseUrl(url);
 const results=[];
 const request=async(rel,accept='application/json')=>{
  const response=await fetcher(base+rel,{method:'GET',redirect:'manual',cache:'no-store',
   credentials:'omit',headers:{Accept:accept},signal:AbortSignal.timeout(8000)});
  return response;
 };
 let actualVersion=null;
 try{
  const r=await request('/api/app-version');
  const body=r.status===200?await r.json():{};
  actualVersion=String(body.version||'');
  results.push(check('RELEASE_FINGERPRINT',r.status===200&&actualVersion===expected));
 }catch{results.push(check('RELEASE_FINGERPRINT',false))}
 try{
  const r=await request('/api/health');
  const body=r.status===200?await r.json():{};
  results.push(check('HEALTH_READ_ONLY',r.status===200&&body.ok===true));
 }catch{results.push(check('HEALTH_READ_ONLY',false))}
 try{
  const r=await request('/original-ui/','text/html');
  const body=r.status===200?await r.text():'';
  results.push(check('LIVE_HTML_RELEASE_META',r.status===200&&
   body.includes('<meta name="rd-connect-release" content="'+expected+'">')));
 }catch{results.push(check('LIVE_HTML_RELEASE_META',false))}
 try{
  const r=await request('/api/admin/rd-care/release-status');
  results.push(check('ANONYMOUS_ADMIN_DENIED',r.status===401));
 }catch{results.push(check('ANONYMOUS_ADMIN_DENIED',false))}
 const failed=results.filter(x=>x.result==='FAIL').length;
 return {read_only:true,target:base,expected,actualVersion,
  checks:results,passed:results.length-failed,failed,
  status:failed?'NOT_VERIFIED':'PASS',
  message:'PASS confirms only public GETs. Admin dashboard must still verify local files and read-only DB.'};
}
function options(argv=process.argv.slice(2)){
 const o={};for(let i=0;i<argv.length;i+=2){
  if(!['--url','--expected'].includes(argv[i])||!argv[i+1])
   throw Error('usage: --url https://domain/mount --expected 20_HEX_DIGITS');
  o[argv[i]]=argv[i+1];
 }
 if(!o['--url']||!o['--expected'])
  throw Error('postcheck_url_and_expected_required');
 baseUrl(o['--url']);
 if(!SHA20.test(o['--expected']))throw Error('postcheck_expected_fingerprint_required');
 return {url:o['--url'],expected:o['--expected']};
}
if(require.main===module)run(options()).then(result=>{
 console.log('RD_RELEASE_POSTCHECK='+JSON.stringify(result));
 if(result.failed)process.exitCode=2;
}).catch(()=>{
 console.error('RD_RELEASE_POSTCHECK='+JSON.stringify({status:'NOT_VERIFIED',reason:'invalid_target_or_network'}));
 process.exitCode=2;
});
module.exports={baseUrl,check,run,options};

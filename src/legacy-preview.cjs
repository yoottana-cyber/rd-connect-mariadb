'use strict';
// Optional LAB-only static reference viewer for the exact UI from rd-care.rar.
// This does NOT make the old Worker/SQLite API compatible with MariaDB.
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../legacy-original-web');
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.webmanifest':'application/manifest+json','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.csv':'text/csv; charset=utf-8','.txt':'text/plain; charset=utf-8','.ico':'image/x-icon','.woff2':'font/woff2','.woff':'font/woff'};
function preview(req,res,uri,cfg,baseHeaders,answer){
 if(cfg.env.RD_LEGACY_UI_PREVIEW!=='1')return answer(res,404,{ok:false,error:'not_found'});
 if(req.method!=='GET'&&req.method!=='HEAD')return answer(res,405,{ok:false,error:'method_not_allowed'});
 const pathname=uri.pathname;
 // A trailing slash is needed so original relative CSS and ES module URLs stay under the preview route.
 if(pathname==='/original-ui'){res.writeHead(308,{...baseHeaders(),Location:(cfg.mount==='/'?'':cfg.mount)+'/original-ui/','Cache-Control':'no-store'});res.end();return true}
 if(pathname!=='/original-ui'&&pathname!=='/original-ui/'&&!pathname.startsWith('/original-ui/'))return false;
 let name=pathname.slice('/original-ui/'.length);
 if(pathname==='/original-ui'||pathname==='/original-ui/'||name==='')name='index.html';
 if(!/^[a-zA-Z0-9_./-]+$/.test(name)||name.split('/').some(s=>s===''||s==='.'||s==='..'||s.startsWith('.')))return answer(res,404,{ok:false,error:'not_found'});
 const file=path.resolve(root,name);
 if(!file.startsWith(root+path.sep)||!Object.hasOwn(types,path.extname(file).toLowerCase()))return answer(res,404,{ok:false,error:'not_found'});
 let st,real;try{st=fs.statSync(file);real=fs.realpathSync(file)}catch{return answer(res,404,{ok:false,error:'legacy_source_not_imported'})}
 if(!st.isFile()||(!real.startsWith(root+path.sep)))return answer(res,404,{ok:false,error:'not_found'});
 const data=fs.readFileSync(real);
 const headers=baseHeaders();
 // The exact old login points to the school crest on the school's separate WWW host.
 // Restrict the exception to this read-only LAB preview; do not loosen the main app CSP.
 headers['Content-Security-Policy']=headers['Content-Security-Policy'].replace("img-src 'self' data:","img-src 'self' data: https://www.ratsada.ac.th");
 res.writeHead(200,{...headers,'Content-Type':types[path.extname(file).toLowerCase()],'Cache-Control':'no-store','Content-Length':data.length});
 res.end(req.method==='HEAD'?undefined:data);
 return true;
}
module.exports={preview};

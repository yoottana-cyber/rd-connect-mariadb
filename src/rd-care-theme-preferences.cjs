'use strict';
// RD Care visual theme choice. Stored in the existing app_settings table.
// Public read contains only one enum, never usernames, tokens or credentials.
const C=require('./core.cjs');
const D=require('./database.cjs');
const S=require('./service.cjs');
const THEMES=Object.freeze(['green','burgundy','ocean','white']);
const KEY='school_ui_theme';
const normalize=v=>THEMES.includes(v)?v:'green';
async function read(db){
 const r=await D.one(db,'SELECT setting_value FROM app_settings WHERE setting_key=?',[KEY]);
 return {ok:true,theme:normalize(r?.setting_value)};
}
function validate(payload){
 if(!payload||Array.isArray(payload)||typeof payload!=='object'||
    Object.keys(payload).length!==1||!THEMES.includes(payload.theme))
  throw C.err(400,'invalid_ui_theme');
 return payload.theme;
}
async function save(pool,u,payload){
 S.admin(u);
 const selected=validate(payload);
 return D.tx(pool,async db=>{
  const previous=await read(db);
  if(previous.theme!==selected){
   await db.execute('INSERT INTO app_settings(setting_key,setting_value) VALUES(?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)',
    [KEY,selected]);
   await D.log(db,u.id,'school_ui_theme_changed','app_settings',KEY);
  }
  return {ok:true,theme:selected,unchanged:previous.theme===selected};
 });
}

module.exports={KEY,THEMES,normalize,validate,read,save};

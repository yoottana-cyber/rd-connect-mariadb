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

/* Independent school-wide category colors. The existing theme endpoint and
 * its exact one-field payload remain backward-compatible. */
const MENU_KEY='school_ui_menu_colors';
const MENU_DEFAULTS=Object.freeze({
 overview:'#175cd3',attendance:'#047857',lateness:'#9a3412',
 care:'#7e22ce',roster:'#0f766e',report:'#334bbd',
 follow:'#be123c',management:'#475569'
});
const COLOR=/^#[0-9a-f]{6}$/i;
function normalizeMenuColors(value){
 let parsed=value;
 if(typeof value==='string'){
  try{parsed=JSON.parse(value)}catch{parsed=null}
 }
 if(!parsed||Array.isArray(parsed)||typeof parsed!=='object')return {...MENU_DEFAULTS};
 const colors={};
 for(const [key,fallback] of Object.entries(MENU_DEFAULTS)){
  const v=parsed[key];
  colors[key]=typeof v==='string'&&COLOR.test(v)?v.toLowerCase():fallback;
 }
 return colors;
}
function validateMenuColors(payload){
 if(!payload||Array.isArray(payload)||typeof payload!=='object'||
   Object.keys(payload).length!==1||!payload.menu_colors||
   typeof payload.menu_colors!=='object'||Array.isArray(payload.menu_colors))
  throw C.err(400,'invalid_ui_menu_colors');
 const input=payload.menu_colors,keys=Object.keys(MENU_DEFAULTS);
 if(Object.keys(input).length!==keys.length||
  Object.keys(input).some(key=>!Object.hasOwn(MENU_DEFAULTS,key))||
  keys.some(key=>typeof input[key]!=='string'||!COLOR.test(input[key])))
  throw C.err(400,'invalid_ui_menu_colors');
 return normalizeMenuColors(input);
}
async function readMenuColors(db){
 const r=await D.one(db,'SELECT setting_value FROM app_settings WHERE setting_key=?',[MENU_KEY]);
 return {ok:true,menu_colors:normalizeMenuColors(r?.setting_value)};
}
async function saveMenuColors(pool,u,payload){
 S.admin(u);
 const colors=validateMenuColors(payload);
 return D.tx(pool,async db=>{
  const previous=(await readMenuColors(db)).menu_colors;
  const unchanged=Object.keys(colors).every(k=>colors[k]===previous[k]);
  if(!unchanged){
   await db.execute('INSERT INTO app_settings(setting_key,setting_value) VALUES(?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)',
    [MENU_KEY,JSON.stringify(colors)]);
   await D.log(db,u.id,'school_ui_menu_colors_changed','app_settings',MENU_KEY);
  }
  return {ok:true,menu_colors:colors,unchanged};
 });
}

module.exports={KEY,THEMES,normalize,validate,read,save,MENU_KEY,MENU_DEFAULTS,
 normalizeMenuColors,validateMenuColors,readMenuColors,saveMenuColors};

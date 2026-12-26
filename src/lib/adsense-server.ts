import type Database from 'better-sqlite3';
import getDb from './db';
import {AD_SETTING_KEYS,adPolicyUpdated,resolveAdSettings} from './adsense';

export function readAdSettingValues(db:Database.Database):Record<string,string>{
  const rows=db.prepare(`SELECT key,value FROM site_settings WHERE key IN (${AD_SETTING_KEYS.map(()=>'?').join(',')})`).all(...AD_SETTING_KEYS) as Array<{key:string;value:string}>;
  return Object.fromEntries(rows.map(row=>[row.key,row.value]));
}
export function readAdPolicyUpdated(db:Database.Database):boolean{
  const rows=db.prepare("SELECT slug,content FROM pages WHERE slug IN ('privacy-policy','cookie-policy')").all() as Array<{slug:string;content:string}>;
  return adPolicyUpdated(rows);
}
export function getAdConfiguration(db?:Database.Database){
  try{
    const database=db??getDb();
    const settings=readAdSettingValues(database);
    return resolveAdSettings(settings,readAdPolicyUpdated(database));
  }catch{
    // Missing database/settings can never activate external advertising.
    return resolveAdSettings({},false);
  }
}

/** AdSense inventory stays in the two desktop gutters, never in merchandise. */
export const DEFAULT_ADSENSE_CLIENT = 'ca-pub-7090503841398350';
export const publisherId = (value:unknown):string => {
  const id=String(value??'').trim();
  return /^ca-pub-\d{16}$/.test(id)?id:'';
};
export const ADSENSE_CLIENT=publisherId(process.env.NEXT_PUBLIC_ADSENSE_CLIENT??DEFAULT_ADSENSE_CLIENT);
export const RAIL_PREVIEW=process.env.NEXT_PUBLIC_ADS_RAIL_PREVIEW==='1';
export const AD_RAIL_MEDIA='(min-width: 1440px) and (min-height: 760px)';
export const AD_SETTING_KEYS=['adsense_mode','adsense_left_slot','adsense_right_slot','adsense_policy_ready'] as const;
export type AdMode='verification'|'manual_rails';
export type AdSettings={client:string;mode:AdMode;left:string;right:string;policyUpdated:boolean;confirmed:boolean;active:boolean;preview:boolean};

export const slotId=(value:unknown):string=>{
  const raw=String(value??'').trim();
  return /^\d{5,20}$/.test(raw)?raw:'';
};

// No ads on search/no-result pages, high-intent product and comparison pages,
// saved lists, interactive 3D tools, legal pages, or admin surfaces.
export function eligibleAdPage(path:unknown,query=''):boolean{
  if(typeof path!=='string')return false;
  // Filtered shopping intent (including empty result sets) is never ad inventory.
  if([...new URLSearchParams(query).keys()].some(key=>key!=='page'))return false;
  const p=path.replace(/\/+$/,'')||'/';
  return p==='/' || p==='/products' || p==='/categories' ||
    /^\/category\/[a-z0-9/-]+$/i.test(p) || p==='/brands' ||
    /^\/brand\/[a-z0-9-]+$/i.test(p) || p==='/journal' ||
    /^\/journal\/[a-z0-9-]+$/i.test(p) || p==='/collections' ||
    /^\/collections\/[a-z0-9-]+$/i.test(p);
}

/** This check only detects missing/contradictory policy copy. It does not
 * certify legal compliance or certify a consent management platform. */
export function adPolicyUpdated(pages:ReadonlyArray<{slug:string;content:string}>):boolean{
  return ['privacy-policy','cookie-policy'].every(slug=>{
    const text=String(pages.find(p=>p.slug===slug)?.content??'').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').toLowerCase();
    return text.includes('advertis') && text.includes('consent') &&
      !/no advertising or cross-site tracking cookies|no cookies for visitors who are not signed in/.test(text);
  });
}

export function resolveAdSettings(settings:Record<string,unknown>,policyUpdated:boolean,preview=RAIL_PREVIEW):AdSettings{
  const mode:AdMode=settings.adsense_mode==='manual_rails'?'manual_rails':'verification';
  const left=slotId(settings.adsense_left_slot??process.env.NEXT_PUBLIC_ADSENSE_SLOT_LEFT);
  const right=slotId(settings.adsense_right_slot??process.env.NEXT_PUBLIC_ADSENSE_SLOT_RIGHT);
  const confirmed=settings.adsense_policy_ready==='1';
  const active=Boolean(mode==='manual_rails'&&ADSENSE_CLIENT&&left&&right&&left!==right&&confirmed&&policyUpdated&&!preview);
  return {client:ADSENSE_CLIENT,mode,left,right,confirmed,active,policyUpdated,preview};
}

export function validateAdSettings(settings:Record<string,unknown>,policyUpdated:boolean):string|null{
  if(settings.adsense_mode!==undefined&&!['verification','manual_rails'].includes(String(settings.adsense_mode)))return 'Choose verification only or manual desktop rails.';
  for(const key of ['adsense_left_slot','adsense_right_slot']){
    const value=settings[key];
    if(value!==undefined&&(typeof value!=='string'||(value.trim()&&!slotId(value))))return 'Ad slot IDs must be numeric.';
  }
  if(settings.adsense_policy_ready!==undefined&&!['0','1'].includes(String(settings.adsense_policy_ready)))return 'Advertising readiness must be confirmed explicitly.';
  if(settings.adsense_mode==='manual_rails'){
    const x=resolveAdSettings(settings,policyUpdated,false);
    if(!x.client||!x.left||!x.right||x.left===x.right)return 'Enter two different AdSense display-unit slot IDs.';
    if(!x.policyUpdated)return 'Update the published privacy and cookie policies to accurately disclose advertising and consent before enabling ads.';
    if(!x.confirmed)return 'Confirm certified consent management, policy approval, and that Auto ads are disabled before enabling desktop rails.';
  }
  return null;
}

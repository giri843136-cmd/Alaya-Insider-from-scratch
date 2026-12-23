export const options = {
  audience: ['Women','Men','Kids','Unisex'],
  colour: ['Black','White','Ivory','Cream','Beige','Brown','Tan','Gold','Silver','Grey','Blue','Navy','Green','Teal','Red','Pink','Purple','Yellow','Orange'],
  material: ['Cotton','Linen','Silk','Chiffon','Viscose','Leather','Denim','Satin','Wool','Polyester','Stainless steel','Wood','Ceramic'],
  occasion: ['Casual','Formal','Party','Festive','Wedding','Sports','Travel'],
  size: ['XS','S','M','L','XL','XXL','3XL','4XL','5XL'],
  retailer: ['Amazon India','Amazon US','Tata CLiQ','AJIO','ChicMe'],
};
export type FilterKey = keyof typeof options;
export type Refinements = Partial<Record<FilterKey,string>>;
export const keys = Object.keys(options) as FilterKey[];
export const labels: Record<FilterKey,string> = {
  audience:'Shop for', colour:'Colour', material:'Material', occasion:'Occasion', size:'Listed size', retailer:'Retailer',
};
export function parseRefinements(get: (name:string)=>string|null) {
  const result:Refinements={};
  for(const key of keys){
    const input=get(key)?.trim().toLowerCase();
    const valid=options[key].find(x=>x.toLowerCase()===input);
    if(valid) result[key]=valid;
  }
  return result;
}

const alternatives: Record<string,string[]> = {
  Women:['women','womens','ladies','woman'], Men:['men','mens','man'],
  Kids:['kid','kids','junior','baby','boys','girls','boy','girl','children'],
  Grey:['grey','gray'], XXL:['xxl','2xl'], Wood:['wood','wooden'],
};
export function refine(filters:Refinements = {}) {
  const sql:string[]=[], params:string[]=[];
  const shortlist:string[]=[], shortlistParams:string[]=[];
  const title="(' ' || LOWER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(p.name,'-',' '),',',' '),'/',' '),'''',' '),'’',' '),'(',' '),')',' ')) || ' ')";
  for(const k of keys) {
    const value=filters[k];
    if(!value||!options[k].includes(value))continue;
    if(k==='retailer'){
      const markets=['india','global'].map(slot=>{
        const url=slot==='india'?"COALESCE(p.india_affiliate_url,'')":"COALESCE(NULLIF(p.us_affiliate_url,''),p.global_affiliate_url,'')";
        const label="LOWER(REPLACE(COALESCE(p."+slot+"_store_label,''),' ',''))";
        const name=value.toLowerCase().replaceAll(' ','');
        const amazon=value.startsWith('Amazon');
        const host=amazon?(value==='Amazon US'?'amazon.com':'amazon.in'):name;
        params.push(name,host,'%://%'+host+'%');
        return '('+slot+'_active=1 AND '+url+"<>'' AND ("+label+' IN (?,?) OR LOWER('+url+') LIKE ?))';
      });
      sql.push('('+markets.join(' OR ')+')');
      continue;
    }
    if(k==='size'){
      sql.push("("+title+" LIKE ? OR LOWER(COALESCE(p.short_description,'')) LIKE ? OR LOWER(COALESCE(p.specifications,'')) LIKE ?)");
      params.push('% size '+value.toLowerCase()+' %','%size '+value.toLowerCase()+' %','%"size":"'+value.toLowerCase()+'"%');
      continue;
    }
    const terms=alternatives[value]??[value.toLowerCase()];
    // Reject irrelevant titles before doing repeated punctuation normalisation.
    // A first word also permits multi-word values like stainless-steel.
    shortlist.push('('+terms.map(()=> 'p.name LIKE ?').join(' OR ')+')');
    shortlistParams.push(...terms.map(t=>'%'+t.split(' ')[0]+'%'));
    sql.push('('+terms.map(()=>title+' LIKE ?').join(' OR ')+')');
    params.push(...terms.map(t=>'% '+t+' %'));
    if(k==='audience' && value!=='Kids'){
      sql.push('NOT ('+alternatives.Kids.map(()=>title+' LIKE ?').join(' OR ')+')');
      params.push(...alternatives.Kids.map(t=>'% '+t+' %'));
    }
  }
  return {sql:[...shortlist,...sql],params:[...shortlistParams,...params]};
}

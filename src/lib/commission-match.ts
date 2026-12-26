// A statement is a snapshot, never an accumulating import. Do not guess at
// truncated network subids, exchange rates or pending orders.
export function reconcile(records:Record<string,string>[],slugs:string[]){
  if(!records.length||!['network','transaction_id','status','commission','currency','product_slug'].every(k=>Object.hasOwn(records[0],k)))
    throw Error('Use the six columns in the template.');
  const known=new Set(slugs);
  const ids=new Set<string>();
  const totals=new Map<string,number>();
  const byProduct=new Map<string,string[]>();
  let excluded=0,unmatched=0,confirmed=0;
  for(const r of records){
    const id=JSON.stringify([r.network.toLowerCase(),r.transaction_id]);
    if(!r.transaction_id||!r.network||ids.has(id))throw Error('Missing or duplicate network transaction ID. Supply one final row per transaction.');
    ids.add(id);
    if(!['approved','paid','confirmed'].includes(r.status.toLowerCase())){excluded++;continue;}
    const unit=r.currency.toUpperCase();
    if(!['INR','USD'].includes(unit)||!/^\d{1,10}(\.\d{1,2})?$/.test(r.commission))throw Error('Use positive or zero INR or USD amounts with up to two decimal places.');
    const cents=Math.round(Number(r.commission)*100);
    const amount=(totals.get(unit)||0)+cents;
    if(!Number.isSafeInteger(amount))throw Error('Statement total exceeds the supported range.');
    totals.set(unit,amount);confirmed++;
    if(!known.has(r.product_slug)){unmatched++;continue;}
    const entries=byProduct.get(r.product_slug)||[];
    entries.push(unit+' '+(cents/100).toFixed(2));
    byProduct.set(r.product_slug,entries);
  }
  return {confirmed,excluded,unmatched,byProduct,amounts:[...totals].map(([unit,n])=>unit+' '+(n/100).toFixed(2))};
}

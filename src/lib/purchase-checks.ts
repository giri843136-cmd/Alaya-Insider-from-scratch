// Questions for shoppers, never assertions about specifications or verified fit.
const profiles: [RegExp, string, string[]][] = [
  [/\b(?:mobile phone|smartphone|iphone|galaxy [asz]\d+)\b/i,'Phone accessories',[
    'Match the exact model and generation to the case, camera opening and screen protector.',
    'Check both cable ends and the phone’s supported charging protocol. Match the adapter’s output profiles and the cable’s current rating.',
    'For a power bank, check output per port. For earbuds, check pairing and app support.'
  ]],
  [/\b(?:washing machine|washer dryer|front load washer|top load washer)\b/i,'Laundry setup',[
    'Measure the machine, door swing and hose clearances before choosing a location.',
    'Check the manual before buying a stand or vibration pads. Confirm the approved footprint and loaded weight.',
    'Match the detergent to the machine type and follow the dosing instructions. Check inlet fittings and drain height.'
  ]],
  [/\b(?:bluetooth|wireless|portable)\b.*\bspeakers?\b|\bspeakers?\b.*\b(?:bluetooth|wireless|portable)\b/i,'Portable audio',[
    'Check the charging input and whether a cable and adapter are included.',
    'For outdoor use, check the exact water and dust rating and the conditions used to measure battery life.',
    'For stereo pairing, check which other models the manufacturer supports.'
  ]],
  [/\b(?:earbuds?|headphones?|earphones?|in[- ]ear buds)\b/i,'Listening setup',[
    'Match the connector or Bluetooth support to the device you use most.',
    'Check whether the microphone works for calls on that device and whether opened earphones can be returned.'
  ]],
  [/\bair fryer\b/i,'Kitchen fit',[
    'Compare usable basket dimensions with your usual portions. A dual-basket total can be split across two smaller drawers.',
    'Allow space for the open drawer and the ventilation clearance in the manual.',
    'Check the voltage, plug and outlet rating. Confirm which parts can go in the dishwasher.'
  ]],
  [/\b(?:laptop|notebook computer)\b/i,'Laptop setup',[
    'Check the ports before choosing a hub. A USB-C socket alone does not guarantee video output or charging.',
    'Compare the laptop’s width, depth and weight with the stand or sleeve limits.'
  ]],
  [/\b(?:eyeliner|mascara|lipstick|foundation|concealer)\b/i,'Shade and finish',[
    'Match the shade name and number to the selected variant. Compare a daylight swatch if available.',
    'Check the ingredients, pack size and return conditions for opened cosmetics.'
  ]],
  [/\b(?:wall painting|wall art|framed print)\b/i,'Wall space',[
    'Mark the outside frame dimensions on the wall before choosing a size.',
    'Check the hanging weight, wall type and whether mounting hardware is included.'
  ]],
];
export function purchaseChecks(name:string){
  if(/\b(?:case|cover|stand|protector|charger|cable|bag|backpack|sleeve|replacement|holder|cleaner|liner|liners|detergent|organizer|remover|pouch|adapter|screen guard|compatible with)\b/i.test(name))return null;
  const match=profiles.find(([pattern])=>pattern.test(name));
  return match?{topic:match[1],items:match[2]}:null;
}

type Check = {last_result:string;last_availability:string;checked_at:string;changed_at:string;last_price:number;previous_price:number;currency:string};
export function retailerEvidence(record:Check|undefined, product:{currency?:string;current_price?:number;previous_price?:number}, now=Date.now()){
  if(!record || record.last_result!=='ok'||record.last_availability!=='in_stock')return null;
  const checked=Date.parse(record.checked_at), changed=Date.parse(record.changed_at);
  if(!Number.isFinite(checked)||checked>now||now-checked>86400000)return null;
  const reduced=Boolean(product.currency && record.currency===product.currency &&
    record.last_price>0 && record.previous_price>record.last_price &&
    record.last_price===product.current_price && record.previous_price===product.previous_price &&
    changed<=checked && now-changed<=14*86400000);
  return {reduced,date:new Date(checked).toISOString().slice(0,10)};
}

// A colour family and silhouette can seed a styling session. They cannot
// establish the actual measurements, print or construction of a garment.
export function fitting(name: string) {
  if (/\b(kids?|baby|boys?|girls?|junior|infant|teen|doll|costume|maternity|mini|unstitched|material|shoes?|socks?|t[- ]?shirts?|nightdress|shirt dress set)\b/i.test(name)) return null;
  const male = /\b(men|mens|man)\b/i.test(name) && /\bshirt\b/i.test(name) && !/\bdress\b/i.test(name);
  if (!male && (!/\b(dress|gown)\b/i.test(name) || /\b(men|mens|shirt collar set|trousers|pants|dress shirt|dressing)\b/i.test(name))) return null;
  const families = [/\b(teal|turquoise|green)\b/i,/\b(red|burgundy|wine|maroon|merlot)\b/i,/\b(white|cream|ivory|beige|ecru)\b/i,/\b(navy|blue|black|midnight)\b/i,/\b(purple|lilac|orchid|lavender|mauve)\b/i];
  const colour = families.findIndex(pattern => pattern.test(name));
  return {male, fabric:colour < 0 ? 2 : colour, midi:!male && /\b(midi|knee length)\b/i.test(name)};
}
export type Reference = {slug:string;name:string;image:string;male:boolean;fabric:number;midi:boolean};

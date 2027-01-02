export const buyingNotes=[
  {
    slug:'laptop-backpack-fit',seoTitle:'Laptop Backpack Size & Fit Calculator | Alaya Insider',term:'backpack',label:'Travel',title:'Will your laptop fit in that backpack?',
    intro:'A screen diagonal tells you very little about the size of a closed computer. Compare the body of your laptop with the inside of the sleeve before you order.',
    method:'Measure the laptop closed, including any hard case you keep on it. Put the long edge along the long side of the sleeve. Compare the narrowest usable part of the opening too. Exterior bag measurements include padding and seams.',
    example:'Imagine a 32 cm laptop and a 33 cm sleeve. That leaves 1 cm across the whole width, or just 5 mm on each side if centred. A zip that stops short could still block the corners. Ask for the opening measurement before you rely on that margin.',
    dimensions:['Laptop width','Usable sleeve width'],unit:'cm',result:'Total width clearance',
    caution:'Check thickness, depth and zip clearance separately. A positive width difference alone cannot guarantee fit.',
    choices:[
      ['Train commute','A separate side zip','Check whether you can open it with a bottle in the adjacent pocket.'],
      ['Work and gym','A divided main compartment','Pack shoes first. A bulging divider can push against the laptop.'],
      ['Frequent flights','A sleeve accessible from the top','Compare the fully packed dimensions with your airline’s current limits.']
    ],
    closing:'Cut a cardboard rectangle to the laptop footprint. If you can try the bag, slide the template into the loaded sleeve without bending it and close the zip. Check for padding beneath both bottom corners.'
  },
  {
    slug:'travel-organiser-fit',seoTitle:'Travel Organiser Fit Guide & Calculator | Alaya Insider',term:'toiletry bag',label:'Travel',title:'Will a travel organiser or toiletry bag fit your bag?',
    intro:'If the only loose things in your day bag are a cable and your keys, try a zipped pouch you already own. A set is worth comparing when you keep unpacking clothes to reach something small.',
    method:'Empty the bag and zip it half closed, the way you really use it. Measure the inside from wall to wall at the narrowest point, not the outside size on the label. Then measure the zip opening and the usable height, stopping where the zip starts to curve. For a toiletry bag, stand your tallest bottle upright and measure it with the cap on.',
    example:'Say a duffle is 42 cm wide inside and a packing cube is listed at 35 cm. That leaves 7 cm, which is enough for a slim bottle but not for a second cube beside it. A full cube also bulges, so its real width is more than the listed one.',
    dimensions:['Inside width of your bag','Listed width of the organiser'],unit:'cm',result:'Width left in the bag',difference:'first-minus-second',
    caution:'A negative result means the organiser is wider than the bag. Check length, depth and the zip opening separately. Airline size and liquid rules are set by each airline, so check those too.',
    choices:[
      ['One-day trip','One small zipped pouch','Keep keys, wallet and ticket in the outside pocket. Use the pouch for cables only.'],
      ['Two or three nights','One clothes cube and a toiletry bag','Pack both full, then check that the bag still closes without force.'],
      ['Shared suitcase','A colour or a cube for each person','Count the pieces in the listing. A set may include a toiletry bag or a shoe bag as well as cubes.']
    ],
    closing:'Look for the size of every piece in the set, not only the largest one. If the listing gives no sizes, ask the seller before you order. Do not assume compression, waterproofing or leak protection unless the listing states it for that exact product.'
  },
  {
    slug:'linen-shirt-size',seoTitle:'Linen Shirt Size Guide & Fit Calculator | Alaya Insider',term:'linen',label:'Fashion',title:'How to compare linen shirt sizes online',
    intro:'Use a shirt you enjoy wearing as the reference. Two shirts labelled medium can sit very differently across your shoulders, especially when one is cut for layering.',
    method:'Button the shirt and smooth it flat without stretching it. Measure straight across just below the armholes. Look for the finished garment width on the listing. If it gives a full garment circumference, divide by two. A body measurement chart is a different reference.',
    example:'A favourite shirt measuring 52 cm across and a listing measuring 55 cm across differ by 3 cm flat. That is about 6 cm more around the chest on a simple straight cut. Pleats, darts and stretch change how that extra fabric sits.',
    dimensions:['Favourite shirt laid flat','Listed shirt laid flat'],unit:'cm',result:'Difference in flat chest width',
    caution:'Positive means wider. A narrower shirt may still work, depending on the room in your reference shirt. Compare shoulder seams and sleeve openings too.',
    choices:[
      ['Tucked into trousers','A longer curved hem','Sit down and check how much fabric stays below your waistband.'],
      ['Worn over a tank','A relaxed straight cut','Measure the reference shirt over the layer you plan to wear.'],
      ['Light colours','A closer weave or a lined front','Look for daylight photos showing the fabric against a contrasting layer.']
    ],
    closing:'Read the actual fibre percentages and care label. Ask whether the chart describes measurements before or after washing. Avoid adding a guessed shrinkage allowance. Check the return window for the exact colour and size.'
  },
  {
    slug:'reading-lamp-placement',seoTitle:'Reading Lamp Size & Table Fit Guide | Alaya Insider',term:'lamp',label:'Home',title:'Choose a reading lamp that fits your table',
    intro:'Start with your chair, a book and a paper template. A lamp can fit neatly on a table and still put the bulb directly in your line of sight.',
    method:'Place the book and anything else you keep within reach on the table. Measure the remaining clear width and depth. Mark the base outline on paper, including any protruding switch. Rotate the outline until your hand can reach the switch without passing over a drink.',
    example:'On a 40 cm wide table with 18 cm reserved for a book, 22 cm remain. A 16 cm base leaves 6 cm to divide between the edge and the book. A shade wider than the base may still overlap your shoulder.',
    dimensions:['Clear space after the book','Width of lamp base'],unit:'cm',result:'Width left beside the base',difference:'first-minus-second',
    caution:'A negative result means the base exceeds the clear width. Check the other direction and the widest point of the shade before deciding.',
    choices:[
      ['Reading in an armchair','An adjustable head','Test whether the shade conceals the bulb when you lean back.'],
      ['A shared bedside table','A directional shade','Check where light reaches when the other person lies down.'],
      ['A narrow side table','A compact base','Verify the full reach of the arm and how far the shade extends.']
    ],
    closing:'Measure from the tabletop to your seated eye level. Compare that height with the lower edge of the shade. Check the specified bulb fitting, bulb inclusion and cable length for the exact model.'
  },
  {
    slug:'sock-size-and-fit',seoTitle:'Sock Size Guide: Compare Foot Length | Alaya Insider',term:'socks',label:'Fashion',title:'How to choose socks that fit your shoes',
    intro:'Begin with the shoes you actually wear and the length of your longer foot. Sock labels use different size ranges, and a thick pair can change the way a close-fitting shoe feels.',
    method:'Stand with your heel against a wall on a sheet of paper. Mark the end of the longest toe with your full weight on the foot. Measure both feet from heel to toe, using the longer measurement. Compare it with the brand’s stated foot-length range, not a generic US-to-UK size conversion.',
    example:'If your longer foot is 24.5 cm and a seller gives a maximum foot length of 25 cm for an exact variant, that is a difference of 0.5 cm. Confirm the minimum measurement as well. A fabric that stretches is not a reason to ignore the range.',
    dimensions:['Your longer foot length','Upper end of listed length range'],unit:'cm',result:'Room to upper end of size range',
    caution:'The calculator compares lengths, not compression or actual fit. A negative result exceeds the listed range. Check the lower bound, cuff, fibre mix and seam placement.',
    choices:[
      ['Loafers or low-cut sneakers','Low-cut or no-show profile','Check the actual opening height with your shoes; a heel grip can help keep the sock in place.'],
      ['Long walking days','A smooth toe seam and suitable cushioning','Compare the pair with your normal footwear and leave enough room at the toes.'],
      ['Warm weather','A breathable fibre blend','Check fibre percentages, washing instructions and the actual sock thickness.']
    ],
    closing:'Compare the size chart for the exact pack and colour, not a review of a different variant. If you need a specific fit for a medical condition, follow advice from your clinician. Check the retailer’s exchange policy for opened hosiery.'
  },
  {
    slug:'bangle-size-guide',seoTitle:'Bangle Size Guide: Compare Inner Diameter | Alaya Insider',term:'bangle',label:'Fashion',title:'How to measure your bangle size before ordering',
    intro:'A rigid bangle must pass over the widest part of the hand as well as sit comfortably at the wrist. Compare inner dimensions, not the visible outer diameter or a size number alone.',
    method:'Use a bangle that slides over your hand comfortably. Measure straight across its widest interior opening. For a round bangle, use the inside diameter in millimetres. For an oval or hinged style, measure both internal axes and check how it opens. If you have no reference bangle, ask the seller for a size chart and check the widest part of your folded hand.',
    example:'A reference bangle with 58 mm inner diameter and a listing with 60 mm inner diameter differ by 2 mm. A thicker or oval piece may still fit differently. Confirm the exact variant’s inner measurement.',
    dimensions:['Reference inner diameter','Listed inner diameter'],unit:'mm',result:'Difference in inner diameter',
    caution:'Positive means the listed opening is wider. This is a comparison, not a certified fit. Avoid forcing a rigid bangle over the hand. Check closure, material and what the set includes.',
    choices:[
      ['Everyday stacking','A smooth inner edge','Check whether the combined stack fits comfortably under your sleeve.'],
      ['Festive outfits','A finish that works with your other jewellery','Compare the actual finish and number of pieces in the listing.'],
      ['Gift buying','A hinged or size-adjustable option where appropriate','Check whether a size exchange is possible. Do not assume every design is adjustable.']
    ],
    closing:'Check exact material, plating and inner diameter in the retailer variant selector. Distinguish a single piece from a pair or set. Compare the product photo against the description before ordering.'
  },
  {
    slug:'trouser-fit-guide',seoTitle:'Trouser Size Guide: Waist, Rise & Inseam | Alaya Insider',term:'pants',label:'Fashion',title:'Compare trouser waist, rise and inseam before buying',
    intro:'A waist number alone will not tell you where trousers sit or whether they reach the right point on your shoe. Measure a pair that already fits the way you want.',
    method:'Fasten the reference pair and lay it flat without stretching the waistband. Measure straight across the waistband. For a full finished garment circumference, divide by two before comparing. Measure the front rise from crotch seam to waistband and the inseam from crotch to hem. A body size chart is not a finished garment chart.',
    example:'If a favourite pair measures 38 cm flat across and a listing measures 39 cm, the listed waistband is 1 cm wider flat. That is about 2 cm around before accounting for stretch or construction.',
    dimensions:['Reference waistband laid flat','Listed waistband laid flat'],unit:'cm',result:'Difference in flat waist width',
    caution:'Positive means wider. Check whether the fabric stretches and where the waistband sits. Confirm hip, thigh, rise and inseam separately.',
    choices:[
      ['Office trousers','A suitable rise and room when seated','Sit in your reference pair and note where the waistband rests.'],
      ['Wide-leg trousers','Hem length with your usual footwear','Measure the inseam with the shoe height you plan to wear.'],
      ['Track or casual pants','Waistband construction and the taper','Check the relaxed and stretched measurements if the seller supplies both.']
    ],
    closing:'Verify whether the listing contains trousers alone or a coordinated set. Confirm the exact colour and size, fabric, care instructions and returns policy. Use actual chart measurements rather than assuming every brand’s size is the same.'
  },
  {
    slug:'belt-fit-guide',seoTitle:'Belt Size Guide: Measure Buckle to Hole | Alaya Insider',term:'belt',label:'Fashion',title:'Measure a belt that fits, not just the waist label',
    intro:'A belt size may refer to the length to a central hole, the usable hole range, or the full strap. Compare equivalent dimensions before choosing.',
    method:'Lay a belt that fits your usual trousers flat. Measure from the point where the buckle pin meets the strap to the hole you normally use. Compare this with the seller’s specified buckle-to-hole measurement. For a holeless design, compare its effective adjustment range.',
    example:'A reference belt measuring 85 cm to the usual hole and a listing measuring 87 cm to its middle hole differ by 2 cm. The outer holes may still provide a suitable fit. Check the full usable range.',
    dimensions:['Reference length to usual hole','Listed length to middle hole'],unit:'cm',result:'Difference in buckle-to-hole length',
    caution:'The comparison assumes both listings use a buckle-to-hole measure. Total strap length cannot be compared directly. Confirm adjustment range and buckle style.',
    choices:[
      ['Formal trousers','A strap narrow enough for the belt loops','Measure the loop opening and the strap width.'],
      ['Casual denim','A durable buckle and comfortable edge','Check the strap thickness and finish where it meets the buckle.'],
      ['Changing fit','A usable range either side of your current size','Read the exact hole positions or adjustment specification before ordering.']
    ],
    closing:'Confirm the material, strap width, buckle type and measurements. Check if the belt is reversible or adjustable only when the listing says so. Do not confuse a bathrobe tie or a dress with a belt for a standalone belt.'
  }
] as const;


export type BuyingNote = (typeof buyingNotes)[number];
/** Compare equivalent measurements; the lamp guide uses space minus base. */
export function measurementDifference(first: string, second: string, direction?:'first-minus-second'): number|null {
  const values=[first,second].map(Number);
  if (!values.every(v=>Number.isFinite(v)&&v>0&&v<=10000)) return null;
  const [a,b]=values;
  return Number((direction==='first-minus-second'?a-b:b-a).toFixed(2));
}

/** Editorial cross-links are not search matches or claims of current stock. */
export function buyingNoteForQuery(query: string):BuyingNote|undefined {
  const q=query.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const term=/\bsocks?\b/.test(q)&&!/\b(box|organizer|organiser|holder|shoe|shoes)\b/.test(q)?'socks'
    :/\b(bangles?|bangels)\b/.test(q)&&!/\b(box|holder|stand|organizer|organiser)\b/.test(q)?'bangle'
    :/\b(pants?|trousers?)\b/.test(q)&&!/\b(kurta|kurti|saree|shirt|dress|top|blouse)\b/.test(q)?'pants'
    :/\bbelts?\b/.test(q)&&!/\b(robe|bathrobe|dress|shirt|kurta|loops?)\b/.test(q)?'belt'
    :/\blinen\b/.test(q)&&/\bshirts?\b/.test(q)&&!/\bt shirts?\b/.test(q)?'linen'
    :/\b(laptop|laptops)\b/.test(q)&&/\bbackpacks?\b/.test(q)?'backpack'
    :/\bpacking cubes?\b|\btoiletry (bags?|pouch(es)?|kits?)\b|\b(travel|luggage|suitcase|packing) organi[sz]ers?\b/.test(q)?'toiletry bag'
    :/\b(table|desk|bedside|reading)\b/.test(q)&&/\blamps?\b/.test(q)?'lamp':null;
  return buyingNotes.find(g=>g.term===term);
}

/** Allow only the public guide identifier in analytics. Never include a
 * reader's measurements, save data, email address or free-form text. */
export function buyingGuideCalculationMetrics(slug: unknown): { guide_slug: string } | null {
  const guide = buyingNotes.find(g => g.slug === slug);
  return guide ? { guide_slug: guide.slug } : null;
}

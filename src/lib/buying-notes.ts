export const buyingNotes=[
  {
    slug:'laptop-backpack-fit',term:'backpack',label:'Travel',title:'Will your laptop fit in that backpack?',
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
    slug:'linen-shirt-size',term:'linen',label:'Fashion',title:'How to compare linen shirt sizes online',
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
    slug:'reading-lamp-placement',term:'lamp',label:'Home',title:'Choose a reading lamp that fits your table',
    intro:'Start with your chair, a book and a paper template. A lamp can fit neatly on a table and still put the bulb directly in your line of sight.',
    method:'Place the book and anything else you keep within reach on the table. Measure the remaining clear width and depth. Mark the base outline on paper, including any protruding switch. Rotate the outline until your hand can reach the switch without passing over a drink.',
    example:'On a 40 cm wide table with 18 cm reserved for a book, 22 cm remain. A 16 cm base leaves 6 cm to divide between the edge and the book. A shade wider than the base may still overlap your shoulder.',
    dimensions:['Clear space after the book','Width of lamp base'],unit:'cm',result:'Width left beside the base',
    caution:'A negative result means the base exceeds the clear width. Check the other direction and the widest point of the shade before deciding.',
    choices:[
      ['Reading in an armchair','An adjustable head','Test whether the shade conceals the bulb when you lean back.'],
      ['A shared bedside table','A directional shade','Check where light reaches when the other person lies down.'],
      ['A narrow side table','A compact base','Verify the full reach of the arm and how far the shade extends.']
    ],
    closing:'Measure from the tabletop to your seated eye level. Compare that height with the lower edge of the shade. Check the specified bulb fitting, bulb inclusion and cable length for the exact model.'
  }
] as const;

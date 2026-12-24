/**
 * SMART SHOPPING GUIDES — the journal's editorial starters.
 *
 * Owner (2026-12-11): "Smart Shopping Guides — practical advice to help you
 * choose well".
 *
 * WHAT THESE ARE AND ARE NOT
 * --------------------------
 * These are POINT-OF-VIEW guides, not product tests. Alaya has not held, measured
 * or photographed any of these products, so nothing here claims otherwise: no
 * "we tested", no "our verdict", no "honest review". A guide that describes how
 * to judge a category is true without any test basis, and it is genuinely useful
 * on its own terms — which is what the owner asked for.
 *
 * The `validateArticleClaims` gate is the authority on this. If a title or
 * excerpt ever drifts into claiming an experience, the publish path refuses it
 * unless the five basis fields are filled in. That is why every article below
 * leaves the basis fields empty: they are not reviews, and pretending otherwise
 * would be exactly the kind of invented authority the gate exists to stop.
 *
 * Each guide links to a collection that really exists and to the journal, so the
 * journal, the collections and the catalogue reinforce each other instead of
 * being three dead ends.
 */

export type JournalSeed = {
  slug: string;
  title: string;
  subtitle: string;
  excerpt: string;
  category_slug: string;
  content: string;
  reading_time: number;
  is_featured: number;
  status: 'published' | 'draft';
  /** Keywords used to attach real, live products to the article at seed time. */
  product_keywords?: string[];
};

export const JOURNAL_SEEDS: JournalSeed[] = [
  {
    slug: 'how-to-spot-quiet-luxury',
    title: 'How to Spot Quiet Luxury When Nothing Is Written on the Label',
    subtitle: 'The four questions that separate a lasting object from a loud one',
    excerpt:
      'Price is the least reliable signal of quality in a room. These are the things that actually tell you whether an object was made to be kept.',
    category_slug: 'buying-guides',
    reading_time: 6,
    is_featured: 1,
    status: 'published',
    content: `<p>Quiet luxury is not a price bracket. It is a set of decisions a maker has already made for you, most of which are invisible until the object has been in the house for a year.</p>

<h2>1. Ask what it is made of before you ask what it costs</h2>
<p>Glaze, stoneware, wool, glass, solid wood, brass, steel. Materials announce themselves honestly in the hand, while a brand name does not. A heavy stoneware mug and a thin novelty one can sit at the same price and will not survive the same decade.</p>

<h2>2. Look for restraint, not decoration</h2>
<p>Understated objects tend to have one idea rather than four. A lamp that does one thing well, a bowl whose curve was the whole point, a bottle with no wordmark on it. Detail you notice first is usually there to be noticed; detail you notice after a year was there to be lived with.</p>

<h2>3. Check that it solves a real problem in your actual week</h2>
<p>The most common expensive mistake is buying for an imagined life. A serving dish only earns its shelf if you host. A travel bag only earns its price if you actually leave. Before anything else, write down what you did last week — not last holiday.</p>

<h2>4. Prefer repairable and replaceable</h2>
<p>A wooden board can be sanded. A metal mill can be refilled and its burr replaced. A ceramic that chips is finished. If no part can be renewed and no surface restored, you are renting the object for however long it survives.</p>

<h2>How this site uses that</h2>
<p>Our <a href="/collections">collections</a> is built from the home, table and bath departments with a price floor, and it deliberately excludes accessories. It is a place to start looking, not a verdict on any single object — the four questions above still decide.</p>

<p>Next: read <a href="/journal/choosing-for-small-spaces">choosing for small spaces</a>.</p>`,
  },
  {
    slug: 'choosing-for-small-spaces',
    title: 'Choosing for Small Spaces Without Buying Clutter',
    subtitle: 'A method for flats where every object has to justify its volume',
    excerpt:
      'In a small home, the question is never "do I like it" but "where does it live when I am not using it". This is how to shop with that in mind.',
    category_slug: 'buying-guides',
    reading_time: 5,
    is_featured: 0,
    status: 'published',
    content: `<p>Every purchase in a small home is a trade against space you do not have. That makes the rules different from a large one — not stricter, just different.</p>

<h2>Measure the gap first, then shop</h2>
<p>Write down three numbers before you look at anything: the width of the shelf you want to fill, the depth of the counter, and the height under the cupboard. Most returns in small homes are not about taste; they are about an object that did not fit the hole it was bought for.</p>

<h2>Buy one thing that does two jobs</h2>
<p>A speaker that is also the room's only audio source. A lamp that lights a desk and a chair. A storage box that is also the table you put your keys on. Two-purpose objects earn their volume once; single-purpose ones have to earn it twice.</p>

<h2>Vertical is free; horizontal is not</h2>
<p>A stack costs nothing. A footprint costs everything. Before buying anything with a base, ask what it can be hung, stacked or folded against instead.</p>

<h2>The rule of the empty shelf</h2>
<p>Leave one surface genuinely empty. Not tidy — empty. In a small home it is the difference between cramped and calm, and it is the first thing lost when you buy without a plan.</p>

<h2>Where to look here</h2>
<p><a href="/collections/small-space-living">Small Space Living</a> collects compact audio, organisation and lighting, and it excludes furniture by name — a sofa is the opposite of the idea, however good it is.</p>`,
  },
  {
    slug: 'what-makes-a-good-weekend-kit',
    title: 'What Actually Belongs in a Weekend Kit',
    subtitle: 'Pack for the trip you take most often, not the one you imagine',
    excerpt:
      'A weekend bag is defined by what stays out of it. Shoes, one change of clothes, something to read, and a plan for the weather you will actually get.',
    category_slug: 'how-to',
    reading_time: 4,
    is_featured: 0,
    status: 'published',
    content: `<p>Most weekend bags are packed for a trip nobody is taking. The useful test is simple: what would you carry for two nights, three hours away, with no plan to dress up?</p>

<h2>Start from the shoes</h2>
<p>Shoes set the size of the bag and the tone of the trip. One pair you can walk in for a day, and at most one more. Anything that needs a third pair of shoes is not a weekend.</p>

<h2>Take fewer, better layers</h2>
<p>Two tops you can wear twice beats four you wear once. A single layer you can add at night covers most of the year in most places.</p>

<h2>Bring one thing for the hours in between</h2>
<p>The delay, the train, the rain. A book, a compact speaker, a proper cup if you are self-catering. This is the item people forget and then buy badly at a station.</p>

<h2>If you are cooking, pack for one meal</h2>
<p>A weekend kitchen needs a pan, a board and a good knife, and nothing else. Rentals are bad at exactly these three things.</p>

<h2>Where to look here</h2>
<p><a href="/collections/weekend-ready">Weekend Ready</a> gathers footwear, bags and the tabletop pieces that make a short trip work — priced for a weekend rather than a payday.</p>`,
  },
  {
    slug: 'six-questions-before-you-buy',
    title: 'Six Questions to Ask Before You Buy Anything Online',
    subtitle: 'A checklist that survives a sale banner',
    excerpt:
      'The product page is written to sell. These six questions are the ones it will not answer for you — and the last one is the only one that ever stops a bad purchase.',
    category_slug: 'buying-guides',
    reading_time: 5,
    is_featured: 0,
    status: 'published',
    content: `<p>Buying well online is mostly a matter of asking questions the page is not designed to answer. Keep these six in order.</p>

<h2>1. What does it replace?</h2>
<p>If the answer is "nothing", the purchase is an addition, not a replacement, and it has to earn a new place in the house.</p>

<h2>2. What is it made of, specifically?</h2>
<p>Materials should be named, not described. "Premium material" is a refusal to answer.</p>

<h2>3. What is the size in the room I have?</h2>
<p>Check the dimensions against your own measurements, not against the photograph. Catalogue images are lit and cropped to make things look the right size.</p>

<h2>4. What happens when it breaks?</h2>
<p>Can a part be replaced, or a surface restored? If not, its life is fixed at the moment you buy it.</p>

<h2>5. Is this price real?</h2>
<p>A discount is only meaningful against a price the item actually sold at. Look at the current price as the price, and the old one as decoration.</p>

<h2>6. Would I buy it at full price on a normal Tuesday?</h2>
<p>The only question that stops a bad purchase. A sale creates urgency; it does not create need.</p>

<h2>Using this site</h2>
<p>We show the materials a listing states, where the listing came from, and what we have not verified. Prices live with the retailer — we do not republish them. When we cannot verify something, we say so rather than filling the gap — see how our <a href="/collections">collections</a> are put together.</p>`,
  },
  {
    slug: 'speakers-vs-soundbars',
    title: 'Speakers or a Soundbar? What the Room Decides',
    subtitle: 'Two ways to hear the same film, chosen by size and seating, not by loudness',
    excerpt: 'A soundbar and a pair of speakers solve different room problems. Here is how to tell which problem you actually have.',
    category_slug: 'comparisons',
    reading_time: 5,
    is_featured: 0,
    status: 'published',
    product_keywords: ['speaker', 'soundbar'],
    content: `<p>Both do one job: make the television sound like more than a television. They differ in how they fill a room.</p>
<h2>Start with the seating distance</h2>
<p>If you sit within two metres of the screen, a soundbar placed under it is usually the simpler fit. If you sit further back, separate speakers spread sound across the room instead of pointing it at the sofa.</p>
<h2>Check the room, not the specification sheet</h2>
<p>Small, hard-surfaced rooms bounce sound around. Larger rooms absorb it. A listing that names dimensions and materials is more useful than one that only names a wattage.</p>
<h2>Power and placement are the same decision</h2>
<p>A speaker you cannot place where it belongs will not sound right anywhere. Measure the shelf, the stand and the distance to the nearest wall before you look at anything else.</p>
<h2>What to compare here</h2>
<p>Browse the audio shelves side by side and compare the room each one is described for — not the loudest claim on the page.</p>`,
  },
  {
    slug: 'what-to-look-for-in-a-travel-bag',
    title: 'What to Look for in a Travel Bag',
    subtitle: 'The checks that matter before the bag leaves the shop',
    excerpt: 'Weight, opening, straps and the inside pocket you will actually use. The five checks that decide whether a bag earns its keep.',
    category_slug: 'ideas',
    reading_time: 4,
    is_featured: 0,
    status: 'published',
    product_keywords: ['backpack', 'suitcase', 'trolley'],
    content: `<p>A travel bag is judged on the third trip, not the first. These are the checks worth doing before it leaves the shop.</p>
<h2>1. Lift it empty</h2>
<p>Carry it for a minute with nothing in it. The weight you notice now is the weight you will carry every day of the trip.</p>
<h2>2. Open it like you will pack it</h2>
<p>A wide opening beats a clever one. If you cannot get your hand to the bottom, you will not use the space.</p>
<h2>3. Check the straps and handles</h2>
<p>Padding that is too thin disappears by day two. Pull the handle hard; it should not flex.</p>
<h2>4. Look for one pocket you will use</h2>
<p>A document pocket, a bottle pocket, a pocket for the cable you always lose. One honest pocket beats four decorative ones.</p>

<h2>5. Test it packed, not empty</h2>
<p>Fill it with what you actually carry — the shoes, the layer, the book — and walk around the room. A bag that is comfortable empty and miserable full is the most common bad buy in this category. If the straps dig in or the base sags, no colour will fix it.</p>

<h2>6. Check what it cannot do</h2>
<p>Every bag trades something away: a hard case protects and resists; a soft bag folds and disappears. Name the trade before you buy, so the thing you gave up is a decision rather than a surprise on the first trip.</p>`,
  },
  {
    slug: 'a-quieter-room',
    title: 'A Quieter Room: Small Changes That Add Up',
    subtitle: 'Lighting, texture and one good chair — the pieces that make a room feel calmer',
    excerpt: 'A room feels calmer when its surfaces do less. A short list of the pieces that tend to add up to that feeling.',
    category_slug: 'inspiration',
    reading_time: 4,
    is_featured: 0,
    status: 'published',
    product_keywords: ['lamp', 'armchair', 'chair'],
    content: `<p>Calm is rarely one big purchase. It is usually three small ones that agree with each other.</p>
<h2>Light first</h2>
<p>A lamp you can dim changes a room more than a new colour. Check the shade and the switch before anything else.</p>
<h2>One chair, properly chosen</h2>
<p>Measure the space it will sit in, and sit in it if you can. A chair that fits the room and the person is worth more than a chair that only fits a photograph.</p>
<h2>Texture over decoration</h2>
<p>A woven throw, a stoneware bowl, a wooden board. Surfaces that age visibly tend to calm a room in a way that logos do not.</p>
<h2>Leave room</h2>
<p>The empty surface is part of the design. If every shelf is full, nothing in the room can be noticed.</p>
<h2>Start with the least expensive change</h2>
<p>Change one surface first and live with it for a week. The pieces that still feel calm after a week are the ones worth repeating elsewhere.</p>`,
  },
  {
    slug: 'what-we-checked-before-recommending-skincare',
    title: 'What We Checked Before Recommending Skincare',
    subtitle: 'Ingredients, claims and the questions a listing should answer',
    excerpt: 'A skincare listing should name what is in it and what it is for. Here is the short list of checks we apply before a product appears here.',
    category_slug: 'product-reviews',
    reading_time: 5,
    is_featured: 0,
    status: 'published',
    product_keywords: ['serum', 'moisturizer', 'face wash'],
    content: `<p>We do not test every product we list, and we say so on the page. What we do check is whether the listing itself answers the questions a buyer needs answered.</p>
<h2>Named ingredients, not promises</h2>
<p>A product that names its active ingredients and their purpose is easier to judge than one that only promises a result.</p>
<h2>Skin type and use</h2>
<p>Check who the product is described for and how often it is meant to be used. A listing that skips both is asking you to guess.</p>
<h2>Size and concentration</h2>
<p>Compare the amount in the bottle and the concentration named on the label. Two products with the same name can be very different inside.</p>
<h2>What we do not claim</h2>
<p>We do not claim a product works on your skin. We record what the listing states, and we leave the judgement to you.</p>`,
  },
  {
    slug: 'home-upgrades-that-make-sense-this-year',
    title: 'Home Upgrades That Make Sense This Year',
    subtitle: 'The categories worth a second look, and the ones to leave alone',
    excerpt: 'Not every department deserves attention every year. These are the categories where listings have genuinely improved, and how to tell.',
    category_slug: 'trends',
    reading_time: 5,
    is_featured: 0,
    status: 'published',
    product_keywords: ['air fryer', 'vacuum', 'lamp'],
    content: `<p>Some departments change slowly and some change all at once. This is a snapshot of where the listings have moved, and where they have not.</p>
<h2>Kitchen appliances: smaller is the story</h2>
<p>Compact models for small counters are the clearest shift in the listings. Check the footprint against your counter before the capacity.</p>
<h2>Cleaning: battery first</h2>
<p>For cordless cleaners, runtime and weight decide more than the headline power figure. Look for both, stated plainly.</p>
<h2>Lighting: dimmable, always</h2>
<p>The listings that state dimming and colour temperature plainly are the ones worth comparing. The rest are asking you to guess.</p>
<h2>What has not changed</h2>
<p>Furniture still turns on measurements. A sofa that does not fit the room will not fit it next year either.</p>
<h2>Check the listing, not the season</h2>
<p>A trend is useful only when a listing names the thing that changed — a smaller footprint, a longer battery, a dimmer switch. If the listing cannot name it, the upgrade is marketing, not an upgrade.</p>`,
  },
];

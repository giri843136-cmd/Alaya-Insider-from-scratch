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
<p>Our <a href="/collections/quiet-luxury">Quiet Luxury</a> collection is built from the home, table and bath departments with a price floor, and it deliberately excludes accessories. It is a place to start looking, not a verdict on any single object — the four questions above still decide.</p>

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
<p>We show the current price, the materials a listing states, and where the price came from. When we cannot verify something, we say so rather than filling the gap — see how our <a href="/collections/quiet-luxury">collections</a> are put together.</p>`,
  },
];

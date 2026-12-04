# Curation and affiliate-link policy (owner ruling, 2026-12-04)

The owner's instruction, in his words:

> "for all upcoming products, brands, marketplaces you have to the same thing keep products
> which will make me money" … "Make sure the generated affiliate links operate correctly and
> target actions for them will be counted in future reports."

This file records how that is implemented, so the next import cannot quietly do something else.

## 1. The same curation runs on everything

Every marketplace, brand and future import goes through the same draft
(`src/lib/curation.ts`, `src/lib/supplier-rank.ts`). It ranks on **evidence of demand**, never
on invented quality:

- **Ratings do not exist here.** `rating` / `review_count` are empty for the imported catalogue
  and ChicMe publishes neither. They are never fabricated; a "rating" column filled with
  guesses is worse than an empty one.
- The demand signal is the supplier's **own ranked collections** (Best Sellers, Trending, VIP /
  email best-seller rails). Rails are discovered by title at sync time, not hard-coded, because
  collection names churn.
- Position is judged as a **percentile within its rail** (#3 of 181 is not #3 of 650).
- **Uniqueness**: one product per style. Colourways and re-listings collapse to the strongest
  row, which is named in `duplicate_of`.
- **Price** orders the kept set but never keeps something on its own; under €10 is a drop for a
  marketplace we can rank.

## 2. Never delete on absence of data

`RANKED_MARKET_HOSTS` lists the marketplaces with a readable ranking source (today: ChicMe). For
any other marketplace — Amazon, a new brand, a future programme — the draft **keeps** the rows
and says why in the `reason` column:

> "kept: no ranking source for www.amazon.in yet — not dropped without evidence (the same
> curation runs once one exists)"

Deleting on missing data would wipe every future brand on its first import. When a ranking
source is added, the rule starts applying to that marketplace automatically.

## 3. A draft is not an action

The draft is a CSV (`decision, score, name, slug, supplier_handle, price, category, photos,
best_rail, best_rank, percentile, all_rails, duplicate_of, reason`). Nothing is published or
deleted by generating it. Applying it is a separate, explicit step, and a deletion is preceded
by a backup.

## 4. Every affiliate link must work AND be counted

`src/lib/affiliate-health.ts`:

- **What it is**: Admitad deeplink / Amazon Associates / shortener (bit.ly, goo.gl, vk.cc, eb.by,
  tinyurl, is.gd, clck.ru, tr.im, snipurl, u.to, tiny.cc) / the owner's own site / a supplier page.
  An own-site or supplier URL is named as such — it pays nothing, and that is the difference
  between "Error in URL" and an answer.
- **Will it be attributed**: an Admitad link without a `subid` credits the account but leaves the
  report unable to say which product earned the click. `withAffiliateTracking()` adds
  `subid=alayainsider` and `subid1=<product slug>` **at the `/go/<slug>` redirect boundary**,
  never to the stored row, so the catalogue keeps exactly what the network sent.
- **Does it still work**: redirect chains are followed by hand (max 4 hops), every hop checked,
  and the supplier's own status code is the verdict. Timeouts and loops are reported as such.

The admin check lives on **Admin → Products → Affiliate link checker**: paste any link, or sweep
the catalogue's stored links for broken / untracked / not-affiliate rows. It is read-only.

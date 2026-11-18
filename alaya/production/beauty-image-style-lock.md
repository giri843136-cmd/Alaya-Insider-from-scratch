# Beauty & Personal Care image direction — rules first

**Status:** rebuilt 2026-11-18 after an owner compliance check. This file supersedes the earlier sage/travertine style lock and the ten-background-set system. Those broke the production guide and are withdrawn.

**Sources of truth, in order:** the production CSV row (prompt, human_mode, dimensions, filename, save path, alt text, target URL, QA rule) → `ALAYA_INSIDER_Google_Flow_Master_Prompt.md` → this file. Where the owner's taste and the guide disagree, the row wins and the conflict gets escalated rather than quietly resolved.

## Hard constraints (no discretion)

- **`human_mode` is mandatory.** `person` means a realistic fictional person is present in the use moment, product dominant and person supportive. `partial` means only the stated body parts, no face unless the row asks for it. `none` means no people or body parts at all. Never substitute a product-only frame for a `person` row.
- **Palette:** warm ivory `#F7F3EC`, deep ink `#1F2A2E`, and one accent only — blush rose `#D9A3A0` with pearl white. No sage, forest, terracotta, burgundy, oxblood or cool-grey walls. Product packaging materials (clear glass, frosted glass, ivory ceramic, pale metal, muted blush) sit inside that palette; an amber bottle is acceptable only as a small product material, never as the scene's colour key.
- **Setting:** a bright bathroom or pale marble vanity with soft window glow. Period.
- **Light:** soft diffused daylight or large softbox, consistent soft key from the upper left, gentle plausible fill and contact shadows. No hard sun, no low-key moody lighting, no mixed tungsten colour cast, no rim light, no blown highlights, no crushed shadows.
- **Lens:** 85mm f/2 for people, 50–85mm for product-led frames, macro where the row calls for it. Straight lines straight, no extreme bokeh, hero product and functional details sharply readable.
- **Composition — product mass, not product presence.** This is the rule the first three passes broke. The guide fixes the ratio per asset type and it is not negotiable:
  - **Category card (1200×900):** one hero product plus 2–4 supporting products, centred slightly right, 10% safe margin, bottom-left kept calm for a caption. The hero reads at *roughly 45–50% of the frame height* and the group is the largest, sharpest thing in frame.
  - **Subcategory thumbnail (800×800):** 1–4 products filling **about 70% of the frame**, even 15% safe margin, on a **clean seamless sweep tinted with the accent**, and still legible at 120×120 px and after a circular crop.
  - **Department banner (2400×800):** products in the right 55%, left 40% calm for headline and button.
  - **Slim category banner (2400×600):** products in the right third, left two-thirds clear.
- **The person is supporting, never the subject.** "Product dominant, person supportive" means the products hold the largest area and the sharpest focus. A person at 30% or less of the frame height, one stop softer than the product plane, is compliant; a face holding half the frame in the same focus as the bottles is not — that is a magazine portrait, not a category image.
- **No floating hands.** If a hand is in frame it is gripping, resting on, pumping or holding the product with contact and a real grip. A palm hovering in mid-air above a bottle is a fail.
- **Women's socks — visible, not cropped away (owner, 2026-11-18):** the owner asked for socks *in frame* because they make the scene feel natural. So socks are no longer satisfied by inference: cards and banners carrying a woman show her seated or standing with **both socked feet on the floor in frame** — plain ribbed ivory crew/ankle socks, cuffs and ribbing readable, every toe covered, feet flat and grounded, socks worn normally and never held, folded or styled as a prop. An 800×800 thumbnail may crop above the ankle when the 70% product mass leaves no room, but in-frame socks are preferred wherever the composition can carry them.
- **Modesty is a hard gate on people frames:** a loose ivory cotton shirt with long sleeves buttoned to the collar and loose trousers. Two generations came back bare-shouldered because the prompt named only trousers; the top must always be specified. No bare shoulders, no bare chest, no midriff, no underwear.
- **Women's socks:** every woman or girl wears socks on both feet. If feet or ankles are in frame, both feet and toes are visibly covered in socks, never held as props. If the frame is cropped above the legs she still wears socks outside the crop; the sock rule is never satisfied by inference alone — prefer framing where it is evident, and never stitch socks into an action where they would look absurd.
- **Men:** no added socks, sock cuffs or sock styling.
- **No text, logos, brand marks, labels or decals. Products are fictional and unbranded.**

## What "variety" now means

The owner asked for backgrounds that don't all look the same, and separately for a photographic rather than AI look. Both are achievable **inside** the mandated palette, so variety comes from these instead of from new colour schemes:

1. **Room evidence:** window frames, sheer curtains, marble ledge vs full vanity, a tiled corner, a door edge, a folded towel, a stool corner.
2. **Marble and surface variety:** honed white marble, faint grey veining, a pale plaster wall, a ribbed ceramic dish, pearl-white tadelakt.
3. **Camera distance and height:** macro product frame, waist-level vanity frame, over-the-shoulder mid-routine frame.
4. **Human moment:** applying, testing on the wrist or hand, looking away, reaching, mid-turn — never the same static pose.
5. **Casting:** vary age, build and skin tone across the department; never the same model twice.
6. **Prop set:** honest, sparse and different each time; a coffee ring, a hairpin, a used cotton pad, a stray thread.
7. **Light shaping:** window size, curtain diffusion, soft shadow direction within the upper-left key.

Never vary the accent colour, the setting type or the lighting quality. If a frame needs a different palette to work, the frame is wrong.

## The three-pass diagnosis (2026-11-18, owner: "we are not creating a blog website")

Pass 1 was lifestyle-portrait framing: a woman filled 60–70% of the frame in a bathroom, products small and pale at the edge, lots of empty wall. Pass 2 added "people in use" and made it worse — it read as a magazine feature, not a shop. Pass 3 (this rebuild) switched to product-first:

- camera pulled in to about 60 cm on 85mm, so the product cluster actually occupies the frame instead of sitting in it;
- the seamless accent-tinted sweep is used for thumbnails, exactly as the guide says, instead of a bathroom set;
- the person drops to background weight (≈28–30% of frame height, one stop soft) with one hand engaging the product;
- every cluster gets **silhouette separation** — at least one ink-black or dark-glass element among the pale ones, so the group reads as distinct objects at 120 px instead of a pale blur;
- no bare shoulders or chest at frame edges; women wear an ivory shirt buttoned high, so a cropped presence never looks like a crop accident.

Records of what is installed live in `alaya/production/beauty/` (`STATUS.md`, `approved.json`) — not in `.cache/`, which is excluded from snapshots. Review sheets and rejected frames stay in `.cache/beauty/`.

Two hand-built tools now carry this: `alaya/production/prompt_builder.py` (emits row-accurate prompts from the CSV) and `photographic_finish.py --fit 1200x900` (the `--size` flag squares everything, which silently broke card dimensions once).

## Photographic realism

- State the camera, lens, aperture and ISO in the prompt; ask for available light, natural lens vignette and mild film grain.
- Include small lived-in imperfections that support the scene: visible skin texture, pores, flyaway hair, fabric creases, a water ring, a used product surface.
- Keep skin unretouched and expressions candid — looking away from camera or mid-action.
- Banned: glossy plastic surfaces, hyper-symmetry, airbrushed skin, stock-photo poses, uncanny smiles, synthetic bokeh, abstract gradient backdrops, floating objects, CGI sheen.

## Approval gate

A row is approved only when all of the following are true:

1. `human_mode` matches the row exactly, and the people present match the row's use moment.
2. The palette is ivory, ink and blush rose only, in a bright bathroom or pale marble vanity, with soft upper-left daylight.
3. Composition holds the product sharp, centred-right, inside the 10% safe margin, with bottom-left falloff.
4. Dimensions, filename, save path, alt text and target URL match the CSV; thumbs stay under 60 KB, cards under 120 KB.
5. Inspected at full size and at 200% for faces, hands, feet and socks, product geometry, closures and contact shadows.
6. The frame plausibly reads as a photograph, not a render.

Anything that fails a hard constraint stays a draft and is regenerated, even if it looks good. Never change human_mode, palette or composition to rescue a frame.

## Reconciliation note

The earlier passes were rejected twice: first as generic AI still lifes, then as visually repetitive. Part of the repetition problem was self-inflicted by breaking the palette rule to manufacture variety. The installed assets below were built under the withdrawn direction and are therefore **non-compliant**, even though they remain live while replacements are made.

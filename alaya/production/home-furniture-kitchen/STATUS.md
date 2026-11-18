# Home, Furniture & Kitchen — status (2026-11-18)

Second department, built after Health & Wellness closed at 28/28. **38 P1 assets**: 1
banner (ALY00165), 8 category cards, 29 subcategory thumbs. Every thumb row in the CSV is
`human_mode=none`; every card and the banner are `person`.

**Live: 4 of 38** — cards 00166 (provisional), 00171, 00177, 00181. Ledger:
`approved.json` in this folder.

## Style card in force

Accent `#A98467` (clay / warm walnut), base warm ivory `#F7F3EC`, deep ink `#1F2A2E`.
Scene: sunlit, lived-in living room and kitchen vignette — linen, walnut, ceramics.
One accent only, plus natural material tones: oak, walnut, stoneware, wool, jute.

## Research pass

See `research.md`. IKEA's "Warm Minimalism" and the West Elm lookbooks supply the tonal
layering and the one-wood-tone rule; 2025 trade reporting supplies the organic-modern
vocabulary (irregular thrown rims, lime-plaster walls, sculptural silhouettes, richer
walnut). The **anti-reference is the CGI interior** — the stock library we sampled is a
3D render with perfect symmetry, no grain and no wear. Every brief now says "a real room,
not a 3D render".

## Casting

A South Asian woman in every card and on the banner, caught mid-movement, never posing at
camera. Socks are visible and fully in frame wherever her feet appear (00171 has them).
Men are not cast in this department — the owner's note is that men read as blog photography.

## Two structural decisions

1. **Furniture thumbs get a room, not a sweep.** `ROOM_THUMBS` in `prompt_builder.py` routes
   rugs, furniture, bedding, bath linen, the entryway bench and all lighting/fans to a styled
   room corner (plaster wall, oak floor, 35 mm). A sofa floating on a colour gradient reads
   as a catalogue cut-out. The other 15 thumbs stay on the seamless sweep.
2. **The banner is person-led** per the master brief for this department, unlike Health's
   still-life banner.

## Banner — two rejects so far

- **v1** described the room in detail and the model returned *only* the empty half: no
  products, no person.
- **v2** returned the same woman twice, once at each side of a visible seam, plus navy
  books. Subject-first phrasing did not fix the duplication.

Next attempt: a wide still life with the woman's arm and shoulder entering at one edge
only, naming "one woman, one figure, never repeated in the same frame" explicitly.

## Queue

1. Banner ALY00165 (third attempt).
2. ALY00166 card — re-shoot with headroom (provisional is live meanwhile).
3. Cards 00187 Bath Rituals, 00191 Organised Living, 00195 Home Care & Cleaning, 00199
   Light & Ventilation.
4. 29 thumbs, room-set first (furniture, bedding, lighting), then sweep-set.

## Notes for the next pass

- Dark trousers keep landing on navy. Specify "ink charcoal trousers" rather than "dark".
- Books and boxes keep arriving in navy or forest green; name the exclusion on every brief.
- 00181's stoneware plates sit close to the bottom edge — within 10 % but tight.

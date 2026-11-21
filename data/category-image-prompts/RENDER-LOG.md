# 902-image package — render log

Batch spec: `alaya_master_prompts_taxonomy.csv` (902 rows, 451 nodes, per-department `save_path`).
Rules applied verbatim from `alaya_master_requirements_and_agent_instructions.md` §5 (render in
`render_order`, never rewrite a prompt, one seed per row), §6 (uniqueness, socks, water exception,
children, unbranded) and §8 (quality check).

Harness: `node scripts/render-category-images.mjs next|commit|status`

- `next --n N [--priority P1] [--dept slug]` — hands out the next pending rows in `render_order`.
- `commit <asset_id> <file>` — cover-crops the render to the row's exact ratio, resizes to
  `width`×`height`, writes WebP to `public` + `save_path`, and records the row in
  `render-state.json` so nothing renders twice.
- `status` — per-asset-type progress.

## Progress

| asset_type | done | total |
|---|---|---|
| department_card | 9 | 15 |
| department_banner | 0 | 15 |
| category_card | 0 | 103 |
| category_banner | 0 | 103 |
| subcategory_thumb | 0 | 333 |
| subcategory_banner | 0 | 333 |
| **total** | **9** | **902** |

Departments wired from the package so far: electronics, home-appliances, fashion, beauty,
health-wellness, home-kitchen, toys-games, sports-fitness-outdoors, automotive-mobility.

## Quality check notes (batch 1 — department cards)

- §8.1 exact size: all nine are 1200×900 WebP (verified after commit).
- §8.2 no text/logos: pass — every screen is blank or plain, no pack print.
- §8.3 lead product recognisable/sharp: pass.
- §8.4 layout zone: pass (subjects centred-right, calm bottom-left for the caption).
- §8.5 backdrop/accent: pass.
- §8.6 people match `human_mode` / `people`: pass — hands-only for Electronics and
  Arts/Crafts/Sewing (no faces), product-only for Health & Wellness, adults only elsewhere.
- §8.7 socks: pass — the applied rows show socks on the framed whole figure; Health & Wellness
  is product-only, so no socks question arises.
- §8.8 soft high-key light: pass.
- §8.9 distinctness: the nine cards differ in palette, cast, camera and surface.

## Renderer limits observed

The image tool in this environment caps at 10 renders per turn, and it renders from the prompt
text only (it accepts the negative prompt as an "Avoid: …" clause). Batches therefore land in
10-image slices; `render-state.json` is the source of truth for what is done.

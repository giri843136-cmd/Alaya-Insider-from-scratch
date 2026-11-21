# Alaya Insider: Master Requirements & Agent Instructions

Version: rebuild 1.1 (children added), 21 Nov 2026. Target site: https://alayainsider.com

This file is the single source of rules for the image-rendering agent. Read it fully, then execute the batch from `alaya_master_prompts_taxonomy.csv`. Do not rewrite prompts. The prompts are final and already carry every styling rule.

## 1. Package contents

| File | Purpose |
|---|---|
| `alaya_master_requirements_and_agent_instructions.md` / `.txt` | This document (same content in both formats) |
| `alaya_master_prompts_taxonomy.csv` | Batch-render dataset: 902 rows, one image per row, UTF-8 with BOM |
| `alaya_all_departments_prompts.md` | Every prompt grouped by department, for reading and review |

## 2. Scope

- 15 approved departments, 103 categories, 333 subcategories = 451 nodes. The department list, order, names and node IDs match the live site and both source files exactly.
- Two images per node: one **standard** image and one **banner** image = **902 images**.
- Every prompt was written from scratch for this rebuild. No prompt text was carried over from the source files. Only the taxonomy, node IDs, filenames, sizes, URL paths, subject lists and house rules were kept.

| Department | URL slug | Categories | Subcategories | Prompts | Person | Hands only | Products only | Socks applied |
|---|---|---|---|---|---|---|---|---|
| Electronics & Computing | electronics | 8 | 27 | 72 | 41 | 5 | 26 | 27 |
| Appliances & Climate | home-appliances | 5 | 17 | 46 | 26 | 1 | 19 | 14 |
| Fashion & Apparel | fashion | 7 | 34 | 84 | 46 | 6 | 32 | 25 |
| Beauty & Personal Care | beauty | 7 | 27 | 70 | 44 | 3 | 23 | 21 |
| Health & Wellness | health-wellness | 7 | 20 | 56 | 34 | 4 | 18 | 25 |
| Home, Furniture & Kitchen | home-kitchen | 8 | 29 | 76 | 48 | 5 | 23 | 31 |
| Toys & Games | toys-games | 6 | 18 | 50 | 36 | 1 | 13 | 21 |
| Sports & Outdoors | sports-fitness-outdoors | 7 | 20 | 56 | 31 | 2 | 23 | 13 |
| Automotive & Mobility | automotive-mobility | 7 | 21 | 58 | 34 | 3 | 21 | 24 |
| Arts, Crafts & Sewing | arts-crafts-sewing | 7 | 20 | 56 | 41 | 2 | 13 | 23 |
| Tools, Home Improvement & Industrial | tools-home-improvement-industrial | 8 | 24 | 66 | 39 | 6 | 21 | 20 |
| Garden, Patio & Outdoor Living | lawn-garden | 7 | 21 | 58 | 32 | 3 | 23 | 15 |
| Luggage & Travel | travel | 6 | 18 | 50 | 33 | 0 | 17 | 21 |
| Collectibles, Art & Handmade | collectibles-art-handmade | 6 | 17 | 48 | 30 | 4 | 14 | 19 |
| Party, Seasonal & Gifts | party-seasonal-gifts | 7 | 20 | 56 | 35 | 1 | 20 | 20 |
| **Total** | | **103** | **333** | **902** | **550** | **46** | **306** | **294** |

## 3. Live-site reference check (alayainsider.com)

Checked on 21 Nov 2026 by fetching the homepage.

- Tagline and tone: "Alaya Insider — better products, better choices." Curated products, honest comparisons, practical recommendations, quiet-luxury and editorial collections. Imagery should feel clean, calm, premium and honest, never loud or promotional.
- The department dropdown and "Shop by Category" lists show the same 15 departments in this order: Electronics & Computing, Appliances & Climate, Fashion & Apparel, Beauty & Personal Care, Health & Wellness, Home, Furniture & Kitchen, Toys & Games, Sports & Outdoors, Automotive & Mobility, Arts, Crafts & Sewing, Tools, Home Improvement & Industrial, Garden, Patio & Outdoor Living, Luggage & Travel, Collectibles, Art & Handmade, Party, Seasonal & Gifts.
- Node IDs on the live site (for example `aly00102` Beauty banner, `aly00103` Skincare card, `aly00375` Travel banner, `aly00376` Luggage & Suitcases card) match the CSV node IDs.
- Department URL slugs on the site (`electronics`, `home-appliances`, `lawn-garden`, `travel` and so on) match `target_url_path` in the CSV.
- Imagery is shown as image-first cards (4 category cards per department block) and hero banners, which fits the 4:3 card and 3:1 / 4:1 banner formats below.
- Not verifiable: the pixel content of the current live images could not be opened in this session, so colour and style are inferred from the source prompt files, not from the rendered images.

**Path discrepancy to resolve before upload.** On the live homepage, four departments load images from a flat folder instead of a per-department folder: `/images/categories/aly00102-beauty-department-banner.webp` (Beauty), the same pattern for Health & Wellness, Home, Furniture & Kitchen, and Luggage & Travel. The other departments use `/images/categories/<department-slug>/...`. `save_path` in the CSV uses the per-department folder everywhere (as in the source xlsx). For the four flat departments the column `live_site_path_observed` holds the flat path. Save to `save_path`, and tell the site owner which layout the site should use.

## 4. Asset types, sizes and layout rules

| asset_type | Role | Pixels | Ratio | Priority | Layout rule (already written into each prompt) |
|---|---|---|---|---|---|
| department_card | standard | 1200x900 | 4:3 | P1 | Subjects centred-right, 10% safe margin, soft falloff bottom-left for a caption |
| department_banner | banner | 2400x800 | 3:1 | P1 | Subjects in right 55%, left 40% clean space for headline and button, 6% safe margin |
| category_card | standard | 1200x900 | 4:3 | P1 | Same as department_card |
| category_banner | banner | 2400x600 | 4:1 | P2 | Subjects in right third, left two thirds clean for a page title, nothing important in top or bottom 15% |
| subcategory_thumb | standard | 800x800 | 1:1 | P1 | Subject fills about 70%, even margin, must read in a small circular crop |
| subcategory_banner | banner | 2400x600 | 4:1 | P3 | Same as category_banner |

New asset types versus the source files: `department_card` (departments previously had only a banner) and `subcategory_banner` (subcategories previously had only a thumbnail). Filenames follow the existing pattern, for example `aly00001-electronics-department-card.webp` and `aly00003-smartphones-feature-phones-subcategory-banner.webp`. Existing asset types keep their original filenames, so new renders replace the old files in place.

Output format: WebP at the exact pixel size above, saved to `save_path`.

## 5. Execution procedure

1. Load the CSV. Process rows in `render_order`. Rows are grouped in batches of up to 30 by `batch_id` (for example `electronics-01`), so you can render one batch at a time.
2. For each row, send `prompt` as the positive prompt and `negative_prompt` as the negative prompt at `width` x `height`. If your image model has no negative-prompt field, append "Avoid: " plus the negative text to the prompt.
3. Render one image. Save it as WebP to `save_path` (filename is in `filename`).
4. Run the quality check in section 8. If it fails, re-render the same row with a new random seed. Never edit the prompt to fix a failure without recording the change.
5. After each batch, write a short log: rows rendered, rows re-rendered and why. After the final batch, confirm that 902 files exist and every filename in the CSV is present.
6. Do not reuse a seed across rows. Do not copy, crop or recolour one image to make another.

## 6. Strict visual rules

### 6.1 Uniqueness (100%)
Every prompt is different from every other prompt in all of these variables, and the CSV proves it:

- Backdrop colour: 902 different hex values (`backdrop_hex`), none repeated.
- Accent colour: 902 different hex values (`accent_hex`), none repeated and none equal to a backdrop colour. The palette is therefore unique per image.
- Clothing: every person's top colour is unique across the whole package, bottoms are unique colour and garment pairs, and every sock style and colour pair is unique.
- Person identity (age range, skin tone, hair) is unique per person across the package.
- Lighting setup, direction and colour temperature: unique combination per image.
- Camera angle, lens, aperture and framing distance: unique combination per image.
- Wall or backdrop treatment plus surface material: unique combination per image.
- Props: unique pair per image within each department. Scene and activity: unique combination within each department.

When rendering, keep the images genuinely different. Do not let the model collapse similar prompts into the same composition. Re-render if two images in a batch look alike.

### 6.2 Socks rule
- Applies to every girl, woman and lady in a prompt. Boys and men have no sock requirement.
- **Girls: socks in 100% of prompts.** All 25 prompts that include a girl have `socks_status = applied`, and the socks are visible.
- **Women and ladies (no girl in the image): socks in 90% of prompts.** Of the 327 non-water prompts with a woman and no girl, **294 (89.9%) include socks** (`applied`) and 33 do not (`skipped_10pct`). If a woman and a girl appear together, both wear socks.
- Do not add socks to a `skipped_10pct` row and do not remove them from an `applied` row.
- Socks prompts say "Frame the whole figure down to the feet" and describe the sock style and colour, so the socks must be clearly visible. If the socks are hidden, cropped out or replaced by bare feet, the image fails.
- This full-figure framing is the "unless stated" exception to the standing partial-crop rule.

### 6.3 Water exception
- Prompts set in water-related places (swimming and pool, fishing and boating, pools and water play, bath and shower, towels and bath linen, spa-style bathing) never include socks. These are the 15 rows marked `water_exempt`. The woman is barefoot or in bath wear. If socks appear in a `water_exempt` image, it fails.
- No children are depicted in any water, bath or pool node.

### 6.4 People, children and sensitive products
- People are fictional, with natural skin texture and candid relaxed expressions.
- **Children are included.** 42 prompts (`includes_child = yes`) show a girl or boy aged about 5 to 12, alone, with a sibling, or with a parent. They appear only in nodes where children belong: Girls' & Boys' Clothing, Kids' Shoes, Toys & Games, Little Rooms, Costumes & Celebration Wear, Party Favors, Family & Long-Haul Travel, and kids' bikes, scooters and ride-ons. All other nodes show adults only.
- Children are always shown in everyday, modest, age-appropriate clothing, in wholesome, product-focused scenes: trying clothes, playing, reading, sitting with a toy. Never posed suggestively. A child image that looks glamorised, revealing or adult-styled fails the quality check and must be re-rendered.
- Girls wear socks (6.2). Boys do not.
- Nodes for swimwear, activewear and intimates, underwear and sleepwear, sexual wellness and family planning, and feminine and menstrual care are product-only still lifes with no people at all, adults or children.
- `human_mode` values: `person` (one or two people), `hands` (adult hands and forearms only, gender not shown, so no socks question arises), `none` (products only). `people` gives the exact cast, for example "1 girl", "1 woman + 1 girl" or "1 man + 1 boy".

### 6.4a Unbranded products
No logos, brand names, readable print, price tags, badges, watermarks or text anywhere. Screens are dark or plain.

## 7. House style preserved from the source files

Every prompt ends with the same style block (people prompts add a people sentence: adults only for adult prompts, a children-safety sentence for prompts with a child):

> Bright high-key commercial e-commerce photography with even exposure, true-to-life colour, crisp focus, gentle highlights and soft contact shadows under each product. Photorealistic, not an illustration or 3D render. Unbranded products with plain screens and no readable print. No text, no logos, no brand names, no watermark, no price tags or badges.

Kept from the source set: bright high-key commercial e-commerce photography, a coloured seamless backdrop or wall in each image, soft diffused light with gentle shadows, photorealistic output, unbranded products, no text or logos, people shown in partial crops unless full-figure framing is stated, the safe-zone layout rules per asset type, the three negative-prompt profiles, the filename pattern, `save_path` folders, `target_url_path`, node IDs and the alt-text pattern.

Changed on purpose: the single shared backdrop colour per category was replaced by a unique backdrop and accent colour per image (required by the uniqueness rule), and the lighting, camera and scene wording is new for every row.

## 8. Quality check for every rendered image

Pass only if all of these are true.

1. Exact size and ratio from the CSV.
2. No text, letters, numbers, logos, brand marks or price badges anywhere.
3. The lead product (`lead_product`) is recognisable and sharp. Other listed products appear plausibly.
4. Layout zone respected: the left area is empty and calm on banners, subjects are in the right 55% (3:1) or right third (4:1), and a thumbnail subject fills about 70% of the square.
5. Background colour matches `backdrop_hex` closely, and the accent colour from `accent_hex` is present but limited.
6. People match `human_mode` and `people`: the right cast (a child only when `includes_child = yes`), natural skin, correct hands, no duplicated or fused limbs, no uncanny faces. Children must look natural, modest and age-appropriate.
7. Sock status matches `socks_status` (section 6.2 and 6.3).
8. Soft, even, high-key light with no harsh shadows or blown highlights.
9. Does not closely resemble any other image in the package.

## 9. Negative prompts (already in the CSV `negative_prompt` column)

Profile A, products only (`human_mode = none`):

> text, letters, numbers, words, watermark, logos, brand names, trademarks, readable packaging print, price tags, discount badges, stickers, UI elements, borders, frames, collage grid, duplicated or fused products, warped geometry, melted shapes, blurry, noisy, oversaturated, harsh flash, cluttered background, cartoon, illustration, plastic CGI look, over-smoothed or airbrushed skin, uncanny smile, staring at camera, perfectly symmetrical face, mannequin, extra fingers, fused or deformed hands, extra limbs, celebrity likeness, stock-photo clichés, people, faces, hands, children, minors, nudity, text overlay

Profile B, hands only (`human_mode = hands`):

> text, letters, numbers, words, watermark, logos, brand names, trademarks, readable packaging print, price tags, discount badges, stickers, UI elements, borders, frames, collage grid, duplicated or fused products, warped geometry, melted shapes, blurry, noisy, oversaturated, harsh flash, cluttered background, cartoon, illustration, plastic CGI look, over-smoothed or airbrushed skin, uncanny smile, staring at camera, perfectly symmetrical face, mannequin, extra fingers, fused or deformed hands, extra limbs, celebrity likeness, stock-photo clichés, visible face, children, minors, nudity, text overlay

Profile C, adults (`human_mode = person`, `includes_child = no`): the source people profile plus "children, minors, nudity, text overlay".

> text, letters, numbers, words, watermark, logos, brand names, trademarks, readable packaging print, price tags, discount badges, stickers, UI elements, borders, frames, collage grid, duplicated or fused products, warped geometry, melted shapes, blurry, noisy, oversaturated, harsh flash, cluttered background, cartoon, illustration, plastic CGI look, over-smoothed or airbrushed skin, uncanny smile, staring at camera, perfectly symmetrical face, mannequin, extra fingers, fused or deformed hands, extra limbs, celebrity likeness, stock-photo clichés, children, minors, nudity, text overlay

Profile D, includes a child (`includes_child = yes`): the source people profile plus "nudity, sexualised, revealing clothing, glamour posing". It does not contain "children" or "minors".

> text, letters, numbers, words, watermark, logos, brand names, trademarks, readable packaging print, price tags, discount badges, stickers, UI elements, borders, frames, collage grid, duplicated or fused products, warped geometry, melted shapes, blurry, noisy, oversaturated, harsh flash, cluttered background, cartoon, illustration, plastic CGI look, over-smoothed or airbrushed skin, uncanny smile, staring at camera, perfectly symmetrical face, mannequin, extra fingers, fused or deformed hands, extra limbs, celebrity likeness, stock-photo clichés, nudity, sexualised, revealing clothing, glamour posing

For `socks_status = applied`, Profiles C and D also end with: "missing socks, bare feet".

## 10. CSV column dictionary

| Column | Meaning |
|---|---|
| asset_id | `<node_id>-<asset_type>`, unique per row |
| node_id, level, node_type | Taxonomy node. Level 1 department, 2 category, 3 subcategory |
| department_name, department_slug, category_name, subcategory_name, full_path | Taxonomy names, full path uses " > " |
| asset_type, image_role | One of the six asset types, and `standard` or `banner` |
| priority | P1, P2 or P3 render priority |
| width, height, aspect_ratio | Output size. `aspect_ratio` is text (see section 11) |
| human_mode, people, includes_child | `person`, `hands` or `none`; the exact cast such as "1 woman + 1 girl"; `yes` when a child appears |
| socks_status | `applied`, `skipped_10pct`, `water_exempt` or `n/a_no_female` |
| backdrop_name, backdrop_hex, accent_name, accent_hex | Unique palette per image |
| filename, save_path, target_url_path | Output file name, folder path, site page the image belongs to |
| live_site_path_observed | Flat path seen on the live homepage for Beauty, Health, Home and Luggage & Travel (blank elsewhere) |
| subject_examples, lead_product | Products for the node, and the hero product of this image |
| prompt, negative_prompt, alt_text | Render prompt, negative prompt, and alt text for the site |
| uniqueness_sig | Hash of palette plus prompt, used to prove no duplicates |
| batch_id, render_order | Batch grouping (max 30 rows) and global order |

## 11. Source-file findings and decisions

- The zip (15 department CSVs, per-department batch text files and a backdrop colour map) and the xlsx hold the same taxonomy: 554 assets over 451 nodes, identical node IDs, paths and filenames.
- The two sources use different style families. The zip uses bright high-key e-commerce photography with a pastel seamless backdrop and adults in partial crops. The xlsx uses a warmer editorial lifestyle look with an ivory, ink and single-accent palette. This package follows the zip style, because it is the one named "final", has a backdrop colour map and carries the people rules. If you prefer the xlsx style, only the style block and backdrop wording need to change.
- In the xlsx the `aspect_ratio` column was damaged by Excel (values such as 3:1 became clock times). The CSV stores ratios as text.
- No source file contained a socks rule, so it is new in this package.
- The source files showed only adults and kept children's products as product-only flat-lays. Per the latest instruction, children now appear in child-relevant nodes (section 6.4), girls always wear socks and boys do not.
- The xlsx lists a "none" human mode for the Electronics department banner while 14 other department banners show people. Human mode is decided fresh per row here.

## 12. Verification results

- Rows: 902 across 451 nodes and 15 departments.
- Duplicate prompts: 0. Duplicate backdrop hex: 0. Duplicate accent hex: 0. Duplicate filenames: 0.
- Human modes: 550 person, 46 hands only, 306 products only.
- Socks, women and ladies (no girl in the image): 294 of 327 non-water prompts (89.9%). Socks, girls: 25 of 25 prompts (100%).
- Prompts with a child: 42. Children in water, bath, beauty, health, swim, underwear or sexual-wellness nodes: 0. Boy-only prompts with socks: 0.
- Water-exempt prompts containing socks: 0. Skipped-sock prompts containing socks: 0.
- Product-only nodes (swim, intimates, underwear, sexual wellness, menstrual care) containing people: 0.
- Prompt length: 1175 to 2106 characters.
- Not tested: no images were rendered in this session, so visual results are unchecked until the rendering agent runs the quality check.

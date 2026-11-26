# KENHAO 67W 3-Port Car Charger — image pack

Five files, gathered 2026-11-26 for ASIN **B0CRY1MG68** (the listing this
catalogue entry cites). Everything here is a **reference copy** — see
*Provenance* below before any of it goes live.

Four of the five are installed in the site's own static tree (they ship with the
repo, so no upload step is needed on any host); the fifth stays here as a
reference only.

| File | Installed at | Pixels | What it shows |
|---|---|---|---|
| `01-main-black.jpg` | `/images/products/kenhao-67w-3-port-car-charger/kenhao-67w-car-charger-front-500.jpg` | 500×500 | Front 3/4, both USB-C (PD) and the USB-A (QC) with the blue ring lit; white background — used as the 500px thumbnail |
| `02-side-black.jpg` | `…/kenhao-67w-car-charger-side.jpg` | 1500×1152 | Side view, knurled grip and 12 V plug body; white background |
| `03-angle-black.jpg` | `…/kenhao-67w-car-charger-angle.jpg` | 2000×2000 | Alternate 3/4 angle, full port array — **the current primary image** |
| `04-spec-graphic.jpg` | `…/kenhao-67w-car-charger-ports.jpg` | 2000×2500 | Seller infographic: "3 in 1 Fast Car Charger", 67W, Type-C×2, USB-A×1 |
| `05-silver-other-asin.jpg` | *not installed* | 2000×2000 | The **silver** finish — a **different ASIN** (B0CS3KH29B). Kept so nobody re-downloads it by mistake; never shown on this product. |

The product record now carries: primary `…/kenhao-67w-car-charger-angle.jpg`,
gallery `[…-side.jpg, …-ports.jpg]`, thumbnail `…-front-500.jpg`, and an alt
text describing the frame rather than repeating a claim.

## Suggested alt text (paste into the product's `image_alt` / per-image alt)

```
01  KENHAO 67W car charger seen from the front, with two USB-C ports marked PD and one USB-A port marked QC, ringed by a blue light.
02  Side view of the KENHAO 67W car charger showing the knurled grip and the 12 V cigarette-lighter plug.
03  Three-quarter view of the KENHAO 67W car charger with all three ports visible.
04  KENHAO listing graphic showing 67W total output, two USB-C ports and one USB-A port.
```

Alt text describes what is in the frame. It never restates a claim — "67 W" is
in the file name only because that is what the listing calls it, and the
catalogue's own copy already carries the 67 W ↔ 3 A @ 12 V conflict.

## Captions (optional, one line under the image)

```
01  Two USB-C and one USB-A on a single 12 V plug.
02  Knurled body — the part you grip to pull it out of the socket.
03  All three ports share one 67 W budget.
04  Port layout as the listing presents it.
```

## Provenance — read before publishing

The admin's image-provenance rule accepts exactly three sources, and an empty
source renders a red **UNVERIFIED** banner in the editor:

| Source | Applies here? |
|---|---|
| `owner-photographed` | Only if **you** shot the unit you hold. |
| `owner-generated` | Only for artwork you generated (not these files). |
| `supplier-permissioned` | The honest one for these files **if** your permission covers them — e.g. as an Amazon Associate using listing images to promote the listing. Record it only when that is actually true. |

These five files are the seller's/listing's images, not ours. Publishing them
without permission is a rights problem, and marking them anything other than
`supplier-permissioned` is a truth problem the editor is built to catch.

## Where they came from

| File | Source page |
|---|---|
| `01`, `03`, `04` | `amazon.com/.../dp/B0CRY1MG68` (this listing) and `manuals.plus/asin/B0CRY1MG68` |
| `02` | an eBay listing of the same black unit |
| `05` | `amazon.com/clp/B0CS3KH29B` — different ASIN, silver finish |

## Installing them on the host

Nothing to install: the four publication files live in `public/images/products/
kenhao-67w-3-port-car-charger/`, so they are part of the build and are served
from `/images/products/…` by any deployment of this repo. That is deliberate —
a path under `uploads/` is gitignored runtime media, and a seed that pointed at
it would show broken images on every fresh host.

The product row (and the shipped seed snapshot) already reference those paths.
To swap in your own photography later: **Admin → Media → Upload**, then replace
the Primary image / Gallery fields with the new `/api/uploads/<filename>` URLs
and record the provenance.

Sizes: 24 KB – 291 KB each, all JPEG. Nothing was re-encoded, cropped or
resized — these are byte-for-byte what the source served.

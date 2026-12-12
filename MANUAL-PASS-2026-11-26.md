# The ten-minute pass — the three things a sandbox cannot see

Written 2026-11-26. These are the only items in the autocomplete brief that are
still open, and every one of them needs a person with a browser. What follows is
the exact script, with the exact words a screen reader should say, so the pass is
mechanical rather than exploratory. Tick as you go; anything that does not match
is a bug worth reporting.

Why you and not the agent: this environment has no browser and no root. A real
Chromium was obtained and launched from the `@sparticuz/chromium` npm tarball, but
it needs `libnspr4` / `libnss3` / `libnssutil3`, `apt-get` is forbidden to uid
1001, and only github / npm / pypi are reachable. So no screenshots, and no NVDA
or VoiceOver. Everything that *can* be proven without eyes or ears is proven by
1497 automated assertions; these three are what is left.

---

## A. Screen reader — 5 minutes, one browser

Run against the preview (`npx next start -p 3114`) at desktop width, in Chrome +
NVDA (Windows) or Safari + VoiceOver (macOS). The expected wording below comes
from the component source, not from memory.

| # | Do this | You should hear | Tick |
|---|---|---|---|
| 1 | Tab until the header search field has focus | **"Search products, brands and guides, edit, combobox, autocomplete list"**, followed by the hint: *"Suggestions update as you type. Use the up and down arrows to review them, Enter to choose, Escape to close."* | ☐ |
| 2 | Type `m` | The panel opens and the live region says **"8 suggestions for m"** (the number is whatever the list holds; what matters is that a count is spoken *once*, not per keystroke) | ☐ |
| 3 | Press Down twice | The highlight moves without the focus leaving the field, and each stop is read out, e.g. **"Muji Aroma Diffuser, Muji"** — label first, then the small type tag. No silent steps. | ☐ |
| 4 | Press Escape | The panel closes, the text stays, and nothing is read out that suggests the page changed. | ☐ |
| 5 | Type `samung` | You should hear the correction offer as part of the panel: **"Did you mean Samsung?"** — a button you can reach with the arrow keys. | ☐ |
| 6 | Type `zzzzzz` | **"No matches for zzzzzz. Press Enter to search."** — and the panel shows that message *above* the "search this" row rather than one cryptic row. | ☐ |
| 7 | Press Enter | The browser goes to `/search?q=zzzzzz`. | ☐ |
| 8 | Open the landmark list (NVDA: `D`; VoiceOver: rotor → Landmarks) | Exactly **one** "search" landmark, named **"Site search"**. The mobile row is `display:none` and must not appear. On a phone width, the same, named **"Site search (mobile)"**. | ☐ |

Notes for judging, not ticking:
- Order can differ slightly between NVDA and VoiceOver; a name *and* the hint must both be present. Silence at step 3, or a count read on every keystroke at step 2, are the two failures that matter.
- Colour contrast is the one thing this script does not cover: the type tags are `#767676` on white (≈4.6:1, passes AA for normal text) and the placeholder `#6b6b6b` on white (≈5.3:1). If either looks washed out on your display, say so — that is a design call, not a defect I can measure from here.

## B. Breakpoints — 5 minutes, one browser

Resize (not device-emulate — real resizing catches more) and at each width check
the four things that break autocompletes: **overflow, clipping, the popup's
alignment to the field, and the list's height**.

| Width | What must be true |
|---|---|
| **320** | No horizontal scrollbar anywhere on the page. The panel is exactly as wide as the field, its left edge flush with the field's. A long name ("Muji Stainless Steel Vacuum Insulated Travel Tumbler…") wraps to a second line and never pushes the panel wider. Rows are ≥44 px tall, so they are comfortable to tap. |
| **375** | Same. The panel must not be hidden behind the sticky header, and the first row must sit fully on screen with the keyboard closed. |
| **768** | The switch from the mobile row to the desktop row happens at 640 px (`sm`): exactly one search field is visible here, and it is the desktop one, still full width within its column. |
| **1024** | The field no longer stretches the whole header; the panel stays anchored under it, not under the logo or the cart. |
| **1440** | Same, plus the panel does not float wider than the field and its shadow does not clip at the container edge. |

If something fails, the two numbers that make it fixable are the width and the
element: "at 320, the panel is 12 px wider than the field" is a bug report;
"looks off on mobile" is not.

## C. The live host — 2 minutes, no browser

After the branch is deployed, three URLs answer everything:

| Check | Expected |
|---|---|
| `https://alayainsider.com/api/search/suggest?q=m` | JSON with a `comparisons` key present in the index payload, and category suggestions. |
| `https://alayainsider.com/api/search/suggest?q=beoplay` | If the catalogue is still empty: one "search this" row. If products exist: real rows. |
| `https://alayainsider.com/products` | This is the honest canary. **Empty catalogue ⇒ empty page.** The dropdown cannot invent products that the database does not have. |

---

## What "done" looks like

All three sections ticked, with the live host still showing an empty catalogue:
the autocomplete is complete and the remaining emptiness is a data condition on
the host — `data/alaya.db` is gitignored, so a deploy that starts from a clean
checkout recreates it empty, restoring the 491-category taxonomy from the tracked
CSV while the demo products stay off in production.

The Supabase project connected on 2026-11-26 (`Alayainsider`, ap-south-1) is
**empty**: it contains no `public` tables at all — only Supabase's own `auth`,
`storage`, `realtime` and `vault` schemas. The application has no Supabase
dependency (`better-sqlite3` is the only data layer), so connecting it neither
supplies products nor changes any of the three sections above. It becomes useful
the day the catalogue is meant to live in Postgres; that is an architecture
decision, not a checkbox.

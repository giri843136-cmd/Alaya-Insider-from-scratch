# Importing a whole feed from a link

You asked two things: *"can i upload this file"* and *"complete it, make sure
it's perfect for publishing"*.

**You cannot upload it.** The import panel takes 2 MB and 5,000 rows per
submission; the publish-ready feed is 188 MB and 56,769 rows — about 94
submissions even at the byte cap. That ceiling is not a setting: the panel
parses the whole file in one web request, so the limit is there to stop the host
running out of memory, not to be raised.

So the file gets in one of two ways, both of which handle the whole thing.

---

## 1. The link box (no terminal)

Admin → Import → **"Import a whole feed from a link"**.

Paste the CSV's link — the same Google Drive link works, shared as *Anyone with
the link* — press **Check the link**, then **Import**.

- The **server** downloads the file. Nothing is uploaded from your browser, so
  the 2 MB box is not involved.
- Each press imports a slice and shows the row it reached. Press **Continue
  import** to carry on. The resume point is stored in the database, so closing
  the laptop loses nothing.
- A Drive link that needs the "download anyway" step is followed automatically.
- A link that returns a web page (the usual "no access" page) is refused with
  that sentence, rather than being parsed as products.

## 2. The command

```bash
npm run import:feed data/imports/tatacliq-feed-01-full/PUBLISH-READY.csv --yes
```

Same engine, same rules, no browser. Resumable, idempotent.

---

## Both paths run the same code

The row loop lives in `src/lib/feed-import.ts` and is called by the CLI and by
the link endpoint. The panel's upload box keeps its own route because its
contract — "a file the browser just uploaded" — is genuinely different.

---

## "Perfect for publishing" is checked, not assumed

Importing a row and the row appearing on the site are two different things, and
the gap is exactly where a 56,000-product import goes wrong. Every run now
reports a **publication verdict**, produced by the site's own publish gate
(`validateProductPublish`) rather than a second opinion:

- **Drafts stay drafts.** If the file says `draft`, the run says so plainly:
  imported, but not visible. The publish-ready feed is built this way on
  purpose — nothing goes live without you asking.
- **Published rows that would be refused are counted, by reason.**

Example verdicts, from runs against real files:

```
DRAFT file:     created=5 refused=0
                every row is a DRAFT — imported, but not visible on the site

PUBLISHED file: created=5 refused=0
                Publication: 5 of 5 rows the file marks "published" pass the gate

Blank copy:     refused: "Cannot publish: Why We Recommend It is required;
                SEO title is required"
```

That last one is the important one: a row can be legally imported and still not
be publishable, and the refusal says which cell to fix.

---

## What is still true, honestly

- **One photo per product.** The feed carries one image per row; the gallery is
  empty rather than padded with invented URLs.
- **The publish-ready file is `status=ready`/`draft`**, so re-importing it does
  not put anything live by itself. Set `status` to `published` in the file, or
  publish from the admin once the verdict shows the rows are accepted.
- **Image intake is the slow part.** Each row's photo is downloaded and stored;
  rows whose image cannot be fetched are refused rather than imported imageless.

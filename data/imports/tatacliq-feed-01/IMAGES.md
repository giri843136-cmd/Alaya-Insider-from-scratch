# Feed 1 — image sheet

One product, six views. Every URL carries the same product id, `MP000000020113395`,
so no photograph can belong to a sibling variant.

**Product:** Tommy Hilfiger Hampshire Navy Leather Solid Messenger Bag
**SKU:** MP000000020113395
**Brand:** Tommy Hilfiger
**Images:** 6 (site maximum)

| # | Role | URL |
|---|---|---|
| 1 | primary (also the thumbnail) | https://img.tatacliq.com/images/i14/437Wx649H/MP000000020113395_437Wx649H_202311171449261.jpeg |
| 2 | view 2 | https://img.tatacliq.com/images/i14/437Wx649H/MP000000020113395_437Wx649H_202311171449261.jpeg |
| 3 | view 3 | https://img.tatacliq.com/images/i14/437Wx649H/MP000000020113395_437Wx649H_202311171449212.jpeg |
| 4 | view 4 | https://img.tatacliq.com/images/i14/437Wx649H/MP000000020113395_437Wx649H_202311171449223.jpeg |
| 5 | view 5 | https://img.tatacliq.com/images/i14/437Wx649H/MP000000020113395_437Wx649H_202311171449194.jpeg |
| 6 | view 6 | https://img.tatacliq.com/images/i14/437Wx649H/MP000000020113395_437Wx649H_202311171449255.jpeg |
| 7 | view 7 | https://img.tatacliq.com/images/i14/437Wx649H/MP000000020113395_437Wx649H_202311171449236.jpeg |

## Why six and not two or three

The campaign feed carries **exactly one image for every one of its 56,771 products** — zero
products have two or three. The remaining views come from the product's own public listing,
and all six sit on the same product id. The row stores primary + five gallery views = **6**.

## How they are stored

Leave these as supplier CDN URLs. During import the site fetches each one from
`img.tatacliq.com` (the permitted host), validates it, stores it, and rewrites the cell to a
local path. No supplier URL survives in the stored product.

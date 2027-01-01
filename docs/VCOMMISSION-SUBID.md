# vCommission product sub-ID

**State: implemented, off by default.** With the flag unset, stored vCommission links render exactly as before.

## What was wrong
`withAffiliateTracking` added product attribution for Admitad and repaired Amazon tags, but returned vCommission
links untouched. vCommission could therefore credit the account (`pub_id`) without saying which product earned it.
A missing sub-ID does not by itself mean a commission was lost.

## What the flag does
`NEXT_PUBLIC_VCOMMISSION_SUBID=p1` appends `&p1=<id>` to links shaped exactly
`https://track.vcommission.com/click?campaign_id=…&pub_id=…&url=…`.

- `id` is `publicFunnelId(slug)`, the id GA4 already receives as `funnel_item_id`. At most 77 characters, `a-z 0-9 -`, no personal data.
- Any other shape, existing sub-ID, signature, extra or duplicate key is left as stored.
- The value is appended, so the encoded retailer URL is byte-identical. Nothing is written to the database.
- It covers every caller of `withAffiliateTracking`: product panel, comparison pages, `/go/<slug>`, the admin link scan,
  and now the agent Markdown view, which previously printed the raw stored link.
- The commission statement import accepts the sub-ID as well as the exact slug.

## Before turning it on
Trackier's public examples use `click?campaign_id=…&pub_id=…&p1={your-transaction-id}&source={sub-aff-id}`.
That is platform documentation, not vCommission's own rule. Ask the vCommission account manager:
1. Is `p1` the right field for a product ID on campaigns 10240 and 10364, and does it appear in conversion reports?
2. Is there a length or character limit below 77?
3. Product feed links carry `cid=sm:dpa:facebook:remarketing:20261124` inside the Tata CLiQ URL. Does it affect
   attribution, and may publishers remove it? **This change does not touch that tag.**

## Turn on, verify, reverse
1. Set the variable in hPanel, then rebuild. `NEXT_PUBLIC_` values are fixed at build time.
2. Check one Tata CLiQ and one AJIO product page for `&p1=` in the button link.
3. Make one ordinary manual click and find the id in the vCommission click report. Do not automate clicks.
4. To reverse, clear the variable and rebuild. No data needs restoring.

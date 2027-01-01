# vCommission product sub-ID and Tata CLiQ tag

**State: implemented, both settings off by default.** With nothing set, stored links render exactly as before.

## Checked in the publisher panel on 2 January 2027 (read-only)
- Campaigns 10240 (Tata CLiQ) and 10364 (AJIO) are Active for publisher 134252. India only.
- The link builder offers P1 to P4 and Source. The panel's SubID Report groups by `source`.
- 1 December to 2 January: 10 clicks, 0 conversions, all with an empty source.
- Tata CLiQ pays 4.2%. Fine jewellery pays 0%. Cookie 7 days. Sales are tracked in Tata CLiQ's own CRM.
- AJIO pays 5.6% for new customers and 4.2% for repeat. Fine and silver jewellery pays 0%. Cookie 24 hours.
- Tata CLiQ terms: email promotion, Meta ads and Google ads are not allowed. A sale may be credited elsewhere, and not
  validated, when its source UTM belongs to another affiliate or channel.

## Settings
`NEXT_PUBLIC_VCOMMISSION_SUBID=source` appends `&source=<id>`. `p1` is also accepted.
`NEXT_PUBLIC_TATACLIQ_DROP_FACEBOOK_CID=1` removes `?cid=sm:dpa:facebook:remarketing:<date>` from campaign 10240 links.

- `id` is `publicFunnelId(slug)`, the id GA4 receives as `funnel_item_id`. At most 77 characters, `a-z 0-9 -`, no personal data.
- Only `https://track.vcommission.com/click?campaign_id=…&pub_id=…&url=…` is touched. Any extra, duplicate, signed or
  existing sub-ID parameter leaves the link as stored. Nothing is written to the database.
- Applies to the product panel, comparison pages, `/go/<slug>`, the admin link scan and the agent Markdown view.
- The commission statement import accepts the sub-ID as well as the exact slug.

## Ask vCommission first
1. May a product ID be sent in `source`, or is it reserved for sub-affiliates? Any length limit below 77?
2. Supplier feed links carry Tata CLiQ's Facebook remarketing `cid`. Does it stop sales being validated, and may
   publishers remove it? The terms mention UTM, not `cid`, so the effect is likely but not proven.

## Turn on, verify, reverse
1. Set the variable in hPanel, then rebuild.
2. Check one Tata CLiQ and one AJIO product button.
3. Make one ordinary manual click and find the id in the SubID Report. Do not automate clicks.
4. To reverse, clear the variable and rebuild. No data needs restoring.

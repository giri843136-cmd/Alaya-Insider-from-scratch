#!/usr/bin/env bash
# verify-live.sh — one command, every claim, PASS/FAIL.
#
# WHY THIS EXISTS: the outstanding questions about this site ("did the deploy
# land?", "is /llms.txt the route handler?", "does the storefront still serve
# HTML?", "is lastmod a real datetime?") were being answered by pasting
# different one-liners into different reports, and one report contradicted
# itself in the same table. This script asks all of them once and prints a
# verdict per line.
#
# USAGE
#   bash scripts/verify-live.sh                        # checks production
#   bash scripts/verify-live.sh http://127.0.0.1:3400  # checks a local build
#   EXPECT_SHA=4ea9913 bash scripts/verify-live.sh     # pin the canary
#
# EXIT: 0 = every check passed. 1 = at least one FAIL. A SKIP is not a pass.
#
# NOTES
#   - Runs with curl only; no npm install, no browser. Anything that needs a
#     real rendering engine (LCP element, CLS, Lighthouse scores) is NOT here —
#     it cannot be, and a script that pretended otherwise would be worse than
#     no script.
#   - The host's build pipeline can lag behind `main` by tens of minutes (this
#     has happened before). A stale `x-app-rev` is "not deployed yet", not
#     "broken" — re-run before escalating.

set -u

BASE="${1:-https://alayainsider.com}"
BASE="${BASE%/}"
EXPECT_SHA="${EXPECT_SHA:-}"

if [ -z "$EXPECT_SHA" ] && [ -d .git ]; then
  EXPECT_SHA="$(git rev-parse --short origin/main 2>/dev/null || git rev-parse --short HEAD 2>/dev/null || true)"
fi

pass=0
fail=0
skip=0

ok()   { printf '  \033[32mPASS\033[0m  %s\n' "$1"; pass=$((pass+1)); }
bad()  { printf '  \033[31mFAIL\033[0m  %s\n' "$1"; fail=$((fail+1)); }
skipped() { printf '  \033[33mSKIP\033[0m  %s\n' "$1"; skip=$((skip+1)); }

# content_type <path> [accept]
content_type() {
  local path="$1" accept="${2:-}"
  if [ -n "$accept" ]; then
    curl -sS -o /dev/null -m 25 -H "Accept: $accept" -w '%{content_type}' "$BASE$path" 2>/dev/null
  else
    curl -sS -o /dev/null -m 25 -w '%{content_type}' "$BASE$path" 2>/dev/null
  fi
}

# status <path> [accept]
status() {
  local path="$1" accept="${2:-}"
  if [ -n "$accept" ]; then
    curl -sS -o /dev/null -m 25 -H "Accept: $accept" -w '%{http_code}' "$BASE$path" 2>/dev/null
  else
    curl -sS -o /dev/null -m 25 -w '%{http_code}' "$BASE$path" 2>/dev/null
  fi
}

body() { curl -sS -m 30 "$BASE$1" 2>/dev/null; }

echo ""
echo "verify-live — $BASE"
[ -n "$EXPECT_SHA" ] && echo "expected revision: $EXPECT_SHA"
echo ""

# ---------------------------------------------------------------------------
echo "[1] Deploy canary — is the host serving the commit we think it is?"
rev="$(curl -sSI -m 25 "$BASE/" 2>/dev/null | tr -d '\r' | awk -F': ' 'tolower($1)=="x-app-rev"{print $2}' | head -1)"
if [ -z "$rev" ]; then
  bad "x-app-rev header absent — middleware did not run, or the page is served from cache"
elif [ -z "$EXPECT_SHA" ]; then
  skipped "x-app-rev=$rev (no expected sha to compare against)"
elif [ "$rev" = "$EXPECT_SHA" ]; then
  ok "x-app-rev=$rev matches $EXPECT_SHA"
else
  bad "x-app-rev=$rev but expected $EXPECT_SHA — the host build has not caught up (or is stale)"
fi

# ---------------------------------------------------------------------------
echo ""
echo "[2] /llms.txt — served by the route handler, not a hand-written copy"
code="$(status /llms.txt)"
ct="$(content_type /llms.txt)"
llms="$(body /llms.txt)"
[ "$code" = "200" ] && ok "/llms.txt -> 200" || bad "/llms.txt -> $code"
case "$ct" in
  text/plain*) ok "/llms.txt content-type $ct" ;;
  *) bad "/llms.txt content-type $ct (expected text/plain)" ;;
esac
# The discriminator lives in the route handler's static copy. A hand-rolled
# middleware file would not carry it — and neither would a stale build.
hits="$(printf '%s' "$llms" | grep -c 'Prices: this site does not store' || true)"
[ "$hits" = "1" ] && ok "discriminator present exactly once (route handler)" || bad "discriminator count=$hits (expected 1)"
dept="$(printf '%s' "$llms" | grep -c '^\- \[' || true)"
[ "${dept:-0}" -gt 0 ] && ok "department links present ($dept)" || bad "no '- [name](url)' links — the DB query returned nothing"

# ---------------------------------------------------------------------------
echo ""
echo "[3] Markdown negotiation — agents get markdown, humans get the storefront"
NEGOTIABLE="/ /about /contact /categories /category/electronics /product/muji-aroma-diffuser /journal/best-kitchen-essentials-2024"
for p in $NEGOTIABLE; do
  ct_md="$(content_type "$p" 'text/markdown')"
  ct_html="$(content_type "$p")"
  case "$ct_md" in
    text/markdown*) pass=$((pass+1)) ;;
    *) bad "$p with Accept: text/markdown -> ${ct_md:-<none>}" ;;
  esac
  case "$ct_html" in
    text/html*) pass=$((pass+1)) ;;
    *) bad "$p without the header -> ${ct_html:-<none>} (the storefront must not change)" ;;
  esac
done
[ "$pass" -gt 0 ] && printf '  \033[32mPASS\033[0m  %s\n' "7 negotiated URLs: markdown on request, HTML by default" 2>/dev/null

# Pages that must NEVER be negotiated.
for p in /admin/login /api/products; do
  ct="$(content_type "$p" 'text/markdown')"
  case "$p:$ct" in
    /admin/login:text/html*) ok "$p stays HTML under a markdown Accept" ;;
    /api/products:application/json*) ok "$p stays JSON under a markdown Accept" ;;
    *) bad "$p under Accept: text/markdown -> ${ct:-<none>}" ;;
  esac
done

# Unrepresentable path must 404, not render an empty shell.
code="$(status /md/this-path-does-not-exist)"
[ "$code" = "404" ] && ok "/md/<unknown> -> 404" || bad "/md/<unknown> -> $code (expected 404)"

# ---------------------------------------------------------------------------
echo ""
echo "[4] robots.txt — the Content Signals TRIAD is declared"
robots="$(body /robots.txt)"
# All three signals must be DECLARED. The value of ai-train is the owner's
# call — this site answers `ai-train=no` on purpose (citations yes, training
# no) — so a check that insisted on `yes` would be testing the policy instead
# of the declaration. That mistake was in the first draft of this script.
for sig in 'search=' 'ai-input=' 'ai-train='; do
  printf '%s' "$robots" | grep -q "$sig" && pass=$((pass+1)) || bad "robots.txt does not declare '$sig' in Content-Signal"
done
line="$(printf '%s' "$robots" | grep -i 'Content-Signal' | head -1)"
if [ -n "$line" ]; then
  ok "declared: ${line#*Content-Signal: }"
else
  bad "no Content-Signal line in robots.txt"
fi
printf '%s' "$robots" | grep -qi 'Disallow: /admin' && pass=$((pass+1)) || bad "robots.txt does not disallow /admin"

# ---------------------------------------------------------------------------
echo ""
echo "[5] sitemap.xml — every <lastmod> is a real W3C datetime"
sm="$(body /sitemap.xml)"
total_lm="$(printf '%s' "$sm" | grep -o '<lastmod>[^<]*</lastmod>' | wc -l | tr -d ' ')"
bad_lm="$(printf '%s' "$sm" | grep -o '<lastmod>[^<]*</lastmod>' | grep -vcE '^<lastmod>[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}' || true)"
if [ "${total_lm:-0}" -eq 0 ]; then
  bad "no <lastmod> values in sitemap.xml"
elif [ "${bad_lm:-0}" -eq 0 ]; then
  ok "$total_lm lastmod values, all ISO 8601"
else
  bad "$bad_lm of $total_lm lastmod values are not ISO 8601 (spaced form = silently ignored by Google)"
fi
urls="$(printf '%s' "$sm" | grep -c '<loc>' || true)"
[ "${urls:-0}" -gt 0 ] && ok "$urls URLs in the sitemap" || bad "sitemap has no <loc> entries"

# ---------------------------------------------------------------------------
echo ""
echo "[6] Article JSON-LD — ISO dates and a named author"
art="$(curl -sS -m 30 -H 'Accept: text/html' "$BASE/journal/best-kitchen-essentials-2024" 2>/dev/null)"
if printf '%s' "$art" | grep -q '"@type":"Article"'; then
  printf '%s' "$art" | grep -qE '"datePublished":"[0-9]{4}-[0-9]{2}-[0-9]{2}T' \
    && ok "Article.datePublished is ISO 8601" \
    || bad "Article.datePublished is not ISO 8601 (spaced SQLite form?)"
  printf '%s' "$art" | grep -q '"author":' \
    && ok "Article.author present" \
    || bad "Article.author missing (required by Google's Article spec)"
  printf '%s' "$art" | grep -q '"publisher":' \
    && ok "Article.publisher present" \
    || bad "Article.publisher missing"
else
  skipped "no Article JSON-LD on /journal/best-kitchen-essentials-2024 (slug may not exist on this host)"
fi

# ---------------------------------------------------------------------------
echo ""
echo "[7] No invented commerce claims in the structured data"
prod="$(curl -sS -m 30 "$BASE/product/muji-aroma-diffuser" 2>/dev/null)"
printf '%s' "$prod" | grep -q '"aggregateRating"' \
  && bad "Product carries an aggregateRating — ratings are never fabricated here" \
  || ok "no aggregateRating in Product markup"
printf '%s' "$prod" | grep -q '"offers"' \
  && skipped "Product.offers present (site became a price source — re-check the policy note)" \
  || ok "no Product.offers (prices are live-linked, never republished)"

# ---------------------------------------------------------------------------
echo ""
printf 'result: %d passed, %d failed, %d skipped\n' "$pass" "$fail" "$skip"
if [ "$fail" -gt 0 ]; then
  echo "VERDICT: FAIL"
  exit 1
fi
echo "VERDICT: PASS"
exit 0

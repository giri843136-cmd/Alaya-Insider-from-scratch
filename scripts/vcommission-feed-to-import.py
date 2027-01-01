#!/usr/bin/env python3
"""
vCommission feed -> Alaya Insider import CSV, for the WHOLE feed.

The owner asked for every product in campaign 10240 (56,771 of them), not a
curated handful. This converts the whole file to the 62-column import contract.

Three things this script refuses to do, because the importer refuses them
anyway and a file that half-imports is worse than one that is honest:

  1. It never invents a rating. The feed carries no rating column, so every row
     says 0 / 0 rather than a plausible-looking number.
  2. It never invents a gallery. The feed has exactly ONE image per product —
     measured across all 56,771 — so each row carries its single photograph and
     an empty gallery. A second URL would be a photograph of nothing.
  3. It never writes MRP into previous_price. The site publishes no prices, so
     previous_price stays empty and current_price carries the selling price.

Category: the importer requires an EXISTING level-2 category name, so the
supplier's 177 Google categories are mapped onto this site's own taxonomy
(src/lib/taxonomy-v1.ts). A product whose category cannot be mapped is left
with an empty category and lands in the refusal report — it is not guessed.

Usage:
  python3 scripts/vcommission-feed-to-import.py <feed.csv> <out.csv> [--report out.json]
"""

from urllib.parse import parse_qs, urlsplit
import csv
import json
import os
import re
import sys
from collections import Counter, defaultdict

# --------------------------------------------------------------------------
# The site's own 62-column contract, in order. Copied from the header of
# data/imports/tatacliq-83/READY-TO-PUBLISH.csv, which the importer accepts.
# --------------------------------------------------------------------------
HEADER = [
    "name", "slug", "brand", "department", "category", "subcategory", "sku",
    "current_price", "previous_price", "currency", "rating", "review_count",
    "is_featured", "is_trending", "is_editors_pick", "status",
    "short_description", "why_we_recommend", "best_for", "benefits",
    "specifications", "pros", "cons", "buying_advice", "full_description",
    "test_period", "reviewer_name", "reviewer_date", "test_method", "verdict",
    "global_active", "global_affiliate_url", "global_affiliate_network",
    "global_tracking_id", "global_cta_label", "global_store_label",
    "us_affiliate_url", "india_active", "india_affiliate_url",
    "india_affiliate_network", "india_tracking_id", "india_cta_label",
    "india_store_label", "seo_title", "seo_description", "canonical_url",
    "focus_keyword", "primary_image", "image_source", "gallery_images",
    "thumbnail", "image_alt", "tags", "affiliate_url", "marketplace",
    "affiliate_network", "tracking_id", "cta_text", "india_asin", "us_asin",
    "asin", "sync_source",
]

# --------------------------------------------------------------------------
# Supplier category -> (department, category, subcategory).
# Every level-2 name and level-3 name below exists in src/lib/taxonomy-v1.ts.
# 'G' means "decide by gender", which is resolved in map_category().
# --------------------------------------------------------------------------
W, M, K = "Women", "Men", "Kids"
FASH = "Fashion & Apparel"

WOMENS_WEAR = (FASH, "Women's Wardrobe")
MENS_WEAR = (FASH, "Men's Wardrobe")
KIDS_WEAR = (FASH, "Girls' & Boys' Clothing")
FOOTWEAR = (FASH, "Footwear")
HANDS = (FASH, "Handbags & Leather Goods")
JEWEL = (FASH, "Jewellery & Watches")
ACC = (FASH, "Accessories & Eyewear")

HFK = "Home, Furniture & Kitchen"
DECOR = (HFK, "Home & Décor")
FURN = (HFK, "Furniture by Room")
BED = (HFK, "Dreamland Essentials")
KITCH = (HFK, "The Kitchen Table")
BATH = (HFK, "Bath Rituals")
ORGAN = (HFK, "Organised Living")
CLEAN = (HFK, "Home Care & Cleaning")
LIGHT = (HFK, "Light & Ventilation")

BEAUTY = "Beauty & Personal Care"
SKIN = (BEAUTY, "Skincare")
MAKEUP = (BEAUTY, "Makeup")
HAIR = (BEAUTY, "Haircare")
BODY = (BEAUTY, "Body Care & Bath")
FRAG = (BEAUTY, "Fragrance")
BTOOLS = (BEAUTY, "Beauty Tools")
GROOM = (BEAUTY, "Daily Grooming & Oral Care")

ELEC = "Electronics & Computing"
AUDIO = (ELEC, "Audio & Listening")
COMPUT = (ELEC, "Computers & Work")
WEAR = (ELEC, "Wearables & Personal Tech")

SPORT = "Sports & Outdoors"
FIT = (SPORT, "Fitness & Training")
YOGA = (SPORT, "Yoga & Mindful Movement")
TEAM = (SPORT, "Team & Racket Sports")

TOYS = "Toys & Games"
EARLY = (TOYS, "Early Learning & STEM")
ROLE = (TOYS, "Imaginative & Role Play")
GAMES = (TOYS, "Games & Puzzles")

PARTY = "Party, Seasonal & Gifts"
GIFT = (PARTY, "Gifts & Gift Wrap")
GATHER = (PARTY, "Gathering & Tabletop")

LUGG = "Luggage & Travel"
TRAVBAG = (LUGG, "Travel Bags & Backpacks")

APPL = "Appliances & Climate"
KAPPL = (APPL, "Kitchen Appliances")


def _(dept, cat, sub):
    return (dept, cat, sub)


WOM_TOP = _(*WOMENS_WEAR, "Tops, Shirts & Blouses")
WOM_DRESS = _(*WOMENS_WEAR, "Dresses & One-Pieces")
WOM_BOTTOM = _(*WOMENS_WEAR, "Denim, Trousers & Skirts")
WOM_LAYER = _(*WOMENS_WEAR, "Knitwear & Everyday Layers")
WOM_ACTIVE = _(*WOMENS_WEAR, "Activewear, Swim & Intimates")
WOM_OCCASION = _(*WOMENS_WEAR, "Occasion & Tailored Style")

MEN_TOP = _(*MENS_WEAR, "Shirts & Button-Ups")
MEN_TEE = _(*MENS_WEAR, "Tees, Tanks & Polos")
MEN_BOTTOM = _(*MENS_WEAR, "Denim, Trousers & Shorts")
MEN_LAYER = _(*MENS_WEAR, "Hoodies, Knitwear & Layers")
MEN_JACKET = _(*MENS_WEAR, "Jackets & Coats")
MEN_GYM = _(*MENS_WEAR, "Gym, Track & Swim")
MEN_UNDER = _(*MENS_WEAR, "Underwear, Socks & Sleepwear")

KID_GIRLS = _(*KIDS_WEAR, "Girls' Clothing")
KID_BOYS = _(*KIDS_WEAR, "Boys' Clothing")
KID_BASICS = _(*KIDS_WEAR, "Kids’ Everyday Sets & Basics")
KID_OCCASION = _(*KIDS_WEAR, "Kids’ Occasion & School Wear")

FOOT_W = _(*FOOTWEAR, "Women's Shoes & Sandals")
FOOT_M = _(*FOOTWEAR, "Men's Shoes & Boots")
FOOT_K = _(*FOOTWEAR, "Kids' Shoes")
FOOT_SNKR = _(*FOOTWEAR, "Trainers & Everyday Sneakers")

HAND_BAG = _(*HANDS, "Handbags & Shoulder Bags")
HAND_CHARM = _(*HANDS, "Bag Charms & Care")

JEW_FINE = _(*JEWEL, "Fine & Everyday Jewellery")
JEW_FASHION = _(*JEWEL, "Fashion Jewellery & Curated Sets")
JEW_WATCH = _(*JEWEL, "Watches & Wristwear")

ACC_BELT = _(*ACC, "Belts, Scarves & Hats")
ACC_EYE = _(*ACC, "Sunglasses & Optical Frames")

DECOR_STYLE = _(*DECOR, "Décor & Styling")
DECOR_ART = _(*DECOR, "Wall Art & Mirrors")
DECOR_FRAG = _(*DECOR, "Home Fragrance & Atmosphere")
DECOR_RUG = _(*DECOR, "Rugs & Soft Flooring")

FURN_LIVING = _(*FURN, "Living Room Furniture")
FURN_BED = _(*FURN, "Bedroom Furniture")

BED_LINEN = _(*BED, "Bed Linen & Sheet Sets")
BED_PILLOW = _(*BED, "Pillows, Duvets & Blankets")
BED_MATTRESS = _(*BED, "Mattress Comfort & Protection")

KITCH_TOOL = _(*KITCH, "Kitchen Tools & Utensils")
KITCH_DINE = _(*KITCH, "Dinnerware & Drinkware")
KITCH_STORE = _(*KITCH, "Food Storage & Kitchen Organisation")
KITCH_COFFEE = _(*KITCH, "Coffee & Tea Rituals")
KITCH_COOK = _(*KITCH, "Cookware & Bakeware")

BATH_TOWEL = _(*BATH, "Towels & Bath Linen")
BATH_SHOWER = _(*BATH, "Shower & Bath Accessories")

ORGAN_BIN = _(*ORGAN, "Baskets, Bins & Containers")
CLEAN_CUPBOARD = _(*CLEAN, "The Cleaning Cupboard")
CLEAN_FABRIC = _(*CLEAN, "Fabric Care")
LIGHT_INDOOR = _(*LIGHT, "Indoor Lighting")

SKIN_CLEANSER = _(*SKIN, "Cleansers & Makeup Removal")
SKIN_SERUM = _(*SKIN, "Serums & Targeted Treatments")
SKIN_MOIST = _(*SKIN, "Moisturisers & Skin Comfort")
SKIN_SUN = _(*SKIN, "Sun Care & SPF")
SKIN_MASK = _(*SKIN, "Masks, Exfoliants & Skincare Tools")

MU_BASE = _(*MAKEUP, "Complexion & Base Makeup")
MU_EYE = _(*MAKEUP, "Eye & Brow Makeup")
MU_LIP = _(*MAKEUP, "Lip Colour & Lip Care")
MU_NAIL = _(*MAKEUP, "Nail Colour & Manicure")

HAIR_SHAMPOO = _(*HAIR, "Shampoo & Conditioner")
HAIR_TREAT = _(*HAIR, "Scalp & Hair Treatments")
HAIR_STYLE = _(*HAIR, "Styling & Finishing")
HAIR_TOOL = _(*HAIR, "Hair Styling Tools")

BODY_WASH = _(*BODY, "Body Wash & Cleansing")
BODY_MOIST = _(*BODY, "Body Moisturisers & Hand Care")
BODY_DEOD = _(*BODY, "Deodorant & Freshness")
BODY_SPA = _(*BODY, "Bath Rituals & Home Spa")

FRAG_PERFUME = _(*FRAG, "Perfume & Eau de Parfum")
BTOOL_BRUSH = _(*BTOOLS, "Makeup Brushes & Applicators")
GROOM_SHAVE = _(*GROOM, "Shaving & Beard Care")

AUDIO_HP = _(*AUDIO, "Headphones & Earbuds")
AUDIO_SPK = _(*AUDIO, "Speakers & Soundbars")
COMP_PERIPH = _(*COMPUT, "Monitors & Everyday Peripherals")
COMP_STORE = _(*COMPUT, "Storage, Printing & Networking")
WEAR_EYE = _(*WEAR, "Smart Eyewear & Personal Devices")

FIT_CARDIO = _(*FIT, "Cardio & Home Training")
FIT_ACC = _(*FIT, "Fitness Accessories & Tracking")
YOGA_EQUIP = _(*YOGA, "Yoga & Pilates Equipment")
TEAM_RACKET = _(*TEAM, "Racket & Court Sports")

TOYS_EARLY = _(*EARLY, "Early Learning Toys")
GIFT_WRAP = _(*GIFT, "Gift Boxes, Bags & Wrapping")
GATHER_SERVE = _(*GATHER, "Serving & Hosting Accessories")
GATHER_DINNER = _(*GATHER, "Dinner Parties & Seasonal Hosting")

LUGG_TRAVELPACK = _(*TRAVBAG, "Travel Backpacks & Daypacks")
KAPPL_COOK = _(*KAPPL, "Countertop Cooking")
KAPPL_BEV = _(*KAPPL, "Coffee, Tea & Beverage Makers")
KAPPL_PREP = _(*KAPPL, "Food Preparation Appliances")

# Keyed by the supplier's google_product_category, normalised (lowercased,
# whitespace collapsed by _norm). Gender-dependent entries carry a dict.
CATEGORY_MAP = {
    # ---- apparel: resolved by gender ----
    "apparel & accessories > clothing > shirts & tops": {W: WOM_TOP, M: MEN_TOP, K: KID_BASICS},
    "apparel & accessories > shoes": {W: FOOT_W, M: FOOT_M, K: FOOT_K, None: FOOT_SNKR},
    "apparel & accessories > clothing > pants": {W: WOM_BOTTOM, M: MEN_BOTTOM, K: KID_BASICS},
    "apparel & accessories > clothing > baby & toddler clothing": KID_BASICS,
    "apparel & accessories > clothing > dresses": WOM_DRESS,
    "apparel & accessories > clothing > traditional & ceremonial clothing": {W: WOM_OCCASION, M: MEN_LAYER, K: KID_OCCASION},
    "apparel & accessories > clothing > activewear": {W: WOM_ACTIVE, M: MEN_GYM, K: KID_BASICS},
    "apparel & accessories > clothing > outerwear > coats & jackets": {W: WOM_LAYER, M: MEN_JACKET, K: KID_BASICS},
    "apparel & accessories > clothing > outerwear": {W: WOM_LAYER, M: MEN_JACKET, K: KID_BASICS},
    "apparel & accessories > clothing > baby & toddler clothing > baby & toddler bottoms": KID_BASICS,
    "apparel & accessories > clothing > baby & toddler clothing > baby one-pieces": KID_BASICS,
    "apparel & accessories > clothing > baby & toddler clothing > baby & toddler sleepwear": KID_BASICS,
    "apparel & accessories > clothing > baby & toddler clothing > baby & toddler outerwear": KID_BASICS,
    "apparel & accessories > clothing > baby & toddler clothing > toddler underwear": KID_BASICS,
    "apparel & accessories > clothing > one-pieces > jumpsuits & rompers": WOM_DRESS,
    "apparel & accessories > clothing > underwear & socks > undershirts": {W: WOM_ACTIVE, M: MEN_UNDER, K: KID_BASICS},
    "apparel & accessories > clothing > underwear & socks > lingerie": WOM_ACTIVE,
    "apparel & accessories > clothing > sleepwear & loungewear": {W: WOM_ACTIVE, M: MEN_UNDER, K: KID_BASICS},
    "apparel & accessories > clothing > sleepwear & loungewear > robes": {W: WOM_ACTIVE, M: MEN_UNDER},
    "apparel & accessories > clothing >skirts": WOM_BOTTOM,
    "apparel & accessories > clothing > shorts": {W: WOM_BOTTOM, M: MEN_BOTTOM, K: KID_BASICS},
    "apparel & accessories > clothing": {W: WOM_TOP, M: MEN_TOP, K: KID_BASICS},
    "apparel & accessories > clothing > baby & toddler clothing > baby & toddler": KID_BASICS,
    # ---- accessories ----
    "apparel & accessories > clothing accessories > sunglasses": ACC_EYE,
    "apparel & accessories > clothing accessories > belts": ACC_BELT,
    "apparel & accessories > clothing accessories > hats": ACC_BELT,
    "apparel & accessories > clothing accessories > neckties": ACC_BELT,
    "apparel & accessories > clothing accessories": ACC_BELT,
    "health & beauty > personal care > vision care > eyewear accessories": ACC_EYE,
    "health & beauty > personal care > vision care > eyeglasses": ACC_EYE,
    # ---- jewellery ----
    "apparel & accessories > jewelry > rings": JEW_FINE,
    "apparel & accessories > jewelry > earrings": JEW_FINE,
    "apparel & accessories > jewelry > watches": JEW_WATCH,
    "apparel & accessories > jewelry": JEW_FINE,
    "apparel & accessories > jewelry > charms & pendants": JEW_FINE,
    "apparel & accessories > jewelry > bracelets": JEW_FINE,
    "apparel & accessories > jewelry > necklaces": JEW_FINE,
    "apparel & accessories > jewelry > anklets": JEW_FASHION,
    "apparel & accessories > clothing > traditional & ceremonial clothing > saris & lehengas": WOM_OCCASION,
    # ---- bags ----
    "apparel & accessories > handbags, wallets & cases": HAND_BAG,
    "apparel & accessories > handbags, wallets & cases > handbags": HAND_BAG,
    "apparel & accessories > handbag & wallet accessories": HAND_CHARM,
    "luggage & bags > backpacks": LUGG_TRAVELPACK,
    # ---- home: bedding ----
    "home & garden > linens & bedding > bedding > bed sheets": BED_LINEN,
    "home & garden > linens & bedding > bedding > quilts & comforters": BED_PILLOW,
    "home & garden > linens & bedding > bedding > blankets": BED_PILLOW,
    "home & garden > linens & bedding > bedding > duvet covers": BED_PILLOW,
    "home & garden > linens & bedding > bedding > pillowcases & shams": BED_LINEN,
    "home & garden > linens & bedding > bedding": BED_LINEN,
    "home & garden > linens & bedding > bedding > mattress protectors": BED_MATTRESS,
    "home & garden > linens & bedding > towels > bath towels & washcloths": BATH_TOWEL,
    "home & garden > linens & bedding > towels": BATH_TOWEL,
    "furniture > linens & bedding": BED_LINEN,
    # ---- home: decor ----
    "home & garden > decor > window treatments > curtains & drapes": DECOR_STYLE,
    "home & garden > decor > chair & sofa cushions": DECOR_STYLE,
    "home & garden > decor > artwork": DECOR_ART,
    "home & garden > decor > artwork > posters, prints, & visual artwork": DECOR_ART,
    "home & garden > decor > rugs": DECOR_RUG,
    "home & garden > decor": DECOR_STYLE,
    "home & garden > decor > vases": DECOR_STYLE,
    "home & garden > decor > door mats": DECOR_RUG,
    "home & garden > decor > home fragrances > candles": DECOR_FRAG,
    "home & garden > decor > candles & candle holders > candle holders": DECOR_FRAG,
    "home & garden > decor > home fragrances": DECOR_FRAG,
    "home & garden > decor > home fragrance accessories": DECOR_FRAG,
    "home > decor > candles & candle holders > candle holders": DECOR_FRAG,
    "home> decor> home accent> desktop and stationery": DECOR_STYLE,
    "home & garden > smoking accessories": DECOR_STYLE,
    "home & garden > bathroom accessories > bath mats & rugs": BATH_SHOWER,
    "home & garden > bathroom accessories": BATH_SHOWER,
    "home & garden > bathroom accessories > soap & lotion dispensers": BATH_SHOWER,
    "home & garden > bathroom accessories > shower curtains": BATH_SHOWER,
    "home & garden > lawn & garden": ( "Garden, Patio & Outdoor Living", "Garden Décor & Lighting"),
    # ---- home: furniture ----
    "furniture > chairs": FURN_LIVING,
    "furniture > sofas": FURN_LIVING,
    "furniture > beds & accessories > beds & bed frames": FURN_BED,
    "furniture > beds & accessories": FURN_BED,
    # ---- home: kitchen & dining ----
    "home & garden > kitchen & dining > kitchen tools & utensils": KITCH_TOOL,
    "home & garden > kitchen & dining > kitchen tools & utensils > kitchen organizers > kitchen utensil holders & racks": KITCH_STORE,
    "home & garden > kitchen & dining > kitchen tools & utensils > measuring cups & spoons": KITCH_TOOL,
    "home & garden > kitchen & dining > kitchen tools & utensils > oil & vinegar dispensers": KITCH_TOOL,
    "home & garden > kitchen & dining > kitchen tools & utensils > tea strainers": KITCH_COFFEE,
    "home & garden > kitchen & dining": KITCH_TOOL,
    "home & garden > kitchen & dining > food & beverage carriers > water bottles": KITCH_DINE,
    "home & garden > kitchen & dining > food & beverage carriers > lunch boxes & totes": KITCH_STORE,
    "home & garden > kitchen & dining > food storage > food storage bags": KITCH_STORE,
    "home & garden > kitchen & dining > tableware > serveware": GATHER_SERVE,
    "home & garden > kitchen & dining > tableware > serveware > cake stands": GATHER_SERVE,
    "home > dinnerware & tabletop > serveware > serving platters": GATHER_SERVE,
    "home & garden > kitchen & dining > tableware > drinkware > mugs": KITCH_DINE,
    "home & garden > kitchen & dining > tableware > drinkware": KITCH_DINE,
    "home & garden > kitchen & dining > tableware > dinnerware > plates": KITCH_DINE,
    "home & garden > kitchen & dining > tableware > dinnerware > bowls": KITCH_DINE,
    "home & garden > kitchen & dining > tableware > dinnerware > dinnerware sets": KITCH_DINE,
    "home & garden > kitchen & dining > tableware > flatware > forks": KITCH_DINE,
    "home & garden > kitchen & dining > tableware > coffee & tea sets": KITCH_COFFEE,
    "home > bar & glassware > glassware & bar > accessories": KITCH_DINE,
    "home & garden > linens & bedding > table linens > tablecloths": GATHER_DINNER,
    "home & garden > linens & bedding > table linens > table runners": GATHER_DINNER,
    "home & garden > linens & bedding > table linens > cloth napkins": GATHER_DINNER,
    "home & garden > linens & bedding > table linens": GATHER_DINNER,
    # ---- home: storage, lighting, cleaning, appliances ----
    "home & garden > household supplies > storage & organization > household storage containers": ORGAN_BIN,
    "home & garden > household supplies > storage & organization": ORGAN_BIN,
    "home & garden > household supplies > laundry supplies": CLEAN_FABRIC,
    "home & garden > household supplies > laundry supplies > laundry baskets": CLEAN_FABRIC,
    "home & garden > lighting > lamps": LIGHT_INDOOR,
    "home & garden > lighting> lamps": LIGHT_INDOOR,
    "home & garden > lighting > lighting fixtures > ceiling light fixtures or home & garden > lighting > light bulbs": LIGHT_INDOOR,
    "hardware > building materials > flooring & carpet": DECOR_RUG,
    "home & garden > kitchen & dining > kitchen appliances > deep fryers": KAPPL_COOK,
    "home & garden > kitchen & dining > kitchen appliances > toasters & grills": KAPPL_COOK,
    "home & garden > kitchen & dining > kitchen appliances > electric kettles": KAPPL_BEV,
    "home & garden > kitchen & dining > kitchen appliances > food mixers & blenders": KAPPL_PREP,
    "home & garden > kitchen & dining > kitchen appliances > microwave ovens": KAPPL_COOK,
    "home & garden > kitchen & dining > kitchen appliance accessories": KAPPL_PREP,
    "home & garden > household appliances > laundry appliances > irons & ironing systems": CLEAN_FABRIC,
    "home & garden > household appliances > water heaters": (APPL, "Major Home Appliances"),
    "home & garden > household appliances > climate control appliances > air conditioners": (APPL, "Air & Climate"),
    "hardware > tools > grinders": ("Tools, Home Improvement & Industrial", "Power Tools & Tool Sets"),
    # ---- beauty ----
    "health & beauty > personal care > cosmetics > perfume & cologne": FRAG_PERFUME,
    "health & beauty > personal care > cosmetics > makeup > lip makeup > lipstick": MU_LIP,
    "health & beauty > personal care > cosmetics > makeup > lip makeup > lip gloss": MU_LIP,
    "health & beauty > personal care > cosmetics > makeup > lip makeup > lip liner": MU_LIP,
    "health & beauty > personal care > cosmetics > makeup > lip makeup > lip & cheek stains": MU_LIP,
    "health & beauty > personal care > cosmetics > skin care > lip balms & treatments": MU_LIP,
    "health & beauty > personal care > cosmetics > skin care > lip balms & treatments > lip balms": MU_LIP,
    "health & beauty > personal care > cosmetics > makeup > face makeup > foundations & concealers": MU_BASE,
    "health & beauty > personal care > cosmetics > makeup > face makeup > blushes & bronzers": MU_BASE,
    "health & beauty > personal care > cosmetics > makeup > face makeup > highlighters & luminizers": MU_BASE,
    "health & beauty > personal care > cosmetics > makeup > face makeup > face powder": MU_BASE,
    "health & beauty > personal care > cosmetics > makeup > face makeup > face primer": MU_BASE,
    "health & beauty > personal care > cosmetics > makeup > eye makeup > eye shadow": MU_EYE,
    "health & beauty > personal care > cosmetics > makeup > eye makeup > eyeliner": MU_EYE,
    "health & beauty > personal care > cosmetics > makeup > eye makeup > false eyelashes": MU_EYE,
    "health & beauty > personal care > cosmetics > makeup > eye makeup > eyebrow enhancers": MU_EYE,
    "health & beauty > personal care > cosmetics > nail care > nail polishes": MU_NAIL,
    "health & beauty > personal care > hair care > shampoo & conditioner > shampoo": HAIR_SHAMPOO,
    "health & beauty > personal care > hair care > shampoo & conditioner > conditioners": HAIR_SHAMPOO,
    "health & beauty > personal care > hair care > shampoo & conditioner": HAIR_SHAMPOO,
    "health & beauty > personal care > hair care": HAIR_SHAMPOO,
    "health & beauty > personal care > hair care > hair styling products": HAIR_STYLE,
    "health & beauty > personal care > hair care > hair styling tool accessories": HAIR_STYLE,
    "health & beauty > personal care > hair care > hair styling tools": HAIR_TOOL,
    "health & beauty > personal care > hair care > hair styling tools > hair straighteners": HAIR_TOOL,
    "health & beauty > personal care > hair care > hair loss treatments": HAIR_TREAT,
    "health & beauty > personal care > hair care > hair color": HAIR_TREAT,
    "health & beauty > personal care > cosmetics > skin care > facial cleansers": SKIN_CLEANSER,
    "health & beauty > personal care > cosmetics > skin care > facial cleansing kits": SKIN_CLEANSER,
    "health & beauty > personal care > cosmetics > skin care > sunscreen": SKIN_SUN,
    "health & beauty > personal care > cosmetics > skin care > compressed skin care mask sheets": SKIN_MASK,
    "health & beauty > personal care > cosmetics > skin care > skin care masks & peels": SKIN_MASK,
    "health & beauty > personal care > cosmetics > skin care > toners & astringents > toners": SKIN_SERUM,
    "health & beauty > personal care > cosmetics > skin care > lotion & moisturizer": SKIN_MOIST,
    "health & beauty > personal care > cosmetics > skin care": SKIN_MOIST,
    "health & beauty > personal care > cosmetics > bath body > bar soap": BODY_WASH,
    "health & beauty > personal care > cosmetics > bath body > body wash": BODY_WASH,
    "health & beauty > personal care > cosmetics > bath body": BODY_WASH,
    "health & beauty > personal care > cosmetics > bath & body": BODY_WASH,
    "health & beauty > personal care > deodorant & anti-perspirant > deodorant": BODY_DEOD,
    "health & beauty > personal care > shaving & grooming > aftershave": GROOM_SHAVE,
    "health & beauty > personal care > shaving & grooming > electric razors": GROOM_SHAVE,
    "health & beauty > personal care > shaving & grooming": GROOM_SHAVE,
    "health & beauty > personal care > cosmetics > cosmetic tools > makeup tools > makeup brushes": BTOOL_BRUSH,
    "health & beauty > personal care > cosmetics > cosmetic tools > makeup tools > makeup sponges": BTOOL_BRUSH,
    "health & beauty > personal care > cosmetics > cosmetic tools > makeup tools": BTOOL_BRUSH,
    "health & beauty > personal care > cosmetics > makeup > makeup finishing sprays": MU_BASE,
    "health & beauty > personal care > cosmetics > cosmetic tools": BTOOL_BRUSH,
    "health & beauty > personal care": BODY_WASH,
    # ---- electronics ----
    "electronics > audio > audio components > headphones & headsets": AUDIO_HP,
    "electronics > audio > audio components > speakers": AUDIO_SPK,
    "electronics > computers > smart glasses": WEAR_EYE,
    "electronics > electronics accessories > computer components > storage devices > hard drives": COMP_STORE,
    "electronics > electronics accessories > computer components > input devices > keyboards": COMP_PERIPH,
    # ---- sports / toys / party ----
    "sporting goods > indoor games": GAMES,
    "sporting goods > athletics > soccer": TEAM_RACKET,
    "sporting goods > exercise & fitness > yoga & pilates > yoga & pilates blocks": YOGA_EQUIP,
    "sporting goods > exercise & fitness > cardio > cardio machines > treadmills": FIT_CARDIO,
    "toys & games > toys > dolls, playsets & toy figures > action & toy figures": ROLE,
    "arts & entertainment > party & celebration > gift giving": GIFT_WRAP,
}

# When the feed's category is empty (39 products) or says something the table
# does not cover, the name is read instead. Ordered: first match wins.
NAME_RULES = [
    (r"\bjeans\b", {W: WOM_BOTTOM, M: MEN_BOTTOM, None: WOM_BOTTOM}),
    (r"\btrousers?\b|\bpants\b|\bchinos?\b", {W: WOM_BOTTOM, M: MEN_BOTTOM, None: MEN_BOTTOM}),
    (r"\bskirts?\b", WOM_BOTTOM),
    (r"\bdress(es)?\b|\bgown\b|\bkurti\b|\bsaree\b|\bsari\b|\blehenga\b", WOM_DRESS),
    (r"\bt-?shirts?\b|\btees?\b|\bpolo\b|\btops?\b|\bshirts?\b|\bblouse\b", {W: WOM_TOP, M: MEN_TOP, None: WOM_TOP}),
    (r"\bsweaters?\b|\bhoodies?\b|\bsweatshirt\b|\bcardigan\b|\bjacket\b|\bcoat\b|\bblazer\b", {W: WOM_LAYER, M: MEN_JACKET, None: WOM_LAYER}),
    (r"\bshorts?\b", {W: WOM_BOTTOM, M: MEN_BOTTOM, None: MEN_BOTTOM}),
    (r"\bshoes?\b|\bsneakers?\b|\bsandals?\b|\bflip[- ]?flops?\b|\bheels\b|\bboots?\b|\bloafers?\b|\bslippers?\b", {W: FOOT_W, M: FOOT_M, None: FOOT_SNKR}),
    (r"\b(watch|watches)\b", JEW_WATCH),
    (r"\bearrings?\b|\bpendant\b|\bnecklace\b|\bbracelet\b|\bring\b|\bchain\b|\bjewell?ery\b", JEW_FINE),
    (r"\bbag\b|\bhandbag\b|\bsling\b|\bclutch\b|\bwallet\b|\bpouch\b|\bbackpack\b|\btote\b", HAND_BAG),
    (r"\bsunglass(es)?\b|\beyewear\b|\bglasses\b", ACC_EYE),
    (r"\bbelt\b|\bscar(ves|f)\b|\bhat\b|\bcap\b", ACC_BELT),
    (r"\bperfume\b|\bfragrance\b|\beau de\b|\bparfum\b|\bdeo(colgne)?\b", FRAG_PERFUME),
    (r"\blipstick\b|\blip ?gloss\b|\blip balm\b", MU_LIP),
    (r"\bmoisturis?er\b|\bcream\b|\blotion\b", SKIN_MOIST),
    (r"\bserum\b|\btoner\b", SKIN_SERUM),
    (r"\bsunscreen\b|\bspf\b", SKIN_SUN),
    (r"\bshampoo\b|\bconditioner\b", HAIR_SHAMPOO),
    (r"\bsoap\b|\bbody wash\b|\bshower gel\b", BODY_WASH),
    (r"\bbed ?(sheet|cover)\b|\bbedding\b|\bbedsheet\b|\bduvet\b|\bcomforter\b|\bpillow\b", BED_LINEN),
    (r"\btowel\b", BATH_TOWEL),
    (r"\bcurtain\b|\bcushion\b|\bvase\b|\bdecor\b|\bwall art\b|\bphoto frame\b", DECOR_STYLE),
    (r"\bcandle\b|\bdiffuser\b|\bincense\b", DECOR_FRAG),
    (r"\brug\b|\bcarpet\b|\bmat\b", DECOR_RUG),
    (r"\bchair\b|\bsofa\b|\bstool\b|\btable\b", FURN_LIVING),
    (r"\bmug\b|\bglass(es)?\b|\bcup\b|\bplate\b|\bbowl\b|\bdinner ?set\b|\bjug\b|\bbottle\b", KITCH_DINE),
    (r"\bspoon\b|\bknife\b|\bknives\b|\bchopper\b|\bpeeler\b|\bgrater\b|\bwhisk\b|\butensil\b|\bcutting board\b", KITCH_TOOL),
    (r"\bcookware\b|\bpan\b|\bkadai\b|\btawa\b|\bcasserole\b|\bpressure cooker\b|\bbakeware\b", KITCH_COOK),
    (r"\blamp\b|\blight\b|\bbulb\b|\bchandelier\b", LIGHT_INDOOR),
    (r"\bheadphone\b|\bearbuds?\b|\bheadset\b", AUDIO_HP),
    (r"\bspeaker\b", AUDIO_SPK),
    (r"\byoga\b", YOGA_EQUIP),
    (r"\btoy\b|\bplush\b|\bdoll\b|\bpuzzle\b", EARLY),
    (r"\bgift\b|\bgreeting card\b", GIFT_WRAP),
    (r"\bgloves?\b|\bmittens?\b", ACC_BELT),
    (r"\bsleeves?\b|\barm sleeve\b|\bwrist band\b", ACC_BELT),
    (r"\bwatch strap\b|\bstrap\b", JEW_WATCH),
    (r"\bcleanser\b|\bfacial wash\b|\bface wash\b", SKIN_CLEANSER),
    (r"\bmassagers?\b|\bmassage (gun|device)\b", ("Health & Wellness", "Movement Recovery & Support", "Massage & Recovery Tools")),
    (r"\bchimney\b|\bkitchen hood\b|\bchimneys?\b", (APPL, "Kitchen Appliances")),
    (r"\bpillows?\b|\bquilt\b|\bblankets?\b|\bduvets?\b", BED_PILLOW),
    (r"\bhair clips?\b|\bhair band\b|\bhairpin\b|\bscrunchie\b", _(*ACC, "Hair Accessories")),
    (r"\bsocks?\b|\bhoisery\b|\bhosiery\b|\bstockings?\b", _(*ACC, "Socks, Hosiery & Small Extras")),
    (r"\bpurifier\b|\bwater filter\b", _(*KAPPL, "Water Purifiers & Dispensers")),
    (r"\bfan\b|\bventilation\b|\bexhaust\b", _(*LIGHT, "Fans & Ventilation Accessories")),
    (r"\btrimmer\b|\brazor\b|\bshaver\b", GROOM_SHAVE),
    (r"\bbrush\b", BTOOL_BRUSH),
    (r"\bbin\b|\bstorage\b|\borganis?er\b|\bbasket\b", ORGAN_BIN),
    (r"\bdetergent\b|\bcleaner\b|\bfloor cleaner\b", CLEAN_CUPBOARD),
]

GENDER_BY_PRODUCT_TYPE = {"female": W, "male": M, "unisex": None}

# WHOSE PRODUCT IS THIS, AND FOR WHAT AGE?
# The feed's category cell cannot answer either question. It files an adult Libas
# silk kurta set under "Baby & Toddler Clothing" (MP000000032495853) and a
# children's set under Women's Wardrobe — 2,068 adult garments sat in the kids'
# branch and 2,385 kid garments sat in the adult one. Publishing 56,769 pages at
# once would put all of that on the live site at once, so age and gender are
# decided from the product NAME, which does say ("Kids", "Boys", "Women's").
KID_NAME_RE = re.compile(r"\bkids?\b|\bboys?\b|\bgirls?\b|\bbaby\b|\binfant\b|\btoddler\b|\bjunior\b|\bchild\b|\bnewborn\b", re.I)
MALE_NAME_RE = re.compile(r"\bboys?\b|\bmen'?s?\b|\bmens\b|\bmale\b|\bfather\b", re.I)
FEMALE_NAME_RE = re.compile(r"\bgirls?\b|\bwomen'?s?\b|\bwomens\b|\bladies\b|\bfemale\b|\bher\b", re.I)

# What a "kid" product becomes, per level-2 category. Names taken from
# src/lib/taxonomy-v1.ts.
KID_SUBCATEGORY = {
    "Women's Wardrobe": "Kids’ Everyday Sets & Basics",
    "Men's Wardrobe": "Kids’ Everyday Sets & Basics",
    "Jewellery & Watches": "Fine & Everyday Jewellery",
    "Footwear": "Kids' Shoes",
}
KID_CATEGORY = "Girls' & Boys' Clothing"


def name_from_slug(url):
    """The product's name, recovered from its own canonical URL.

    "https://www.tatacliq.com/the-hemming-bird-blue-kurta-set/p-mp0000…"
        -> "The Hemming Bird Blue Kurta Set"
    Returns "" when the URL carries nothing usable. The supplier wrote this text
    for this product; it is read, never invented.
    """
    m = re.search(r"tatacliq\.com/(.+?)/p-", url or "", re.I)
    if not m:
        return ""
    words = [w for w in re.split(r"-+", m.group(1)) if w]
    words = [w for w in words if w.lower() not in {"p", "mp"}]
    if len(words) < 2:
        return ""
    text = " ".join(words)
    text = " ".join(w.capitalize() if w.islower() else w for w in text.split())
    return text[:200]


def subject_name(row):
    """The name to reason about: the cell, or the one recovered from the URL.

    597 products have an empty name cell. Their real name lives in their own
    canonical URL, and deciding age or gender from the EMPTY cell labelled
    children's dresses as adult attire.
    """
    name = (row.get("name") or "").strip()
    if name:
        return name
    return name_from_slug(row.get("url", "") or "")


def age_of(row):
    """'kid' or 'adult', decided by the product's name."""
    return "kid" if KID_NAME_RE.search(subject_name(row)) else "adult"


def gender_of_name(row):
    """The gender the name states, or None when it says nothing."""
    name = subject_name(row)
    if KID_NAME_RE.search(name):
        if MALE_NAME_RE.search(name):
            return M
        if FEMALE_NAME_RE.search(name):
            return W
        return None
    if MALE_NAME_RE.search(name):
        return M
    if FEMALE_NAME_RE.search(name):
        return W
    return None
RATING_COLUMNS = ("rating", "rating_count", "average_rating", "reviews")


def _norm(s):
    """Lowercase, collapse whitespace, fold the feed's mangled décor bytes."""
    s = (s or "").strip().lower()
    s = s.replace("\ufffd", "e").replace("é", "e")
    s = re.sub(r"[\u2018\u2019]", "'", s)
    return re.sub(r"\s+", " ", s)


def title_key(s):
    """The importer's own identity key: punctuation folded to spaces."""
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9]+", " ", (s or "").lower())).strip()


def money(v):
    # Reject ranges, negative amounts and currencies other than INR.
    match = re.fullmatch(r"(?:INR\s*|₹\s*)?(\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.(\d{1,2}))?(?:\s*INR)?", (v or "").strip(), re.I)
    return match.group(1).replace(",", "") + ("." + match.group(2) if match.group(2) else "") if match else ""


CAMPAIGNS = {
    "10240": ("Tata CLiQ", "tatacliq", "tatacliq.com"),
    "10364": ("AJIO", "ajio", "ajio.com"),
}


def refusal_reason(row):
    campaign = (row.get("campaign_id") or "").strip()
    if campaign not in CAMPAIGNS:
        return "unmapped campaign"
    if _norm(row.get("availability") or "").replace("_", " ") not in ("in stock", "instock"):
        return "stock not confirmed"
    if (row.get("currency") or "INR").strip().upper() != "INR":
        return "wrong market currency"
    landing, tracking, image = [(row.get(k) or "").strip() for k in ("url", "tracking_url", "image_url")]
    if max(len(image), len(tracking)) > 2000 or len(landing) > 1000:
        return "URL exceeds import limit"
    try:
        for value in (landing, tracking, image):
            link = urlsplit(value)
            if (not link.hostname or link.scheme != "https" or link.username is not None
                    or link.port not in (None, 443) or re.search(r"[\\\s\x00-\x1f]", value)):
                return "missing or malformed HTTPS link"
        merchant = CAMPAIGNS[campaign][2]
        target = urlsplit(landing)
        if target.hostname not in (merchant, "www." + merchant) or not target.path.strip("/"):
            return "unexpected merchant or missing product path"
        click = urlsplit(tracking)
        params = parse_qs(click.query, keep_blank_values=True)
        if (click.hostname != "track.vcommission.com" or click.path != "/click"
                or params.get("pub_id") != ["134252"] or params.get("campaign_id") != [campaign]
                or params.get("url") != [landing]):
            return "tracking publisher, campaign or product mismatch"
    except ValueError:
        return "invalid URL"
    return None


def gender_of(row):
    pt = _norm(row.get("product_type", ""))
    if pt in GENDER_BY_PRODUCT_TYPE:
        return GENDER_BY_PRODUCT_TYPE[pt]
    return None


with open(os.path.join(os.path.dirname(__file__), "vcommission-maps", "ajio-10364.json"), encoding="utf-8") as mapping:
    AJIO_TYPES = {k: v for k, v in json.load(mapping).items() if not k.startswith("_")}


def map_category(row):
    """(department, category, subcategory) or (None, None, None) when unknown."""
    if (row.get("campaign_id") or "").strip() == "10364":
        bucket = AJIO_TYPES.get((row.get("product_type") or "").strip())
        if isinstance(bucket, list):
            bucket = next((rule["to"] for rule in bucket
                           if re.search(rule.get("match", ""), row.get("name") or "", re.I)), None)
        if isinstance(bucket, str) and bucket.count(">") == 2:
            return tuple(bucket.split(">"))
        return (None, None, None)
    key = _norm(row.get("google_product_category", ""))
    # The name outranks the feed's product_type for APPAREL, because that column
    # is unisex on thousands of garments that are plainly women's or men's.
    g = gender_of_name(row) or gender_of(row)
    entry = CATEGORY_MAP.get(key)
    if isinstance(entry, dict):
        return entry.get(g) or entry.get(None) or next(iter(entry.values()))
    if entry:
        return (entry[0], entry[1], entry[2] if len(entry) > 2 else "")
    raw = " " + _norm(row.get("name", "")) + " "
    # Try the name as written AND with plural endings folded, so "Pillows" and
    # "Pillow", "Mittens" and "Mitten" reach the same rule.
    folded = " " + " ".join(
        w[:-1] if len(w) > 3 and w.endswith("s") and not w.endswith("ss") else w
        for w in raw.split()
    ) + " "
    for pattern, target in NAME_RULES:
        if re.search(pattern, raw) or re.search(pattern, folded):
            if isinstance(target, dict):
                t = target.get(g) or target.get(None) or next(iter(target.values()))
                return (t[0], t[1], t[2] if len(t) > 2 else "")
            return (target[0], target[1], target[2] if len(target) > 2 else "")
    return (None, None, None)


def correct_age(row, placement):
    """Move an APPAREL product to the right side of the site for its age.

    A children's garment must not sit in Women's Wardrobe, and an adult kurta set
    must not sit in Girls' & Boys' Clothing — the feed's own category does both.

    APPAREL ONLY. The first version of this also moved a "Junior Towel", a "Baby
    Spoon" and a "Kids Cushion Cover" into the kids' CLOTHING branch, because
    their names contain "baby" or "kids". A towel is not a garment: those rows
    belong where their category put them (Bath Rituals, The Kitchen Table,
    Home & Décor) and are left alone.
    """
    dept, cat, sub = placement
    if not cat:
        return placement
    if dept != FASH and cat != KID_CATEGORY:
        return placement  # not apparel: age does not move it between departments

    kid = age_of(row) == "kid"
    in_kids_branch = cat == KID_CATEGORY

    if kid and not in_kids_branch:
        target = KID_SUBCATEGORY.get(cat)
        if target:
            return (FASH, KID_CATEGORY, target)
        return (FASH, KID_CATEGORY, "Kids’ Everyday Sets & Basics")
    if not kid and in_kids_branch:
        # An adult garment filed as kids: send it to the wardrobe its name implies.
        g = gender_of_name(row) or gender_of(row)
        if g == M:
            return (FASH, "Men's Wardrobe", "Shirts & Button-Ups")
        ethnic = re.search(r"kurta|saree|sari|lehenga|suit|ethnic", subject_name(row), re.I)
        return (FASH, "Women's Wardrobe", "Occasion & Tailored Style" if ethnic else "Tops, Shirts & Blouses")
    return placement


def slugify(s):
    s = re.sub(r"[^a-z0-9]+", "-", (s or "").lower()).strip("-")
    return re.sub(r"-{2,}", "-", s)[:180].strip("-")


# THE SUPPLIER ID IS NOT ALWAYS "MP...".
#
# This gate used to require a product_id starting with "MP", which is Myntra's
# form (campaign 10240). Ajio (campaign 10364) mints IDs like
# "700343094_yellow" — vendor number, then variant — so a real, well-formed Ajio
# feed read as entirely corrupt:
#
#     feed: 0 distinct products (92 corrupt rows, 0 extra rows)
#
# A validation that is really "matches the one campaign I have seen" turns a good
# file into an empty one and blames the supplier for it. The contract that
# actually matters is narrower: a non-empty id, no whitespace, and NOT something
# the URL parser would mangle. Anything else is the supplier's business.
SUPPLIER_ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$")


def is_supplier_product_id(pid):
    return bool(SUPPLIER_ID_RE.match(pid or ""))


def read_feed(path):
    """One row per product_id: the first well-formed row wins.

    Rows with no usable supplier id are counted, not guessed at. The previous
    build also counted every row whose id did not start with "MP" — see
    SUPPLIER_ID_RE above for why that was wrong.
    """
    products, broken, dup_rows = {}, 0, 0
    with open(path, newline="", encoding="utf-8-sig", errors="replace") as f:
        reader = csv.DictReader(f)
        if not {"product_id", "name", "url", "campaign_id"}.issubset(reader.fieldnames or []):
            raise ValueError("Expected a vCommission product CSV, not a login page or campaign listing")
        for row in reader:
            pid = (row.get("product_id") or "").strip()
            if not is_supplier_product_id(pid):
                broken += 1
                continue
            if pid in products:
                dup_rows += 1
                continue
            products[pid] = row
    return products, broken, dup_rows


def base_name(pid, row):
    """The product's name, before de-duplication.

    A blank name cell is recovered from the product's own canonical URL.
    """
    name = (row.get("name") or "").strip()
    if not name:
        name = name_from_slug(row.get("url", ""))
    return name[:200].rstrip()


def build_rows(products):
    """Yield (csv_row, None) for importable products, (None, refusal) otherwise."""
    # THE IMPORTER REFUSES TWO PRODUCTS WITH THE SAME TITLE. So names are
    # de-duplicated HERE, on the FINAL name — which matters because 597 products
    # have a blank name cell and several of those share one generic URL, so they
    # would otherwise all recover the SAME name. Products that share a title are
    # separated by the field the supplier does vary per variant: product_code
    # (5,801 of the 5,802 colliding feed groups carry distinct codes).
    names = {pid: base_name(pid, row) for pid, row in products.items()}
    by_title = defaultdict(list)
    for pid, name in names.items():
        key = title_key(name)
        if key:
            by_title[key].append(pid)

    for key, pids in by_title.items():
        if len(pids) < 2:
            continue
        for pid in pids:
            code = (products[pid].get("product_code") or "").strip()
            if not code:
                # No supplier code to tell them apart: fall back to the product
                # id, which is unique by definition. Still the supplier's own
                # identifier for this variant, never an invented difference.
                code = pid
            suffix = f" ({code})"
            names[pid] = names[pid][: max(1, 200 - len(suffix))].rstrip() + suffix

    # One real duplicate exists in the feed: the same product listed under two
    # product ids with an identical name, supplier code and price. It is kept
    # once and the second copy is refused, because importing it twice would
    # put two identical pages on the site.
    # Keyed on the SUPPLIER CODE *and* the name: three product codes in this feed
    # are shared by two ids, and only ONE of those pairs is a real duplicate. The
    # other two are different products (different brands, different prices) whose
    # code cells were mistyped to the same value — dropping them would have
    # silently deleted two real products.
    emitted = {}

    for pid, row in products.items():
        name = names.get(pid) or ""
        code = (row.get("product_code") or "").strip()
        if code:
            key = (code, title_key(name))
            seen_as = emitted.get(key)
            if seen_as is not None:
                yield None, (pid, f"the feed lists this product twice — same name and code as {seen_as}")
                continue
            emitted[key] = pid
        if not title_key(name):
            yield None, (pid, "the feed gives this product no name and no recoverable slug")
            continue

        dept, cat, sub = map_category(row)
        if not cat:
            yield None, (pid, f"no category on this site matches \"{(row.get('google_product_category') or '').strip()}\"")
            continue

        dept, cat, sub = correct_age(row, (dept, cat, sub))

        reason = refusal_reason(row)
        if reason:
            yield None, (pid, reason)
            continue
        store, source, _ = CAMPAIGNS[row["campaign_id"].strip()]
        price = money((row.get("sale_price") or "").strip() or row.get("price"))
        if not price or float(price) <= 0:
            yield None, (pid, "no usable selling price in the feed")
            continue

        slug_base = slugify(name)
        slug = f"{slug_base}-{pid.lower()}"[:220] if slug_base else pid.lower()

        image = (row.get("image_url") or "").strip()
        desc = (row.get("description") or "").strip()
        brand = (row.get("brand") or "").strip()
        colour = (row.get("color") or "").strip()
        supplier_cat = (row.get("google_product_category") or "").strip()
        track = (row.get("tracking_url") or "").strip()
        landing = (row.get("url") or "").strip()

        short = desc if len(desc) <= 480 else desc[:477].rsplit(" ", 1)[0] + "…"
        seo_title = f"{name} | Alaya Insider"[:200]
        seo_desc = (short or name)[:315]

        specs = [
            f"Brand: {brand}" if brand else "",
            f"Colour: {colour}" if colour else "",
            f"Category: {cat}",
        ]
        if sub:
            specs.append(f"Type: {sub}")
        specs = "|".join(s for s in specs if s)

        yield {
            "name": name,
            "slug": slug,
            "brand": brand,
            "department": dept,
            "category": cat,
            "subcategory": sub or "",
            "sku": pid,
            # Selling price only. previous_price stays empty: the site publishes
            # no prices, and MRP is not a previous price here.
            "current_price": price,
            "previous_price": "",
            "currency": "INR",
            # The feed carries no rating column. 0 means "not known", not "bad".
            "rating": "0",
            "review_count": "0",
            "is_featured": "no",
            "is_trending": "no",
            "is_editors_pick": "no",
            "status": "draft",
            "short_description": short,
            "why_we_recommend": "",
            "best_for": "",
            "buying_advice": "",
            "specifications": specs[:2000],
            "full_description": (f"<p>{desc}</p>" if desc else "")[:8000],
            "benefits": "",
            "pros": "",
            "cons": "",
            # The supplier's own category path, kept as provenance.
            "tags": supplier_cat,
            "test_period": "",
            "test_method": "Supplier listing description from the vCommission campaign feed; no hands-on testing and no buyer-review data accompanies this product.",
            "reviewer_name": "",
            "reviewer_date": "",
            "verdict": "",
            # ONE photograph per product — that is all the feed carries, measured
            # across all 56,771. The gallery is empty rather than padded.
            "primary_image": image,
            "image_source": "supplier-permissioned",
            "gallery_images": "",
            "thumbnail": image,
            "image_alt": name[:500],
            "seo_title": seo_title,
            "seo_description": seo_desc,
            "canonical_url": landing[:1000],
            "focus_keyword": name[:200],
            "global_active": "no",
            "global_affiliate_url": "",
            "global_affiliate_network": "",
            "global_tracking_id": "",
            "global_cta_label": "",
            "global_store_label": "",
            "us_affiliate_url": "",
            "india_active": "yes",
            "india_affiliate_url": track,
            "india_affiliate_network": "vCommission",
            "india_tracking_id": "134252",
            "india_cta_label": f"View at {store}",
            "india_store_label": store,
            "marketplace": store,
            "affiliate_url": "",
            "affiliate_network": "",
            "tracking_id": "",
            "cta_text": "",
            "asin": "",
            "india_asin": "",
            "us_asin": "",
            "sync_source": source,
        }, None


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    feed, out = sys.argv[1], sys.argv[2]
    report_path = None
    if "--report" in sys.argv:
        report_path = sys.argv[sys.argv.index("--report") + 1]

    products, broken, dup_rows = read_feed(feed)
    print(f"feed: {len(products)} distinct products ({broken} corrupt rows, {dup_rows} extra rows)", flush=True)

    written = 0
    refusals = []
    cat_counts = Counter()
    sub_counts = Counter()
    missing_image = 0
    with open(out, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=HEADER, quoting=csv.QUOTE_MINIMAL)
        w.writeheader()
        for row, refusal in build_rows(products):
            if refusal:
                refusals.append(refusal)
                continue
            w.writerow(row)
            written += 1
            cat_counts[row["category"]] += 1
            sub_counts[(row["category"], row["subcategory"])] += 1
            if not row["primary_image"]:
                missing_image += 1
            if written % 10000 == 0:
                print(f"  {written} rows written", flush=True)

    print(f"wrote {out}: {written} rows, {len(refusals)} refused", flush=True)
    print(f"size: {os.path.getsize(out)/1024/1024:.1f} MiB")

    if report_path:
        rep = {
            "feed": os.path.basename(feed),
            "products": len(products),
            "corrupt_rows": broken,
            "extra_rows": dup_rows,
            "written": written,
            "refused": len(refusals),
            "refused_reasons": Counter(r for _, r in refusals).most_common(),
            "refused_sample": [{"product_id": p, "reason": r} for p, r in refusals[:40]],
            "products_without_an_image": missing_image,
            "images_per_product": 1,
            "by_category": cat_counts.most_common(),
            "by_subcategory": [{"category": c, "subcategory": s, "count": n} for (c, s), n in sub_counts.most_common()],
        }
        with open(report_path, "w", encoding="utf-8") as f:
            json.dump(rep, f, indent=1, ensure_ascii=False)
        print(f"report: {report_path}")


if __name__ == "__main__":
    main()

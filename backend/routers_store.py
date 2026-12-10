from fastapi import APIRouter, HTTPException, Query, Request, Depends
from fastapi.responses import Response, RedirectResponse
from typing import Optional, List
from db import db, clean
from search_engine import SearchEngine, normalize
from security import now_iso, optional_customer, get_current_customer
from html_safety import sanitize_html
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

router = APIRouter()


@router.get("/uploads/{path:path}")
async def serve_upload(path: str, width: int = Query(1200, ge=100, le=2400)):
    """Redirect to Cloudinary CDN; never proxy image bytes through the Render service."""
    import storage
    try:
        url = storage.get_public_url(path, width=width)
    except Exception:
        raise HTTPException(404, "Image not found.")
    return RedirectResponse(url=url, status_code=302, headers={"Cache-Control": "public, max-age=86400, s-maxage=604800"})


@router.get("/cms/active-campaign")
async def active_campaign():
    now = now_iso()
    cur = db.promotions.find({"status": "Active"}, {"_id": 0})
    promos = [p async for p in cur]
    for p in promos:
        if p.get("end_date") and p["end_date"] < now:
            continue
        if p.get("start_date") and p["start_date"] > now:
            continue
        return {"campaign": p}
    return {"campaign": None}


def optimize_cloudinary_url(value, width=1200):
    """Return a responsive Cloudinary delivery URL without routing image bytes via Render."""
    if not isinstance(value, str):
        return value
    try:
        parts = urlsplit(value)
        # Older records may still point to the legacy Render redirect route.
        if "/api/uploads/" in parts.path:
            query = dict(parse_qsl(parts.query, keep_blank_values=True))
            query["width"] = str(max(100, min(2400, int(width))))
            return urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(query), parts.fragment))
        if "res.cloudinary.com/" not in value or "/image/upload/" not in parts.path:
            return value
        marker = "/image/upload/"
        before, after = parts.path.split(marker, 1)
        segments = after.split("/", 1)
        if len(segments) == 2 and ("," in segments[0] or segments[0].startswith(("f_", "q_", "w_", "c_", "dpr_"))):
            after = segments[1]
        transform = f"f_auto,q_auto:eco,w_{int(width)},c_limit"
        path = before + marker + transform + "/" + after
        return urlunsplit((parts.scheme, parts.netloc, path, parts.query, parts.fragment))
    except Exception:
        return value


def optimize_product_media(product, width=1200):
    if not isinstance(product, dict):
        return product
    if isinstance(product.get("images"), list):
        product["images"] = [optimize_cloudinary_url(url, width) for url in product["images"]]
    if product.get("image"):
        product["image"] = optimize_cloudinary_url(product["image"], width)
    for variant in product.get("variants", []) or []:
        if not isinstance(variant, dict):
            continue
        if variant.get("image"):
            variant["image"] = optimize_cloudinary_url(variant["image"], width)
        if isinstance(variant.get("images"), list):
            variant["images"] = [optimize_cloudinary_url(url, width) for url in variant["images"]]
    return product


def public_product(p, image_width=1400):
    if not p:
        return None
    p = clean(p)
    p.pop("cost_price", None)
    for variant in p.get("variants", []) or []:
        if isinstance(variant, dict):
            variant.pop("cost_price", None)
    return optimize_product_media(p, image_width)


PRODUCT_CARD_PROJECTION = {
    "_id": 0, "id": 1, "slug": 1, "name": 1, "images": 1,
    "variants_enabled": 1, "variants.id": 1, "variants.price": 1,
    "variants.compare_at_price": 1, "variants.available": 1,
    "variants.stock": 1, "variants.reserved": 1,
    "price": 1, "mrp": 1, "compare_at_price": 1, "stock": 1, "reserved": 1,
    "status": 1, "product_type": 1, "customization.enabled": 1,
    "short_description": 1, "tags": 1, "badges": 1, "pack_quantity": 1,
    "quantity_unit": 1, "bulk_order": 1, "material_care": 1, "cod_available": 1,
    "shipping_charge": 1, "gift_wrap_enabled": 1, "gift_wrap_price": 1, "sku": 1,
}
PRODUCT_CARD_FIELDS = {
    "id", "slug", "name", "images", "variants_enabled", "variants", "price", "mrp",
    "compare_at_price", "stock", "reserved", "status", "product_type", "customization",
    "short_description", "tags", "badges", "pack_quantity", "quantity_unit", "bulk_order",
    "material_care", "cod_available", "shipping_charge", "gift_wrap_enabled",
    "gift_wrap_price", "sku",
}


def public_product_card(p):
    if not p:
        return None
    p = clean(p)
    p = {key: value for key, value in p.items() if key in PRODUCT_CARD_FIELDS}
    for variant in p.get("variants", []) or []:
        if isinstance(variant, dict):
            variant.pop("cost_price", None)
    # Two card images are enough for the hover preview; full galleries load on PDP.
    p["images"] = (p.get("images") or [])[:2]
    return optimize_product_media(p, 520)


async def _search_engine():
    syn = {s["term"]: s["correct"] async for s in db.search_synonyms.find({}, {"_id": 0})}
    cor = {c["wrong"]: c["correct"] async for c in db.search_corrections.find({}, {"_id": 0})}
    vocab = set()
    async for p in db.products.find({"status": "Active"}, {"name": 1, "tags": 1, "category_slug": 1, "occasion": 1, "recipient": 1, "_id": 0}):
        for token in normalize(" ".join([p.get("name", ""), " ".join(p.get("tags", [])),
                                          p.get("category_slug", "").replace("-", " "),
                                          " ".join(p.get("occasion", [])), " ".join(p.get("recipient", []))])).split():
            if len(token) > 2:
                vocab.add(token)
    return SearchEngine(syn, cor, vocab)


# ---------- Products ----------
@router.get("/products")
async def list_products(
    category: Optional[str] = None, collection: Optional[str] = None,
    q: Optional[str] = None, occasion: Optional[str] = None, recipient: Optional[str] = None,
    material: Optional[str] = None, color: Optional[str] = None, badge: Optional[str] = None,
    section: Optional[str] = None,
    filter: Optional[List[str]] = Query(None),
    min_price: Optional[int] = None, max_price: Optional[int] = None,
    in_stock: Optional[bool] = None, on_sale: Optional[bool] = None,
    sort: str = "featured", page: int = 1, page_size: int = 12,
):
    query = {"status": {"$in": ["Active", "Out of Stock"]}}
    if category:
        query["category_slug"] = category
    if section:
        query["sections"] = section
    if occasion:
        query["occasion"] = occasion
    if recipient:
        query["recipient"] = recipient
    if material:
        query["material"] = {"$regex": material, "$options": "i"}
    if color:
        query["color"] = {"$regex": color, "$options": "i"}
    if badge:
        query["badges"] = badge
    if filter:
        grouped_filter_values = {}
        for token in filter:
            if not isinstance(token, str) or ":" not in token:
                continue
            fid, value = token.split(":", 1)
            if fid and value:
                grouped_filter_values.setdefault(fid, set()).add(value)
        # OR values belonging to the same filter; AND across different filters.
        for fid, values in grouped_filter_values.items():
            query.setdefault("$and", []).append({"filter_values": {"$elemMatch": {
                "filter_id": fid, "values": {"$in": sorted(values)}
            }}})
    if min_price is not None or max_price is not None:
        pr = {}
        if min_price is not None:
            pr["$gte"] = min_price
        if max_price is not None:
            pr["$lte"] = max_price
        query["price"] = pr
    if on_sale:
        query["compare_at_price"] = {"$ne": None}
    if q:
        query["$or"] = [{"name": {"$regex": q, "$options": "i"}},
                        {"tags": {"$regex": q, "$options": "i"}},
                        {"sku": {"$regex": q, "$options": "i"}}]

    if collection:
        col = await db.collections.find_one({"slug": collection}, {"_id": 0})
        if col:
            if col.get("type") == "manual" and col.get("product_ids"):
                query["id"] = {"$in": col["product_ids"]}
            else:
                r = col.get("rules", {})
                if r.get("badge"):
                    query["badges"] = r["badge"]
                if r.get("occasion"):
                    query["occasion"] = r["occasion"]
                if r.get("recipient"):
                    query["recipient"] = r["recipient"]
                if r.get("tag"):
                    query.setdefault("tags", r["tag"])

    sort_map = {
        "newest": [("created_at", -1)], "price_asc": [("price", 1)], "price_desc": [("price", -1)],
        "bestselling": [("sales_count", -1)], "rating": [("rating", -1)],
        "featured": [("sales_count", -1), ("created_at", -1)],
    }
    total = await db.products.count_documents(query)
    cursor = db.products.find(query, PRODUCT_CARD_PROJECTION).sort(sort_map.get(sort, sort_map["featured"]))
    cursor = cursor.skip((page - 1) * page_size).limit(page_size)
    items = [public_product_card(p) async for p in cursor]
    if in_stock:
        items = [p for p in items if (p.get("stock", 0) - p.get("reserved", 0)) > 0]
    return {"items": items, "total": total, "page": page, "page_size": page_size,
            "pages": max(1, (total + page_size - 1) // page_size)}


@router.get("/products/{slug}")
async def get_product(slug: str):
    p = await db.products.find_one({"slug": slug, "status": {"$in": ["Active", "Out of Stock"]}}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Product not found.")
    await db.products.update_one({"slug": slug}, {"$inc": {"views": 1}})
    return public_product(p)


@router.get("/products/{slug}/related")
async def related(slug: str):
    p = await db.products.find_one({"slug": slug}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Product not found.")
    cur = db.products.find({"category_slug": p["category_slug"], "slug": {"$ne": slug},
                            "status": "Active"}, PRODUCT_CARD_PROJECTION).limit(4)
    items = [public_product_card(x) async for x in cur]
    if len(items) < 4:
        cur2 = db.products.find({"tags": {"$in": p.get("tags", [])}, "slug": {"$ne": slug},
                                 "status": "Active"}, PRODUCT_CARD_PROJECTION).limit(4)
        seen = {i["id"] for i in items}
        async for x in cur2:
            if x["id"] not in seen and len(items) < 4:
                items.append(public_product_card(x))
    return {"items": items}


# ---------- Categories & Collections ----------
@router.get("/filters")
async def public_product_filters():
    cur = db.product_filters.find({"status": "Active"}, {"_id": 0}).sort("order", 1)
    return {"items": [clean(row) async for row in cur]}


@router.get("/categories")
async def categories():
    cur = db.categories.find({"status": "Active"}, {"_id": 0, "slug": 1, "name": 1, "image": 1, "icon": 1, "order": 1}).sort("order", 1)
    counts = {}
    async for row in db.products.aggregate([
        {"$match": {"status": "Active"}},
        {"$group": {"_id": "$category_slug", "count": {"$sum": 1}}},
    ]):
        if row.get("_id"):
            counts[row["_id"]] = int(row.get("count", 0))
    out = []
    async for c in cur:
        c["product_count"] = counts.get(c["slug"], 0)
        if c.get("image"):
            c["image"] = optimize_cloudinary_url(c["image"], 360)
        out.append(c)
    return {"items": out}


@router.get("/categories/{slug}")
async def category(slug: str):
    c = await db.categories.find_one({"slug": slug}, {"_id": 0})
    if not c:
        raise HTTPException(404, "Category not found.")
    for key in ("image", "banner", "banner_image"):
        if c.get(key):
            c[key] = optimize_cloudinary_url(c[key], 1200)
    return c


@router.get("/collections")
async def collections():
    projection = {"_id": 0, "id": 1, "name": 1, "slug": 1, "description": 1, "image": 1, "order": 1}
    cur = db.collections.find({"status": "Active"}, projection).sort("order", 1)
    items = [c async for c in cur]
    for item in items:
        if item.get("image"):
            item["image"] = optimize_cloudinary_url(item["image"], 720)
    return {"items": items}


@router.get("/collections/{slug}")
async def collection(slug: str):
    c = await db.collections.find_one({"slug": slug}, {"_id": 0})
    if not c:
        raise HTTPException(404, "Collection not found.")
    for key in ("image", "banner", "banner_image"):
        if c.get(key):
            c[key] = optimize_cloudinary_url(c[key], 1600 if key != "image" else 900)
    return c


# ---------- Search ----------
@router.get("/search")
async def search(q: str = Query(""), page: int = 1, page_size: int = 24):
    eng = await _search_engine()
    parsed = eng.process(q)
    search_projection = {
        "_id": 0, "id": 1, "slug": 1, "name": 1, "images": 1, "variants_enabled": 1,
        "variants.id": 1, "variants.price": 1, "variants.compare_at_price": 1,
        "variants.available": 1, "variants.stock": 1, "variants.reserved": 1,
        "price": 1, "mrp": 1, "compare_at_price": 1, "stock": 1,
        "reserved": 1, "status": 1, "product_type": 1, "customization.enabled": 1,
        "short_description": 1, "description": 1, "tags": 1, "badges": 1,
        "pack_quantity": 1, "quantity_unit": 1, "bulk_order": 1, "material_care": 1,
        "cod_available": 1, "shipping_charge": 1, "gift_wrap_enabled": 1,
        "gift_wrap_price": 1, "sku": 1, "category_slug": 1, "collections": 1,
        "material": 1, "color": 1, "occasion": 1, "recipient": 1,
    }
    prods = [p async for p in db.products.find({"status": "Active"}, search_projection)]
    scored = []
    for p in prods:
        s = eng.score(p, parsed["tokens"], parsed["recipient"], parsed["occasion"])
        if parsed["min_price"] is not None and p["price"] < parsed["min_price"]:
            continue
        if parsed["max_price"] is not None and p["price"] > parsed["max_price"]:
            continue
        if s > 0:
            scored.append((s, p))
    scored.sort(key=lambda x: (-x[0], x[1]["price"]))
    results = [public_product_card(p) for _, p in scored[(page - 1) * page_size: page * page_size]]

    await db.search_analytics.insert_one({
        "query": q, "normalized": parsed["corrected_query"] or q,
        "results_count": len(scored), "corrected": bool(parsed["corrected_query"]),
        "at": now_iso()})

    suggestions = []
    if not scored:
        suggestions = [public_product_card(p) async for p in db.products.find(
            {"status": "Active", "badges": "Bestseller"}, PRODUCT_CARD_PROJECTION).limit(6)]
    return {
        "query": q, "original_query": parsed["original_query"],
        "corrected_query": parsed["corrected_query"],
        "detected": {"recipient": parsed["recipient"], "occasion": parsed["occasion"],
                     "min_price": parsed["min_price"], "max_price": parsed["max_price"]},
        "total": len(scored), "results": results,
        "fallback_suggestions": suggestions,
    }


@router.get("/search/autocomplete")
async def autocomplete(q: str = Query("")):
    if not q or len(q) < 1:
        return {"products": [], "categories": [], "collections": [], "suggestions": []}
    rx = {"$regex": q, "$options": "i"}
    prods = [public_product_card(p) async for p in db.products.find(
        {"status": "Active", "$or": [{"name": rx}, {"tags": rx}]}, PRODUCT_CARD_PROJECTION).limit(5)]
    cats = [c async for c in db.categories.find({"name": rx, "status": "Active"}, {"_id": 0}).limit(4)]
    for c in cats:
        c["product_count"] = await db.products.count_documents({"category_slug": c["slug"], "status": "Active"})
    cols = [c async for c in db.collections.find({"name": rx, "status": "Active"}, {"_id": 0}).limit(4)]
    suggestions = []
    seen = set()
    async for p in db.products.find({"status": "Active", "name": rx}, {"name": 1, "_id": 0}).limit(6):
        if p["name"].lower() not in seen:
            suggestions.append(p["name"])
            seen.add(p["name"].lower())
    return {
        "products": [{"id": p["id"], "name": p["name"], "slug": p["slug"], "price": p["price"],
                      "image": optimize_cloudinary_url((p.get("images") or [None])[0], 240)} for p in prods],
        "categories": [{"name": c["name"], "slug": c["slug"], "product_count": c["product_count"]} for c in cats],
        "collections": [{"name": c["name"], "slug": c["slug"]} for c in cols],
        "suggestions": suggestions,
    }


# ---------- CMS / Content ----------
@router.get("/cms/homepage")
async def homepage():
    settings = await db.settings.find_one({"id": "store"}, {"_id": 0}) or {}
    sections = [s async for s in db.homepage_sections.find({"enabled": True}, {"_id": 0})]
    sections.sort(key=lambda s: s.get("order", 0))
    # Sanitize saved rich-text card descriptions before sending them to the storefront.
    for section in sections:
        if isinstance(section.get("items"), list):
            for item in section["items"]:
                if isinstance(item, dict):
                    for description_key in ("desc", "description"):
                        if isinstance(item.get(description_key), str):
                            item[description_key] = sanitize_html(item[description_key])
    banners = [b async for b in db.banners.find({"status": "Active"}, {"_id": 0})]
    for banner in banners:
        for key in ("image", "media_url", "mobile_image"):
            if banner.get(key):
                banner[key] = optimize_cloudinary_url(banner[key], 1800)
    for section in sections:
        for key in ("image", "image_url", "background_image"):
            if section.get(key):
                section[key] = optimize_cloudinary_url(section[key], 1200)
        for slide in section.get("slides", []) or []:
            if isinstance(slide, dict):
                for key in ("image", "media_url", "mobile_image"):
                    if slide.get(key):
                        slide[key] = optimize_cloudinary_url(slide[key], 1800)
        for item in section.get("items", []) or []:
            if isinstance(item, dict):
                for key in ("image", "image_url", "media_url"):
                    if item.get(key):
                        item[key] = optimize_cloudinary_url(item[key], 720)
    return {"announcement": {"enabled": settings.get("announcement_enabled", False),
                             "text": settings.get("announcement_text", "")},
            "sections": sections, "banners": banners,
            "store_name": settings.get("store_name", "ARTFUL")}


@router.get("/settings")
async def public_settings():
    s = await db.settings.find_one({"id": "store"}, {"_id": 0}) or {}
    if isinstance(s.get("footer_description"), str):
        s["footer_description"] = sanitize_html(s["footer_description"])
    for k in ("cost_",):
        s.pop(k, None)
    return s


# ---------- Delivery estimate ----------
INDIAN_STATES = [
    "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat",
    "Haryana", "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh",
    "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab",
    "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh",
    "Uttarakhand", "West Bengal", "Andaman and Nicobar Islands", "Chandigarh",
    "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Jammu and Kashmir", "Ladakh",
    "Lakshadweep", "Puducherry",
]


def _business_days_text(days: int) -> str:
    days = max(0, int(days))
    if days == 0:
        return "today"
    return f"{days} business day" if days == 1 else f"{days} business days"


def _delivery_estimate_for_state(state: str, settings: dict) -> dict:
    logic = settings.get("delivery_logic") or {}
    default = logic.get("default") or {}

    legacy_dispatch = int(default.get("dispatch_days", 2) or 0)
    dispatch_min = max(0, int(default.get("dispatch_min_days", legacy_dispatch) or 0))
    dispatch_max = max(dispatch_min, int(default.get("dispatch_max_days", legacy_dispatch) or 0))
    delivery_min = max(0, int(default.get("delivery_min_days", 3) or 0))
    delivery_max = max(delivery_min, int(default.get("delivery_max_days", 5) or 0))
    shipping_charge = max(0, int(settings.get("shipping_flat", 79) or 0))

    normalized = (state or "").strip().casefold()
    matched = None
    for rule in logic.get("state_rules") or []:
        if (str(rule.get("state") or "").strip().casefold()) == normalized:
            matched = rule
            break

    if matched:
        dispatch_min = max(0, int(matched.get("dispatch_min_days", matched.get("dispatch_days", dispatch_min)) or 0))
        dispatch_max = max(dispatch_min, int(matched.get("dispatch_max_days", matched.get("dispatch_days", dispatch_max)) or 0))
        delivery_min = max(0, int(matched.get("delivery_min_days", delivery_min) or 0))
        delivery_max = max(delivery_min, int(matched.get("delivery_max_days", delivery_max) or 0))
        shipping_charge = max(0, int(matched.get("shipping_charge", shipping_charge) or 0))

    if dispatch_min == dispatch_max:
        dispatch_text = "Dispatches today" if dispatch_min == 0 else f"Dispatches within {_business_days_text(dispatch_min)}"
    elif dispatch_min == 0:
        dispatch_text = f"Dispatches today–{_business_days_text(dispatch_max)}"
    else:
        dispatch_text = f"Dispatches in {dispatch_min}–{dispatch_max} business days"

    delivery_text = (
        f"Delivery in {delivery_min} business day"
        if delivery_min == delivery_max == 1
        else f"Delivery in {delivery_min}–{delivery_max} business days"
    )

    return {
        "serviceable": True,
        "state": state,
        "label": (matched or {}).get("label") or state or "Pan-India service",
        "dispatch_min_days": dispatch_min,
        "dispatch_max_days": dispatch_max,
        "delivery_min_days": delivery_min,
        "delivery_max_days": delivery_max,
        "shipping_charge": shipping_charge,
        "dispatch_text": dispatch_text,
        "delivery_text": delivery_text,
        "summary": f"{dispatch_text} · {delivery_text}",
    }


@router.get("/delivery-estimate")
async def delivery_estimate(state: str = Query(..., min_length=2)):
    state_clean = " ".join((state or "").split())
    allowed = {x.casefold(): x for x in INDIAN_STATES}
    canonical = allowed.get(state_clean.casefold())
    if not canonical:
        raise HTTPException(400, "Select a valid Indian state.")
    settings = await db.settings.find_one({"id": "store"}, {"_id": 0}) or {}
    return _delivery_estimate_for_state(canonical, settings)


LEGAL_PAGE_ALIASES = {
    "privacy": ["privacy", "privacy-policy", "privacy-policy-page"],
    "terms": ["terms", "terms-and-conditions", "terms-conditions", "terms-of-service"],
    "returns": ["returns", "refund", "refunds", "refund-policy", "refund-return-policy", "return-policy", "returns-and-refunds", "returns-refunds"],
    "shipping": ["shipping", "shipping-policy", "delivery-policy"],
}

LEGAL_PAGE_DEFAULTS = {
    "privacy": ("Privacy Policy", "We respect your privacy. We collect only the information needed to fulfil your orders and never sell your personal data."),
    "terms": ("Terms & Conditions", "By using ARTFUL you agree to our terms of service. Please read them carefully before placing an order."),
    "returns": ("Returns & Refunds", "Unused, non-personalized items can be returned within 7 days of delivery. Refunds are processed to the original payment method after inspection."),
    "shipping": ("Shipping", "We ship across India. Orders are dispatched within 2 business days. Delivery timelines are shown at checkout based on your pincode."),
}


@router.get("/pages/{slug}")
async def page(slug: str):
    # Resolve legacy URL aliases to the canonical slug without requiring database changes.
    requested = (slug or "").strip().lower()
    canonical = next((key for key, aliases in LEGAL_PAGE_ALIASES.items() if requested in aliases), requested)
    candidates = LEGAL_PAGE_ALIASES.get(canonical, [requested])

    # Some older deployments contain a different legal slug or omit the status field.
    # Treat missing status as active for backwards compatibility; explicitly inactive
    # non-legal pages are not exposed here.
    p = await db.pages.find_one({
        "slug": {"$in": candidates},
        "$or": [{"status": "Active"}, {"status": "active"}, {"status": {"$exists": False}}, {"status": None}],
    }, {"_id": 0})
    if p:
        return p

    # Older content may have been saved via the general CMS rather than Legal Pages.
    cms = await db.cms_pages.find_one({"slug": {"$in": candidates}}, {"_id": 0})
    if cms:
        title, _ = LEGAL_PAGE_DEFAULTS.get(canonical, (canonical.replace("-", " ").title(), ""))
        return {
            "id": cms.get("id"), "slug": canonical,
            "title": cms.get("title") or title,
            "content": cms.get("content") or cms.get("body_html") or cms.get("description") or "",
            "status": cms.get("status", "Active"),
        }

    # Keep the four core policy URLs working on installations where the initial
    # seed ran before individual legal pages were added. Admin-saved DB content
    # above always takes precedence over these legacy-safe defaults.
    if canonical in LEGAL_PAGE_DEFAULTS:
        title, content = LEGAL_PAGE_DEFAULTS[canonical]
        return {"id": f"default-{canonical}", "slug": canonical, "title": title, "content": f"<p>{content}</p>", "status": "Active", "is_default_content": True}
    raise HTTPException(404, "Page not found.")


@router.get("/cms/page/{slug}")
async def cms_page(slug: str):
    p = await db.cms_pages.find_one({"slug": slug}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Page not found.")
    return p


@router.get("/faqs")
async def faqs():
    cur = db.faqs.find({"status": "Active"}, {"_id": 0}).sort("order", 1)
    return {"items": [f async for f in cur]}


@router.get("/products/{slug}/reviews")
async def product_reviews(slug: str):
    p = await db.products.find_one({"slug": slug}, {"id": 1, "_id": 0})
    if not p:
        raise HTTPException(404, "Product not found.")
    cur = db.reviews.find({"product_id": p["id"], "status": "Approved"}, {"_id": 0}).sort("created_at", -1)
    items = []
    async for r in cur:
        r = clean(r)
        if r.get("image_url") and r.get("image_status") != "Approved":
            r["image_url"] = None
        elif r.get("image_url"):
            r["image_url"] = optimize_cloudinary_url(r["image_url"], 720)
        items.append(r)
    return {"items": items}


@router.post("/corporate-inquiries")
async def corporate_inquiry(payload: dict, customer: dict = Depends(optional_customer)):
    import uuid
    required = ["company_name", "contact_person", "mobile"]
    if not all(str(payload.get(k) or "").strip() for k in required):
        raise HTTPException(400, "Please provide company name, contact person and mobile.")
    now = now_iso()
    doc = {"id": str(uuid.uuid4()), "company_name": str(payload.get("company_name") or "").strip(),
           "contact_person": str(payload.get("contact_person") or "").strip(), "mobile": str(payload.get("mobile") or "").strip(),
           "email": payload.get("email"), "quantity": payload.get("quantity"),
           "budget": payload.get("budget"), "requirement": payload.get("requirement"),
           "message": payload.get("message"), "status": "Pending", "status_history": [{"status": "Pending", "at": now}],
           "created_at": now, "updated_at": now, "customer_id": customer.get("id") if customer else None,
           "customer_email": customer.get("email") if customer else None}
    await db.corporate_inquiries.insert_one(doc)
    await db.notifications.update_one({"event_key": f"inquiry:{doc['id']}"}, {"$setOnInsert": {
        "id": str(uuid.uuid4()), "event_key": f"inquiry:{doc['id']}", "type": "corporate_inquiry",
        "title": "New Business and Bulk Orders inquiry", "description": f"{doc['company_name']} submitted a business inquiry.",
        "inquiry_id": doc["id"], "link": "/admin/corporate", "read": False, "at": now}}, upsert=True)
    return {"ok": True, "message": "Thank you. Our team will be in touch shortly.", "id": doc["id"], "status": doc["status"]}


@router.get("/corporate-inquiries/me")
async def my_corporate_inquiries(customer: dict = Depends(get_current_customer)):
    cur = db.corporate_inquiries.find({"customer_id": customer["id"]}, {"_id": 0}).sort("created_at", -1)
    return {"items": [clean(item) async for item in cur]}



@router.post("/track/visit")
async def track_visit(payload: dict, request: Request):
    import uuid
    vid = (payload.get("visitor_id") or "").strip()
    if not vid:
        return {"ok": False}
    ua = request.headers.get("user-agent", "")[:300]
    ident = payload.get("identity") or {}
    ident = {k: ident.get(k) for k in ("phone", "email", "name") if ident.get(k)}
    existing = await db.visitors.find_one({"visitor_id": vid})
    set_fields = {"last_seen": now_iso(), "last_path": payload.get("path", "/"),
                  "referrer": payload.get("referrer") or (existing or {}).get("referrer"), "ua": ua}
    if ident:
        set_fields["identity"] = {**((existing or {}).get("identity") or {}), **ident}
    if existing:
        await db.visitors.update_one({"visitor_id": vid},
            {"$set": set_fields, "$inc": {"visit_count": 1}})
    else:
        await db.visitors.insert_one({"id": str(uuid.uuid4()), "visitor_id": vid,
            "first_seen": now_iso(), "visit_count": 1, **set_fields,
            "identity": set_fields.get("identity", {})})
    return {"ok": True}

@router.post("/newsletter/subscribe")
async def newsletter_subscribe(payload: dict):
    import uuid
    email = (payload.get("email") or "").strip().lower()
    if not email or "@" not in email:
        raise HTTPException(400, "Please enter a valid email address.")
    existing = await db.newsletter_subscribers.find_one({"email": email})
    if existing:
        return {"ok": True, "already": True, "message": "You're already on the list."}
    await db.newsletter_subscribers.insert_one({
        "id": str(uuid.uuid4()), "email": email, "source": payload.get("source", "footer"),
        "status": "Subscribed", "created_at": now_iso()})
    await db.notifications.insert_one({"id": str(uuid.uuid4()), "type": "newsletter",
        "title": f"New newsletter signup: {email}", "read": False, "at": now_iso()})
    return {"ok": True, "already": False, "message": "You're on the list — welcome to ARTFUL."}


@router.post("/contact/submit")
async def contact_submit(payload: dict):
    import uuid
    name = (payload.get("name") or "").strip()
    message = (payload.get("message") or "").strip()
    if not name or not message:
        raise HTTPException(400, "Please add your name and message.")
    doc = {"id": str(uuid.uuid4()), "name": name, "email": (payload.get("email") or "").strip(),
           "phone": (payload.get("phone") or "").strip(), "subject": payload.get("subject", ""),
           "message": message, "status": "Open", "created_at": now_iso()}
    await db.support_messages.insert_one(doc)
    await db.notifications.insert_one({"id": str(uuid.uuid4()), "type": "support",
        "title": f"New contact message from {name}", "read": False, "at": now_iso()})
    return {"ok": True, "message": "Thank you! We'll respond within 1–2 business days."}

"""Checks AdLens's spend formula against ads whose real spend range Meta publishes.

  python political.py fetch IN [max_ads]   save political ads shown in a country (official Ad Library API)
  python political.py test IN              report the error on advertisers held out of the fit

Needs META_AD_LIBRARY_TOKEN. Political ads aren't shops or coaching ads, so a good result here
doesn't show the formula works for those.
"""
import csv
import json
import math
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from datetime import date
from pathlib import Path

import numpy as np

from accuracy import folds

URL = "https://graph.facebook.com/ads_archive"
FIELDS = ["id", "page_id", "ad_delivery_start_time", "ad_delivery_stop_time", "spend", "impressions", "currency", "publisher_platforms"]
COLUMNS = ["id", "page_id", "start", "stop", "spend_low", "spend_high", "views_low", "views_high", "currency", "platforms"]
DATA = Path(__file__).parent / "data"


class ApiError(Exception):
    pass


def get(params, token):
    # The token goes in a header, so it can't end up in a logged address.
    req = urllib.request.Request(f"{URL}?{urllib.parse.urlencode(params)}", headers={"Authorization": f"Bearer {token}"})
    try:
        with urllib.request.urlopen(req, timeout=60) as res:
            return json.load(res)
    except urllib.error.HTTPError as e:
        try:
            err = json.load(e)["error"]
            raise ApiError(f"Meta error {err.get('code')}: {err.get('message')}") from None
        except (ValueError, KeyError, TypeError):
            raise ApiError(f"HTTP {e.code}") from None
    except urllib.error.URLError as e:
        raise ApiError(f"Can't reach Meta: {e.reason}") from None


def row(ad):
    spend, views = ad.get("spend") or {}, ad.get("impressions") or {}
    return {"id": ad.get("id"), "page_id": ad.get("page_id"), "start": (ad.get("ad_delivery_start_time") or "")[:10],
            "stop": (ad.get("ad_delivery_stop_time") or "")[:10], "spend_low": spend.get("lower_bound", ""), "spend_high": spend.get("upper_bound", ""),
            "views_low": views.get("lower_bound", ""), "views_high": views.get("upper_bound", ""),
            "currency": ad.get("currency", ""), "platforms": len(ad.get("publisher_platforms") or [])}


def fetch(country, token, limit=5000, call=get):
    """Returns (rows, error or None). Stops at the first error and keeps what it has."""
    params = {"ad_type": "POLITICAL_AND_ISSUE_ADS", "ad_reached_countries": json.dumps([country]), "ad_active_status": "ALL",
              "search_terms": "", "fields": ",".join(FIELDS), "limit": 250}
    rows = {}
    while len(rows) < limit:
        try:
            page = call(params, token)
        except ApiError as e:
            return list(rows.values()), str(e)
        for ad in page.get("data", []):
            rows[ad.get("id")] = row(ad)
        after = page.get("paging", {}).get("cursors", {}).get("after")
        if not page.get("data") or not after or "next" not in page["paging"]:
            break
        params = {**params, "after": after}
    return list(rows.values())[:limit], None


def middle(low, high):
    """The middle of a published range. None when Meta gives no upper end."""
    if low == "" or high == "":
        return None
    low, high = float(low), float(high)
    return math.sqrt(low * high) if low > 0 else high / 2 if high > 0 else None


def prepare(rows, currency, today=None):
    today = today or date.today()
    out = []
    for r in rows:
        spend, views = middle(r["spend_low"], r["spend_high"]), middle(r["views_low"], r["views_high"])
        if r["currency"] != currency or not spend or not views or not r["start"]:
            continue
        days = ((date.fromisoformat(r["stop"]) if r["stop"] else today) - date.fromisoformat(r["start"])).days + 1
        if days > 0:
            out.append({"advertiser": r["page_id"], "days": days, "platforms": int(r["platforms"]) or 1, "spend": spend, "views": views})
    ads = Counter(r["advertiser"] for r in out)
    return [{**r, "ads": ads[r["advertiser"]]} for r in out]


def formula(r):
    """The extension's automatic estimate (scenario.js), before tuning. The number of copies isn't in the API."""
    clamp = lambda v, low, high: min(high, max(low, v))
    return 500 * r["days"] * clamp((r["days"] / 14) ** 0.3, 0.5, 2) * clamp((r["ads"] / 20) ** 0.2, 0.6, 2)


def evaluate(rows):
    """Typical miss, as a multiple, for each method on advertisers it wasn't fitted on."""
    if len({r["advertiser"] for r in rows}) < 10:
        raise ValueError("Need ads from at least 10 advertisers")
    spend, views = (np.log([r[k] for r in rows]) for k in ("spend", "views"))
    base = np.log([formula(r) for r in rows])
    x = np.array([[1, math.log(r["days"]), math.log(r["platforms"]), math.log(r["ads"])] for r in rows])
    tuned, fitted, cpm = (np.zeros(len(rows)) for _ in range(3))
    for train, test in folds(rows, 10):
        tuned[test] = base[test] + np.median(spend[train] - base[train])
        fitted[test] = x[test] @ np.linalg.lstsq(x[train], spend[train], rcond=None)[0]
        cpm[test] = views[test] + np.median(spend[train] - views[train])
    def miss(guess):
        off = np.exp(np.abs(guess - spend))
        return float(np.median(off)), float(np.quantile(off, 0.8))
    return {"ads": len(rows), "advertisers": len({r["advertiser"] for r in rows}), "cost per 1,000 views": float(np.exp(np.median(spend - views)) * 1000),
            "formula now": miss(base), "formula tuned": miss(tuned), "new fit (days, platforms, ads)": miss(fitted), "if views were known": miss(cpm)}


def main(args):
    if len(args) < 2 or args[0] not in ("fetch", "test") or len(args[1]) != 2:
        print(__doc__)
        return 2
    country, path = args[1].upper(), DATA / f"political-{args[1].upper()}.csv"
    if args[0] == "fetch":
        token = os.environ.get("META_AD_LIBRARY_TOKEN")
        if not token:
            print("Set META_AD_LIBRARY_TOKEN first", file=sys.stderr)
            return 2
        rows, error = fetch(country, token, int(args[2]) if len(args) > 2 else 5000)
        if rows:
            with open(path, "w", newline="", encoding="utf-8") as f:
                w = csv.DictWriter(f, COLUMNS)
                w.writeheader()
                w.writerows(rows)
        print(f"Saved {len(rows)} ads" + (f". Stopped early: {error}" if error else ""))
        return 1 if error else 0
    with open(path, encoding="utf-8", newline="") as f:
        raw = list(csv.DictReader(f))
    currency = Counter(r["currency"] for r in raw).most_common(1)[0][0]
    try:
        result = evaluate(prepare(raw, currency))
    except ValueError as e:
        print(e, file=sys.stderr)
        return 2
    print(f"{result.pop('ads')} ads, {result.pop('advertisers')} advertisers, {currency}")
    print(f"Typical cost per 1,000 views: {result.pop('cost per 1,000 views'):.0f}")
    for name, (typical, wide) in result.items():
        print(f"{name:32} typically {typical:.1f}x off, 80% within {wide:.1f}x")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

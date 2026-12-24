"""Phase 1 accuracy test: can public ad signals predict real spend?

Usage: python accuracy.py [data_dir]
Exit code: 0 gate passed, 1 gate failed, 2 bad or missing data.
Every prediction is for an advertiser the model was not trained on.
"""
import csv
import math
import sys
from collections import defaultdict
from datetime import date
from pathlib import Path

import numpy as np

MIN_ADS, MIN_ADVERTISERS = 300, 20
MIN_COVERAGE, MIN_SPEARMAN = 0.75, 0.5
SIGNAL_COLUMNS = {"advertiser", "ad_name", "category", "start_date", "end_date", "variants", "active_ads"}


class DataError(Exception):
    pass


def read_csv(path):
    with open(path, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def load(data_dir):
    """Join exports to signals. Returns (rows, notes about skipped ads)."""
    data_dir = Path(data_dir)
    exports = sorted((data_dir / "exports").glob("*.csv"))
    if not exports or not (data_dir / "signals.csv").exists():
        raise DataError(f"Need {data_dir}/exports/*.csv and {data_dir}/signals.csv (see data/README.md)")
    spend = {}
    for path in exports:
        for r in read_csv(path):
            if "Amount spent (INR)" not in r or "Ad name" not in r:
                raise DataError(f"{path.name}: needs 'Ad name' and 'Amount spent (INR)' columns")
            if not (r["Ad name"] or "").strip():
                continue  # totals row
            key = (path.stem, r["Ad name"].strip())
            if key in spend:
                raise DataError(f"{path.name}: duplicate ad name {key[1]!r}")
            spend[key] = float((r["Amount spent (INR)"] or "0").replace(",", ""))
    rows, seen, notes = [], set(), defaultdict(int)
    for n, r in enumerate(read_csv(data_dir / "signals.csv"), 2):
        missing = SIGNAL_COLUMNS - r.keys()
        if missing:
            raise DataError(f"signals.csv: missing columns {sorted(missing)}")
        key = (r["advertiser"].strip(), r["ad_name"].strip())
        if key in seen:
            raise DataError(f"signals.csv line {n}: duplicate ad {key}")
        seen.add(key)
        if key not in spend:
            notes["in signals.csv but not in an export"] += 1
            continue
        if spend[key] <= 0:
            notes["zero spend"] += 1
            continue
        try:
            days = (date.fromisoformat(r["end_date"]) - date.fromisoformat(r["start_date"])).days + 1
            variants, active = int(r["variants"]), int(r["active_ads"])
        except ValueError as e:
            raise DataError(f"signals.csv line {n}: {e}") from e
        if days < 1 or variants < 1 or active < 1:
            raise DataError(f"signals.csv line {n}: days, variants and active_ads must be at least 1")
        rows.append({"advertiser": key[0], "category": r["category"].strip().lower(), "days": days,
                     "variants": variants, "active_ads": active, "spend": spend[key]})
    unmatched = len(spend.keys() - seen)
    if unmatched:
        notes["in an export but not in signals.csv"] = unmatched
    return rows, dict(notes)


def fit(rows, ridge=3.0):
    """Ridge regression on log daily spend; returns a predict function."""
    cats = sorted({r["category"] for r in rows})

    def features(rs):
        return np.array([[math.log(r["days"]), math.log(r["variants"]), math.log(r["active_ads"])]
                         + [float(r["category"] == c) for c in cats] for r in rs])

    x, y = features(rows), np.array([math.log(r["spend"] / r["days"]) for r in rows])
    mean, scale = x.mean(0), x.std(0)
    scale[scale == 0] = 1
    z = (x - mean) / scale
    w = np.linalg.solve(z.T @ z + ridge * np.eye(z.shape[1]), z.T @ (y - y.mean()))
    return lambda rs: (features(rs) - mean) / scale @ w + y.mean()


def folds(rows, k, seed=0):
    names = sorted({r["advertiser"] for r in rows})
    np.random.default_rng(seed).shuffle(names)
    for i in range(min(k, len(names))):
        held = set(names[i::k])
        yield ([j for j, r in enumerate(rows) if r["advertiser"] not in held],
               [j for j, r in enumerate(rows) if r["advertiser"] in held])


def spearman(a, b):
    def rank(v):
        _, inv, counts = np.unique(v, return_inverse=True, return_counts=True)
        return (np.cumsum(counts) - (counts - 1) / 2)[inv]
    ra, rb = rank(a), rank(b)
    return float(np.corrcoef(ra, rb)[0, 1]) if ra.std() and rb.std() else 0.0


def evaluate(rows):
    if len({r["advertiser"] for r in rows}) < 3:
        raise DataError("Need at least 3 advertisers with matched ads to run any test")
    n = len(rows)
    mid, low, high, base = (np.zeros(n) for _ in range(4))
    log_days = np.log([r["days"] for r in rows])
    actual = np.log([r["spend"] for r in rows])
    for train, test in folds(rows, 10):
        tr, te = [rows[i] for i in train], [rows[i] for i in test]
        # The range comes from errors on advertisers held out inside the training set.
        errors = np.concatenate([
            [math.log(tr[i]["spend"] / tr[i]["days"]) for i in b] - fit([tr[i] for i in a])([tr[i] for i in b])
            for a, b in folds(tr, 5, seed=1)])
        lo, hi = np.quantile(errors, [0.1, 0.9])
        mid[test] = fit(tr)(te)
        low[test], high[test] = mid[test] + lo, mid[test] + hi
        by_cat = defaultdict(list)
        for r in tr:
            by_cat[r["category"]].append(math.log(r["spend"] / r["days"]))
        overall = np.median([v for vs in by_cat.values() for v in vs])
        base[test] = [np.median(by_cat[r["category"]]) if r["category"] in by_cat else overall for r in te]
    daily = actual - log_days
    result = {
        "ads": n,
        "advertisers": len({r["advertiser"] for r in rows}),
        "coverage": float(np.mean((daily >= low) & (daily <= high))),
        "spearman": spearman(mid + log_days, actual),
        "spearman_daily": spearman(mid, daily),
        "model_error": float(np.exp(np.median(np.abs(mid - daily)))),
        "baseline_error": float(np.exp(np.median(np.abs(base - daily)))),
        "range_width": float(np.exp(np.median(high - low))),
    }
    result["gate"] = {
        f"at least {MIN_ADS} ads": n >= MIN_ADS,
        f"at least {MIN_ADVERTISERS} advertisers": result["advertisers"] >= MIN_ADVERTISERS,
        f"80% range covers at least {MIN_COVERAGE:.0%} of ads": result["coverage"] >= MIN_COVERAGE,
        f"daily-spend Spearman at least {MIN_SPEARMAN}": result["spearman_daily"] >= MIN_SPEARMAN,
        "beats category baseline": result["model_error"] < result["baseline_error"],
    }
    return result


def main(data_dir):
    try:
        rows, notes = load(data_dir)
        r = evaluate(rows)
    except (DataError, ValueError) as e:
        print(f"Cannot run: {e}", file=sys.stderr)
        return 2
    print(f"{r['ads']} ads, {r['advertisers']} advertisers")
    for reason, count in notes.items():
        print(f"  skipped {count}: {reason}")
    print(f"Range coverage           {r['coverage']:.0%}")
    print(f"Range width (high/low)   {r['range_width']:.1f}x  (very wide = not useful, even if the gate passes)")
    print(f"Spearman, total spend    {r['spearman']:.2f}")
    print(f"Spearman, daily spend    {r['spearman_daily']:.2f}  (used by the gate: total spend looks good just because long-running ads spend more)")
    print(f"Typical error, model     {r['model_error']:.2f}x")
    print(f"Typical error, baseline  {r['baseline_error']:.2f}x")
    for name, ok in r["gate"].items():
        print(f"[{'PASS' if ok else 'FAIL'}] {name}")
    passed = all(r["gate"].values())
    print("GATE PASSED" if passed else "GATE FAILED")
    return 0 if passed else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).parent / "data"))

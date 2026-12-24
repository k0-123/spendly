import json
import math
import unittest
from datetime import date

import numpy as np

import political as p


def ad(i, **extra):
    return {"id": str(i), "page_id": "9", "ad_delivery_start_time": "2026-01-01", "spend": {"lower_bound": "100", "upper_bound": "499"},
            "impressions": {"lower_bound": "1000", "upper_bound": "4999"}, "currency": "INR", "publisher_platforms": ["facebook", "instagram"], **extra}


class Political(unittest.TestCase):
    def test_pages_until_the_last_one(self):
        seen = []

        def call(params, token):
            seen.append(params.get("after"))
            self.assertEqual(json.loads(params["ad_reached_countries"]), ["IN"])
            self.assertNotIn(token, json.dumps(params))
            last = params.get("after") == "b"
            return {"data": [ad(len(seen))], "paging": {"cursors": {"after": "b"}, **({} if last else {"next": "x"})}}
        rows, error = p.fetch("IN", "SECRET", call=call)
        self.assertEqual((len(rows), error, seen), (2, None, [None, "b"]))

    def test_error_keeps_what_was_read(self):
        def call(params, token):
            if "after" in params:
                raise p.ApiError("Meta error 613: limit")
            return {"data": [ad(1)], "paging": {"cursors": {"after": "b"}, "next": "x"}}
        rows, error = p.fetch("IN", "t", call=call)
        self.assertEqual(len(rows), 1)
        self.assertIn("613", error)

    def test_ranges_and_days(self):
        self.assertAlmostEqual(p.middle("100", "400"), 200)
        self.assertEqual(p.middle("0", "99"), 49.5)
        self.assertIsNone(p.middle("1000000", ""))
        rows = p.prepare([p.row(ad(1)), p.row(ad(2, ad_delivery_stop_time="2026-01-10")), p.row(ad(3, currency="USD"))], "INR", date(2026, 1, 31))
        self.assertEqual([r["days"] for r in rows], [31, 10])
        self.assertEqual(rows[0]["ads"], 2)

    def test_formula_matches_the_extension(self):
        # scenario.js: autoPerDay({days: 14, variants: 1, activeAds: 20}) is 500
        self.assertAlmostEqual(p.formula({"days": 14, "ads": 20}), 7000)

    def test_finds_a_real_pattern_and_reports_noise(self):
        rng = np.random.default_rng(0)
        def make(noise):
            rows = []
            for i in range(600):
                days, platforms = int(rng.integers(1, 90)), int(rng.integers(1, 5))
                spend = 40 * days * platforms * math.exp(rng.normal(0, noise))
                rows.append({"advertiser": str(i % 60), "days": days, "platforms": platforms, "ads": 10, "spend": spend, "views": spend / 0.05})
            return p.evaluate(rows)
        clean, noisy = make(0.1), make(1.5)
        key = "new fit (days, platforms, ads)"
        self.assertLess(clean[key][0], 1.15)
        self.assertGreater(noisy[key][0], 2)
        self.assertAlmostEqual(clean["cost per 1,000 views"], 50, places=3)

    def test_too_few_advertisers(self):
        with self.assertRaises(ValueError):
            p.evaluate([{"advertiser": "1", "days": 1, "platforms": 1, "ads": 1, "spend": 1, "views": 1}])


if __name__ == "__main__":
    unittest.main()

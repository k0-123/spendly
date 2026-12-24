"""Checks the test harness with synthetic data. Says nothing about real-world accuracy."""
import tempfile
import unittest
from pathlib import Path

import numpy as np

from accuracy import DataError, evaluate, folds, load, spearman


def synthetic(signal, advertisers=25, ads=16, seed=3):
    rng, rows = np.random.default_rng(seed), []
    for a in range(advertisers):
        active, offset = int(rng.integers(1, 200)), rng.normal(0, 0.3)
        for _ in range(ads):
            days, variants = int(rng.integers(1, 90)), int(rng.integers(1, 12))
            log_daily = 6 + offset + rng.normal(0, 0.4) + signal * (0.8 * np.log(variants) + 0.4 * np.log(active))
            rows.append({"advertiser": f"a{a}", "category": ["beauty", "home"][a % 2], "days": days,
                         "variants": variants, "active_ads": active, "spend": float(np.exp(log_daily) * days)})
    return rows


class Harness(unittest.TestCase):
    def test_passes_when_signals_predict_spend(self):
        r = evaluate(synthetic(1))
        self.assertTrue(all(r["gate"].values()), r)

    def test_no_daily_skill_when_signals_are_noise(self):
        r = evaluate(synthetic(0))
        self.assertLess(abs(r["spearman_daily"]), 0.3)
        self.assertGreater(r["model_error"], 0.95 * r["baseline_error"])
        self.assertGreater(r["spearman"], 0.5)  # run time alone does this, so the gate must not use it
        self.assertFalse(r["gate"]["daily-spend Spearman at least 0.5"])

    def test_small_sample_fails_gate(self):
        self.assertFalse(all(evaluate(synthetic(1, advertisers=5))["gate"].values()))

    def test_advertisers_never_leak_between_folds(self):
        rows = synthetic(1)
        tested = []
        for train, test in folds(rows, 10):
            self.assertFalse({rows[i]["advertiser"] for i in train} & {rows[i]["advertiser"] for i in test})
            tested += test
        self.assertEqual(sorted(tested), list(range(len(rows))))

    def test_spearman_handles_ties(self):
        self.assertAlmostEqual(spearman([1, 2, 2, 3], [10, 20, 20, 30]), 1)


class Loading(unittest.TestCase):
    def write(self, export, signals):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        d = Path(tmp.name)
        (d / "exports").mkdir()
        (d / "exports" / "shop.csv").write_text("\ufeffAd name,Amount spent (INR),Impressions\n" + export, encoding="utf-8")
        (d / "signals.csv").write_text(
            "advertiser,ad_name,category,start_date,end_date,variants,active_ads\n" + signals, encoding="utf-8")
        return d

    def test_joins_and_reports_skips(self):
        d = self.write('A,"1,500.50",9\nB,0,0\nC,5,5\n,1505.50,14\n',
                       "shop,A,Beauty,2026-01-01,2026-01-10,2,5\nshop,B,x,2026-01-01,2026-01-01,1,1\n")
        rows, notes = load(d)
        self.assertEqual((rows[0]["spend"], rows[0]["days"], rows[0]["category"]), (1500.5, 10, "beauty"))
        self.assertEqual(notes, {"zero spend": 1, "in an export but not in signals.csv": 1})

    def test_rejects_bad_data(self):
        good = "shop,A,x,2026-01-01,2026-01-02,1,1\n"
        for export, signals in [("A,1,1\nA,2,1\n", good), ("A,1,1\n", good + good),
                                ("A,1,1\n", "shop,A,x,2026-01-05,2026-01-02,1,1\n"),
                                ("A,1,1\n", "shop,A,x,05/01/2026,2026-01-02,1,1\n")]:
            with self.assertRaises(DataError):
                load(self.write(export, signals))


if __name__ == "__main__":
    unittest.main()

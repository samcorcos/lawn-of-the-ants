"""Standalone deterministic tests for tools.frontier_analysis."""

from __future__ import annotations

import json
from pathlib import Path
import subprocess
import sys
import unittest

from tools.frontier_analysis.analyze import (
    DEFAULT_BOOTSTRAP_SAMPLES,
    DEFAULT_BOOTSTRAP_SEED,
    DEFAULT_PRODUCTION_RIVALS,
    MIRRORS,
    SEATS,
    SPACINGS,
    VARIANTS,
    Row,
    ValidationError,
    analyze_csv_file,
    analyze_rows,
    main as cli_main,
    parse_csv_lines,
)

FIXTURE_PATH = Path(__file__).resolve().parent / "fixture.csv"


def make_balanced_rows(
    tune_maps: range | list[int],
    test_maps: range | list[int],
    rivals: tuple[str, ...] = ("rival_a",),
    test_score_fn=None,
    test_freeze_fn=None,
) -> list[Row]:
    rows: list[Row] = []

    def append_split(split: str, maps, is_test: bool) -> None:
        for m in maps:
            for d in SPACINGS:
                for rival in rivals:
                    for seat in SEATS:
                        for mirror in MIRRORS:
                            for v in VARIANTS:
                                if is_test and test_score_fn is not None:
                                    s2 = test_score_fn(m, d, rival, seat, mirror, v)
                                else:
                                    s2 = 1 if seat == 0 else 0
                                if is_test and test_freeze_fn is not None:
                                    fz = test_freeze_fn(m, d, rival, seat, mirror, v)
                                else:
                                    fz = 0
                                rows.append(
                                    Row(
                                        split=split,
                                        map_id=m,
                                        d=d,
                                        rival=rival,
                                        seat=seat,
                                        mirror=mirror,
                                        variant=v,
                                        score2=s2,
                                        freeze=fz,
                                    )
                                )

    append_split("tune", tune_maps, False)
    append_split("test", test_maps, True)
    return rows


class FrontierAnalysisTests(unittest.TestCase):
    def test_fixture_hand_calculated_expectations_and_no_production_pass(self) -> None:
        report = analyze_csv_file(FIXTURE_PATH)
        self.assertEqual(report["tune_summary"]["map_count"], 4)
        self.assertEqual(report["test_summary"]["map_count"], 8)
        self.assertEqual(report["test_summary"]["rivals"], ["ball_rush", "split_3x3"])

        agg = report["aggregate"]
        gates = agg["primary_gates"]
        self.assertAlmostEqual(gates["live_minus_blind"]["delta_pp"], 62.5, places=9)
        self.assertGreaterEqual(gates["live_minus_blind"]["ci_low_pp"], 50.0)
        self.assertLessEqual(gates["live_minus_blind"]["ci_high_pp"], 75.0)
        self.assertTrue(gates["live_minus_blind"]["meets_5pp_and_ci"])

        self.assertAlmostEqual(gates["live_minus_fixed"]["delta_pp"], 58.3333333333, places=7)
        self.assertGreater(gates["live_minus_fixed"]["ci_low_pp"], 0.0)
        self.assertTrue(gates["live_minus_fixed"]["meets_5pp_and_ci"])

        freeze = gates["live_ordinary_freeze"]
        self.assertEqual(freeze["frozen_count"], 1)
        self.assertEqual(freeze["total_count"], 96)
        self.assertAlmostEqual(freeze["freeze_pct"], 100.0 / 96.0, places=9)
        self.assertTrue(freeze["meets_10pct"])

        # Separate scout-only and blocking-deletion diagnostics
        scout = agg["scout_only_diagnostics"]
        self.assertAlmostEqual(scout["live_minus_no_scout"]["delta_pp"], 37.5, places=9)
        self.assertAlmostEqual(scout["no_scout_minus_blind"]["delta_pp"], 25.0, places=9)

        blocking = agg["blocking_deletion_diagnostics"]
        self.assertAlmostEqual(blocking["open_live_minus_open_blind"]["delta_pp"], 6.25, places=9)
        self.assertAlmostEqual(blocking["contest_reduction"]["delta_pp"], 56.25, places=9)

        # Per-spacing breakdown
        self.assertAlmostEqual(
            report["per_spacing"]["360"]["primary_gates"]["live_minus_fixed"]["delta_pp"],
            50.0,
            places=9,
        )
        self.assertAlmostEqual(
            report["per_spacing"]["560"]["primary_gates"]["live_minus_fixed"]["delta_pp"],
            62.5,
            places=9,
        )
        self.assertAlmostEqual(
            report["per_spacing"]["760"]["primary_gates"]["live_minus_fixed"]["delta_pp"],
            62.5,
            places=9,
        )

        # Per-rival breakdown
        self.assertAlmostEqual(
            report["per_rival"]["ball_rush"]["primary_gates"]["live_minus_fixed"]["delta_pp"],
            54.1666666667,
            places=7,
        )
        self.assertAlmostEqual(
            report["per_rival"]["split_3x3"]["primary_gates"]["live_minus_fixed"]["delta_pp"],
            62.5,
            places=9,
        )

        # Small fixture must never return a production pass
        verdict = report["verdict"]
        self.assertTrue(verdict["statistical_gates_passed"])
        self.assertFalse(verdict["production_sample_ok"])
        self.assertFalse(verdict["production_pass"])

    def test_determinism_across_runs(self) -> None:
        r1 = analyze_csv_file(FIXTURE_PATH)
        r2 = analyze_csv_file(FIXTURE_PATH)
        self.assertEqual(json.dumps(r1, sort_keys=True), json.dumps(r2, sort_keys=True))

    def test_draws_and_ties(self) -> None:
        # On 4 test maps, all rows have live=1 (draw=50%), blind=1 (draw=50%), fixed=0 (0%)
        # except map 101 seat=0 d=360 mirror=0 where live=2, blind=1 -> +50 pp on 1 of 12 rows.
        def score_fn(m, d, rival, seat, mirror, v):
            if v == "fixed":
                return 0
            if v == "live" and m == 101 and d == 360 and seat == 0 and mirror == 0:
                return 2
            return 1

        rows = make_balanced_rows([1, 2], [101, 102, 103, 104], test_score_fn=score_fn)
        rep = analyze_rows(rows, bootstrap_samples=1000)
        gates = rep["aggregate"]["primary_gates"]
        # 1 out of 48 pairs has +50 pp, rest 0 -> 50 / 48 pp
        self.assertAlmostEqual(gates["live_minus_blind"]["delta_pp"], 50.0 / 48.0, places=9)
        self.assertFalse(gates["live_minus_blind"]["meets_5pp_and_ci"])
        # fixed=0 everywhere, live=1 on 47 pairs and 2 on 1 pair -> 50 + 50/48 pp
        self.assertAlmostEqual(gates["live_minus_fixed"]["delta_pp"], 50.0 + 50.0 / 48.0, places=9)
        self.assertTrue(gates["live_minus_fixed"]["meets_5pp_and_ci"])

    def test_exact_5pp_and_ci_zero_boundaries(self) -> None:
        # 10 test maps * 12 pairs/map = 120 pairs.
        # Put +1 score2 (i.e. +50 pp) on 1 pair per map for maps 1..10 -> 10*50/120 = 4.1667 pp (FAIL)
        # Put +1 score2 on 12 pairs evenly across maps? Wait: 10 maps * 12 pairs = 120 pairs.
        # If every map has delta = +1 on 1 pair (4.167 pp) vs +2 on 1 pair -> 8.333 pp.
        # To get EXACT 5.000000 pp across 10 maps: 120 pairs * 5/50 = 12 score2 units.
        # Give maps 101..108 +1 unit each (8 units) and maps 109..110 +2 units each (4 units) = 12 units -> exact 5.0 pp!
        def exact_5pp_score(m, d, rival, seat, mirror, v):
            if v in ("blind", "fixed"):
                return 0
            if v == "live":
                if d == 360 and seat == 0 and mirror == 0:
                    return 1
                if m in (109, 110) and d == 560 and seat == 0 and mirror == 0:
                    return 1
            return 0

        rows_5 = make_balanced_rows(range(1, 3), range(101, 111), test_score_fn=exact_5pp_score)
        rep_5 = analyze_rows(rows_5, bootstrap_samples=2000)
        g5 = rep_5["aggregate"]["primary_gates"]
        self.assertAlmostEqual(g5["live_minus_blind"]["delta_pp"], 5.0, places=12)
        self.assertGreater(g5["live_minus_blind"]["ci_low_pp"], 0.0)
        self.assertTrue(g5["live_minus_blind"]["meets_5pp_and_ci"])

        # Just below 5.0 pp: 11 units out of 120 pairs = 4.583333 pp -> MUST FAIL
        def below_5pp_score(m, d, rival, seat, mirror, v):
            if v in ("blind", "fixed"):
                return 0
            if v == "live":
                if d == 360 and seat == 0 and mirror == 0:
                    return 1
                if m == 110 and d == 560 and seat == 0 and mirror == 0:
                    return 1
            return 0

        rows_below = make_balanced_rows(range(1, 3), range(101, 111), test_score_fn=below_5pp_score)
        rep_below = analyze_rows(rows_below, bootstrap_samples=2000)
        gb = rep_below["aggregate"]["primary_gates"]
        self.assertAlmostEqual(gb["live_minus_blind"]["delta_pp"], 11 * 50.0 / 120.0, places=12)
        self.assertGreater(gb["live_minus_blind"]["ci_low_pp"], 0.0)
        self.assertFalse(gb["live_minus_blind"]["meets_5pp_and_ci"])

        # Exact CI_low == 0.0 boundary: 8 maps at 0 delta, 2 maps at +600 score2-units?
        # P(all 10 draws from the 8 zero-maps) = (0.8)^10 = 10.74% > 2.5%, so CI_low == 0.0 exactly!
        def ci_zero_score(m, d, rival, seat, mirror, v):
            if v in ("blind", "fixed"):
                return 0
            if v == "live" and m in (109, 110):
                return 1
            return 0

        rows_ci0 = make_balanced_rows(range(1, 3), range(101, 111), test_score_fn=ci_zero_score)
        rep_ci0 = analyze_rows(rows_ci0, bootstrap_samples=4000)
        g0 = rep_ci0["aggregate"]["primary_gates"]["live_minus_blind"]
        # Mean delta = (2 * 12 * 50) / 120 = 10.0 pp >= 5.0, yet CI_low == 0.0 -> FAIL
        self.assertAlmostEqual(g0["delta_pp"], 10.0, places=9)
        self.assertEqual(g0["ci_low_pp"], 0.0)
        self.assertFalse(g0["meets_5pp_and_ci"])

    def test_exact_10pct_freeze_boundary_and_mirror_separation(self) -> None:
        # 10 test maps * 3 spacings * 1 rival * 2 seats = 60 ordinary (mirror=0) live games.
        # 6 frozen ordinary games = 10.000% (PASS). 7 frozen = 11.667% (FAIL).
        # Extra reflected (mirror=1) freezes must NOT affect the ordinary freeze gate.
        def freeze_6(m, d, rival, seat, mirror, v):
            if v == "live" and mirror == 0 and d == 360 and seat == 0 and m in range(101, 107):
                return 1
            if v == "live" and mirror == 1:
                return 1  # All reflected games frozen -> ignored by ordinary freeze gate
            return 0

        rows_pass = make_balanced_rows([1, 2], range(101, 111), test_freeze_fn=freeze_6)
        rep_pass = analyze_rows(rows_pass, bootstrap_samples=500)
        fg_pass = rep_pass["aggregate"]["primary_gates"]["live_ordinary_freeze"]
        self.assertEqual(fg_pass["frozen_count"], 6)
        self.assertEqual(fg_pass["total_count"], 60)
        self.assertEqual(fg_pass["freeze_pct"], 10.0)
        self.assertTrue(fg_pass["meets_10pct"])

        def freeze_7(m, d, rival, seat, mirror, v):
            if v == "live" and mirror == 0 and d == 360 and seat == 0 and m in range(101, 108):
                return 1
            return 0

        rows_fail = make_balanced_rows([1, 2], range(101, 111), test_freeze_fn=freeze_7)
        rep_fail = analyze_rows(rows_fail, bootstrap_samples=500)
        fg_fail = rep_fail["aggregate"]["primary_gates"]["live_ordinary_freeze"]
        self.assertEqual(fg_fail["frozen_count"], 7)
        self.assertAlmostEqual(fg_fail["freeze_pct"], 700.0 / 60.0, places=9)
        self.assertFalse(fg_fail["meets_10pct"])

    def test_one_influential_map_rejected_by_cluster_bootstrap(self) -> None:
        # 15 maps have 0 delta; 1 map (116) has +100 pp delta (live=2, blind=0, fixed=0).
        # Mean delta = 100 / 16 = +6.25 pp >= 5.0 pp, but map-cluster CI_low == 0.0 -> FAIL!
        def single_map_score(m, d, rival, seat, mirror, v):
            if v in ("blind", "fixed"):
                return 0
            if v == "live" and m == 116:
                return 2
            return 0

        rows = make_balanced_rows([1, 2], range(101, 117), test_score_fn=single_map_score)
        rep = analyze_rows(rows, bootstrap_samples=5000)
        g = rep["aggregate"]["primary_gates"]["live_minus_blind"]
        self.assertAlmostEqual(g["delta_pp"], 6.25, places=9)
        self.assertEqual(g["min_leave_one_map_out_pp"], 0.0)
        self.assertAlmostEqual(g["max_single_map_drop_pp"], 6.25, places=9)
        self.assertEqual(g["ci_low_pp"], 0.0)
        self.assertFalse(g["meets_5pp_and_ci"])
        self.assertFalse(rep["verdict"]["statistical_gates_passed"])

    def test_mirror_clustering_does_not_inflate_precision(self) -> None:
        # Verify that replicating identical outcomes across extra rivals/mirrors/seats
        # under the same map IDs produces the EXACT same map-cluster bootstrap CI
        # (because whole map IDs are resampled with mirrors, seats, and rivals together).
        def varied_map_score(m, d, rival, seat, mirror, v):
            if v in ("blind", "fixed"):
                return 0
            if v == "live":
                return 2 if m % 2 == 0 else 0
            return 0

        rows_one = make_balanced_rows([1, 2], range(101, 121), rivals=("r1",), test_score_fn=varied_map_score)
        rows_two = make_balanced_rows([1, 2], range(101, 121), rivals=("r1", "r2"), test_score_fn=varied_map_score)
        rep_one = analyze_rows(rows_one, bootstrap_samples=2000, bootstrap_seed=42)
        rep_two = analyze_rows(rows_two, bootstrap_samples=2000, bootstrap_seed=42)
        g1 = rep_one["aggregate"]["primary_gates"]["live_minus_blind"]
        g2 = rep_two["aggregate"]["primary_gates"]["live_minus_blind"]
        self.assertEqual(g1["pair_count"] * 2, g2["pair_count"])
        self.assertEqual(g1["delta_pp"], g2["delta_pp"])
        self.assertEqual(g1["ci_low_pp"], g2["ci_low_pp"])
        self.assertEqual(g1["ci_high_pp"], g2["ci_high_pp"])

    def test_production_sample_rivals_and_bootstrap_protocol(self) -> None:
        def win_all(m, d, rival, seat, mirror, v):
            return 2 if v == "live" else 0

        # 31 tune + 128 test -> NOT production pass
        r_31_128 = analyze_rows(
            make_balanced_rows(
                range(1, 32),
                range(1001, 1129),
                rivals=DEFAULT_PRODUCTION_RIVALS,
                test_score_fn=win_all,
            ),
            bootstrap_samples=500,
        )
        self.assertTrue(r_31_128["verdict"]["statistical_gates_passed"])
        self.assertFalse(r_31_128["verdict"]["production_sample_ok"])
        self.assertFalse(r_31_128["verdict"]["production_pass"])

        # 33 tune + 128 test (extra tuning map) -> NOT production pass
        r_33_128 = analyze_rows(
            make_balanced_rows(
                range(1, 34),
                range(1001, 1129),
                rivals=DEFAULT_PRODUCTION_RIVALS,
                test_score_fn=win_all,
            ),
            bootstrap_samples=200,
        )
        self.assertTrue(r_33_128["verdict"]["statistical_gates_passed"])
        self.assertFalse(r_33_128["verdict"]["production_sample_ok"])
        self.assertFalse(r_33_128["verdict"]["production_pass"])

        # 32 tune + 127 test -> NOT production pass
        r_32_127 = analyze_rows(
            make_balanced_rows(
                range(1, 33),
                range(1001, 1128),
                rivals=DEFAULT_PRODUCTION_RIVALS,
                test_score_fn=win_all,
            ),
            bootstrap_samples=200,
        )
        self.assertTrue(r_32_127["verdict"]["statistical_gates_passed"])
        self.assertFalse(r_32_127["verdict"]["production_sample_ok"])
        self.assertFalse(r_32_127["verdict"]["production_pass"])

        # 32 tune + 129 test (extra test map) -> NOT production pass
        r_32_129 = analyze_rows(
            make_balanced_rows(
                range(1, 33),
                range(1001, 1130),
                rivals=DEFAULT_PRODUCTION_RIVALS,
                test_score_fn=win_all,
            ),
            bootstrap_samples=200,
        )
        self.assertTrue(r_32_129["verdict"]["statistical_gates_passed"])
        self.assertFalse(r_32_129["verdict"]["production_sample_ok"])
        self.assertFalse(r_32_129["verdict"]["production_pass"])

        # Dropping one whole rival ("parked") from both tune and test -> NOT production pass
        r_missing_rival = analyze_rows(
            make_balanced_rows(
                range(1, 33),
                range(1001, 1129),
                rivals=("mobile",),
                test_score_fn=win_all,
            ),
            bootstrap_samples=200,
        )
        self.assertTrue(r_missing_rival["verdict"]["statistical_gates_passed"])
        self.assertTrue(r_missing_rival["verdict"]["production_sample_ok"])
        self.assertFalse(r_missing_rival["verdict"]["production_rivals_ok"])
        self.assertFalse(r_missing_rival["verdict"]["production_pass"])

        full_rows = make_balanced_rows(
            range(1, 33),
            range(1001, 1129),
            rivals=DEFAULT_PRODUCTION_RIVALS,
            test_score_fn=win_all,
        )

        # Exploratory bootstrap overrides work for diagnostics, but cannot pass production
        r_exploratory_samples = analyze_rows(full_rows, bootstrap_samples=200)
        self.assertTrue(r_exploratory_samples["verdict"]["statistical_gates_passed"])
        self.assertFalse(r_exploratory_samples["verdict"]["production_bootstrap_ok"])
        self.assertFalse(r_exploratory_samples["verdict"]["production_pass"])

        r_exploratory_seed = analyze_rows(
            full_rows,
            bootstrap_samples=200,
            bootstrap_seed=42,
        )
        self.assertTrue(r_exploratory_seed["verdict"]["statistical_gates_passed"])
        self.assertFalse(r_exploratory_seed["verdict"]["production_bootstrap_ok"])
        self.assertFalse(r_exploratory_seed["verdict"]["production_pass"])

        # One-draw bootstrap interval can never pass statistical or production gates
        r_one_draw = analyze_rows(full_rows, bootstrap_samples=1)
        self.assertFalse(r_one_draw["verdict"]["statistical_gates_passed"])
        self.assertFalse(r_one_draw["verdict"]["production_bootstrap_ok"])
        self.assertFalse(r_one_draw["verdict"]["production_pass"])

        # Exact 32 tune + 128 test + declared rivals + predeclared B=10000 & seed -> production pass
        r_prod = analyze_rows(full_rows)
        self.assertTrue(r_prod["verdict"]["statistical_gates_passed"])
        self.assertTrue(r_prod["verdict"]["production_sample_ok"])
        self.assertTrue(r_prod["verdict"]["production_rivals_ok"])
        self.assertTrue(r_prod["verdict"]["production_bootstrap_ok"])
        self.assertTrue(r_prod["verdict"]["production_pass"])

        # CLI --bootstrap-samples 1 --strict-production on full 32/128 CSV must exit 1
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            csv_path = Path(tmp) / "prod.csv"
            lines = ["split,map,d,rival,seat,mirror,variant,score2,freeze\n"]
            lines.extend(
                f"{r.split},{r.map_id},{r.d},{r.rival},{r.seat},{r.mirror},{r.variant},{r.score2},{r.freeze}\n"
                for r in full_rows
            )
            csv_path.write_text("".join(lines), encoding="utf-8")
            self.assertEqual(
                cli_main([str(csv_path), "--bootstrap-samples", "1", "--strict-production"]),
                1,
            )

    def test_validation_rejects_missing_duplicate_leaking_unmatched(self) -> None:
        base_rows = make_balanced_rows([1, 2], [101, 102], rivals=("r1", "r2"))

        # 1. Missing row (incomplete spacing/variant/seat/mirror)
        with self.assertRaises(ValidationError):
            analyze_rows(base_rows[:-1])

        # 2. Duplicate row
        with self.assertRaises(ValidationError):
            analyze_rows(base_rows + [base_rows[0]])

        # 3. Split leakage (map 1 appears in both tune and test)
        leaked = list(base_rows)
        leaked.extend(make_balanced_rows([], [1], rivals=("r1", "r2")))
        with self.assertRaises(ValidationError):
            analyze_rows(leaked)

        # 4. Missing tune or test split
        only_test = [r for r in base_rows if r.split == "test"]
        with self.assertRaises(ValidationError):
            analyze_rows(only_test)
        only_tune = [r for r in base_rows if r.split == "tune"]
        with self.assertRaises(ValidationError):
            analyze_rows(only_tune)

        # 5. Unmatched rival across splits
        tune_r1_only = [r for r in base_rows if not (r.split == "tune" and r.rival == "r2")]
        with self.assertRaises(ValidationError):
            analyze_rows(tune_r1_only)

        # 6. CSV parsing failures: bad header, bad field value, truncated row
        with self.assertRaises(ValidationError):
            parse_csv_lines(["split,map,d,rival,seat,mirror,variant,score2\n"])
        with self.assertRaises(ValidationError):
            parse_csv_lines(
                [
                    "split,map,d,rival,seat,mirror,variant,score2,freeze\n",
                    "test,101,400,r1,0,0,live,2,0\n",
                ]
            )
        with self.assertRaises(ValidationError):
            parse_csv_lines(
                [
                    "split,map,d,rival,seat,mirror,variant,score2,freeze\n",
                    "test,101,360,r1,0,0,live,3,0\n",
                ]
            )
        with self.assertRaises(ValidationError):
            parse_csv_lines(
                [
                    "split,map,d,rival,seat,mirror,variant,score2,freeze\n",
                    "test,101.5,360,r1,0,0,live,2,0\n",
                ]
            )

    def test_cli_fixture_and_error_exit_codes(self) -> None:
        repo_root = Path(__file__).resolve().parents[2]
        ok = subprocess.run(
            [
                sys.executable,
                "-m",
                "tools.frontier_analysis.analyze",
                str(FIXTURE_PATH),
                "--json",
            ],
            cwd=repo_root,
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(ok.returncode, 0, msg=ok.stderr)
        parsed = json.loads(ok.stdout)
        self.assertFalse(parsed["verdict"]["production_pass"])

        strict = subprocess.run(
            [
                sys.executable,
                "-m",
                "tools.frontier_analysis.analyze",
                str(FIXTURE_PATH),
                "--strict-production",
            ],
            cwd=repo_root,
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(strict.returncode, 1)

        missing = subprocess.run(
            [
                sys.executable,
                "-m",
                "tools.frontier_analysis.analyze",
                str(FIXTURE_PATH.with_name("nonexistent.csv")),
            ],
            cwd=repo_root,
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(missing.returncode, 2)


if __name__ == "__main__":
    unittest.main()

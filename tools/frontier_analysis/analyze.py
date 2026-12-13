"""Paired analysis and statistical gate checks for #81 frontier CSV v1 data.

Standard-library only. Validates frozen CSV v1 rows, checks split separation
and balanced pairing across maps, spacings, rivals, seats, mirrors, and
variants, and computes paired percentage-point deltas with deterministic
map-cluster 95% bootstrap confidence intervals.
"""

from __future__ import annotations

import argparse
import csv
from dataclasses import dataclass
from fractions import Fraction
import json
import math
from pathlib import Path
import re
import sys
from typing import Iterable, Sequence

CSV_HEADER = (
    "split",
    "map",
    "d",
    "rival",
    "seat",
    "mirror",
    "variant",
    "score2",
    "freeze",
)

SPLITS = ("tune", "test")
SPACINGS = (360, 560, 760)
SEATS = (0, 1)
MIRRORS = (0, 1)
VARIANTS = (
    "live",
    "no_scout",
    "blind",
    "fixed",
    "open_live",
    "open_blind",
)

PRODUCTION_TUNE_MAPS = 32
PRODUCTION_TEST_MAPS = 128
DEFAULT_PRODUCTION_RIVALS = ("mobile", "parked")
THRESHOLD_PP = 5
MAX_FREEZE_PCT = 10
DEFAULT_BOOTSTRAP_SAMPLES = 10_000
DEFAULT_BOOTSTRAP_SEED = 82_026_121_301

_SLUG_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*$")
_INT_RE = re.compile(r"^-?[0-9]+$")


class ValidationError(ValueError):
    """Raised when CSV schema, domain values, pairing, or splits are invalid."""


@dataclass(frozen=True)
class Row:
    split: str
    map_id: int
    d: int
    rival: str
    seat: int
    mirror: int
    variant: str
    score2: int
    freeze: int


@dataclass(frozen=True)
class DeltaSummary:
    name: str
    pair_count: int
    map_count: int
    delta_pp: float
    ci_low_pp: float
    ci_high_pp: float
    min_leave_one_map_out_pp: float
    max_single_map_drop_pp: float
    meets_5pp_and_ci: bool

    def to_dict(self) -> dict[str, object]:
        return {
            "name": self.name,
            "pair_count": self.pair_count,
            "map_count": self.map_count,
            "delta_pp": self.delta_pp,
            "ci_low_pp": self.ci_low_pp,
            "ci_high_pp": self.ci_high_pp,
            "min_leave_one_map_out_pp": self.min_leave_one_map_out_pp,
            "max_single_map_drop_pp": self.max_single_map_drop_pp,
            "meets_5pp_and_ci": self.meets_5pp_and_ci,
        }


@dataclass(frozen=True)
class FreezeSummary:
    scope: str
    frozen_count: int
    total_count: int
    freeze_pct: float
    meets_10pct: bool

    def to_dict(self) -> dict[str, object]:
        return {
            "scope": self.scope,
            "frozen_count": self.frozen_count,
            "total_count": self.total_count,
            "freeze_pct": self.freeze_pct,
            "meets_10pct": self.meets_10pct,
        }


@dataclass(frozen=True)
class SliceReport:
    label: str
    live_blind: DeltaSummary
    live_fixed: DeltaSummary
    scout_only: DeltaSummary
    surface_only: DeltaSummary
    open_live_blind: DeltaSummary
    contest_reduction: DeltaSummary
    live_open_live: DeltaSummary
    blind_open_blind: DeltaSummary
    live_ordinary_freeze: FreezeSummary
    live_reflected_freeze: FreezeSummary
    live_all_freeze: FreezeSummary

    def to_dict(self) -> dict[str, object]:
        return {
            "label": self.label,
            "primary_gates": {
                "live_minus_blind": self.live_blind.to_dict(),
                "live_minus_fixed": self.live_fixed.to_dict(),
                "live_ordinary_freeze": self.live_ordinary_freeze.to_dict(),
            },
            "scout_only_diagnostics": {
                "live_minus_no_scout": self.scout_only.to_dict(),
                "no_scout_minus_blind": self.surface_only.to_dict(),
            },
            "blocking_deletion_diagnostics": {
                "open_live_minus_open_blind": self.open_live_blind.to_dict(),
                "contest_reduction": self.contest_reduction.to_dict(),
                "live_minus_open_live": self.live_open_live.to_dict(),
                "blind_minus_open_blind": self.blind_open_blind.to_dict(),
            },
            "informational_freeze": {
                "live_reflected_freeze": self.live_reflected_freeze.to_dict(),
                "live_all_freeze": self.live_all_freeze.to_dict(),
            },
        }


class SplitMix64:
    """Deterministic 64-bit PRNG independent of Python version internals."""

    def __init__(self, seed: int) -> None:
        self.state = seed & 0xFFFFFFFFFFFFFFFF

    def next_u64(self) -> int:
        self.state = (self.state + 0x9E3779B97F4A7C15) & 0xFFFFFFFFFFFFFFFF
        z = self.state
        z = ((z ^ (z >> 30)) * 0xBF58476D1CE4E5B9) & 0xFFFFFFFFFFFFFFFF
        z = ((z ^ (z >> 27)) * 0x94D049BB133111EB) & 0xFFFFFFFFFFFFFFFF
        return z ^ (z >> 31)

    def randbelow(self, n: int) -> int:
        if n <= 0:
            raise ValueError("n must be positive")
        limit = (1 << 64) - ((1 << 64) % n)
        while True:
            r = self.next_u64()
            if r < limit:
                return r % n


def _parse_strict_int(raw: str, field: str, line_no: int) -> int:
    if not _INT_RE.fullmatch(raw):
        raise ValidationError(f"Line {line_no}: invalid integer for {field}: {raw!r}")
    return int(raw)


def _parse_row(raw_row: Sequence[str], line_no: int) -> Row:
    if len(raw_row) != len(CSV_HEADER):
        raise ValidationError(
            f"Line {line_no}: expected {len(CSV_HEADER)} fields, got {len(raw_row)}"
        )
    split, raw_map, raw_d, rival, raw_seat, raw_mirror, variant, raw_score2, raw_freeze = raw_row

    if split not in SPLITS:
        raise ValidationError(f"Line {line_no}: invalid split {split!r}")
    map_id = _parse_strict_int(raw_map, "map", line_no)
    d = _parse_strict_int(raw_d, "d", line_no)
    if d not in SPACINGS:
        raise ValidationError(f"Line {line_no}: invalid spacing d={d} (expected 360/560/760)")
    if not _SLUG_RE.fullmatch(rival):
        raise ValidationError(f"Line {line_no}: invalid rival slug {rival!r}")
    seat = _parse_strict_int(raw_seat, "seat", line_no)
    if seat not in SEATS:
        raise ValidationError(f"Line {line_no}: invalid seat {seat} (expected 0 or 1)")
    mirror = _parse_strict_int(raw_mirror, "mirror", line_no)
    if mirror not in MIRRORS:
        raise ValidationError(f"Line {line_no}: invalid mirror {mirror} (expected 0 or 1)")
    if variant not in VARIANTS:
        raise ValidationError(f"Line {line_no}: invalid variant {variant!r}")
    score2 = _parse_strict_int(raw_score2, "score2", line_no)
    if score2 not in (0, 1, 2):
        raise ValidationError(f"Line {line_no}: invalid score2 {score2} (expected 0, 1, or 2)")
    freeze = _parse_strict_int(raw_freeze, "freeze", line_no)
    if freeze not in (0, 1):
        raise ValidationError(f"Line {line_no}: invalid freeze {freeze} (expected 0 or 1)")

    return Row(
        split=split,
        map_id=map_id,
        d=d,
        rival=rival,
        seat=seat,
        mirror=mirror,
        variant=variant,
        score2=score2,
        freeze=freeze,
    )


def parse_csv_lines(lines: Iterable[str]) -> list[Row]:
    reader = csv.reader(lines)
    try:
        header = next(reader)
    except StopIteration as exc:
        raise ValidationError("Empty CSV input: missing header") from exc

    if tuple(header) != CSV_HEADER:
        raise ValidationError(
            f"Invalid CSV header {tuple(header)!r}; expected {CSV_HEADER!r}"
        )

    rows: list[Row] = []
    for line_no, raw_row in enumerate(reader, start=2):
        if not raw_row:
            raise ValidationError(f"Line {line_no}: blank CSV row is not allowed")
        rows.append(_parse_row(raw_row, line_no))

    if not rows:
        raise ValidationError("CSV contains header only and no data rows")
    return rows


def load_and_validate(
    rows: Sequence[Row],
) -> tuple[
    dict[tuple[int, int, str, int, int, str], Row],
    dict[tuple[int, int, str, int, int, str], Row],
    list[int],
    list[int],
    list[str],
]:
    by_split: dict[str, dict[tuple[int, int, str, int, int, str], Row]] = {
        "tune": {},
        "test": {},
    }
    maps_by_split: dict[str, set[int]] = {"tune": set(), "test": set()}
    rivals_by_split: dict[str, set[str]] = {"tune": set(), "test": set()}

    for row in rows:
        key = (row.map_id, row.d, row.rival, row.seat, row.mirror, row.variant)
        table = by_split[row.split]
        if key in table:
            raise ValidationError(
                f"Duplicate row for split={row.split}, key={key}"
            )
        table[key] = row
        maps_by_split[row.split].add(row.map_id)
        rivals_by_split[row.split].add(row.rival)

    if not maps_by_split["tune"]:
        raise ValidationError("Missing tune split rows")
    if not maps_by_split["test"]:
        raise ValidationError("Missing test split rows")

    leaked = sorted(maps_by_split["tune"] & maps_by_split["test"])
    if leaked:
        preview = ", ".join(str(m) for m in leaked[:5])
        raise ValidationError(
            f"Split leakage detected: {len(leaked)} map ID(s) appear in both tune and test ({preview})"
        )

    if rivals_by_split["tune"] != rivals_by_split["test"]:
        missing_in_test = sorted(rivals_by_split["tune"] - rivals_by_split["test"])
        missing_in_tune = sorted(rivals_by_split["test"] - rivals_by_split["tune"])
        raise ValidationError(
            "Unmatched rivals across splits: "
            f"missing_in_test={missing_in_test}, missing_in_tune={missing_in_tune}"
        )

    rivals = sorted(rivals_by_split["test"])

    for split_name in SPLITS:
        table = by_split[split_name]
        maps = sorted(maps_by_split[split_name])
        expected_count = len(maps) * len(SPACINGS) * len(rivals) * len(SEATS) * len(MIRRORS) * len(VARIANTS)
        if len(table) != expected_count:
            # Find the first missing cell for an actionable error message.
            for map_id in maps:
                for d in SPACINGS:
                    for rival in rivals:
                        for seat in SEATS:
                            for mirror in MIRRORS:
                                for variant in VARIANTS:
                                    k = (map_id, d, rival, seat, mirror, variant)
                                    if k not in table:
                                        raise ValidationError(
                                            f"Missing or unmatched row in split={split_name}: "
                                            f"map={map_id}, d={d}, rival={rival}, seat={seat}, "
                                            f"mirror={mirror}, variant={variant}"
                                        )
            raise ValidationError(
                f"Row count mismatch in split={split_name}: got {len(table)}, expected {expected_count}"
            )

    return (
        by_split["tune"],
        by_split["test"],
        sorted(maps_by_split["tune"]),
        sorted(maps_by_split["test"]),
        rivals,
    )


def _percentile(sorted_vals: Sequence[float], q_num: int, q_den: int) -> float:
    n = len(sorted_vals)
    if n == 0:
        raise ValueError("empty sample")
    if n == 1:
        return sorted_vals[0]
    pos = Fraction(q_num * (n - 1), q_den)
    lo = math.floor(pos)
    hi = math.ceil(pos)
    if lo == hi:
        return sorted_vals[lo]
    frac = float(pos - lo)
    return sorted_vals[lo] + frac * (sorted_vals[hi] - sorted_vals[lo])


def _summarize_delta(
    name: str,
    map_ids: Sequence[int],
    per_map_sum: Sequence[int],
    rows_per_map: int,
    bootstrap_samples: int,
    rng_seed: int,
) -> DeltaSummary:
    m_count = len(map_ids)
    total_pairs = m_count * rows_per_map
    total_sum = sum(per_map_sum)

    # Exact rational delta_pp = (total_sum / (2 * total_pairs)) * 100 = total_sum * 50 / total_pairs.
    exact_delta = Fraction(total_sum * 50, total_pairs)
    delta_pp = float(exact_delta)

    # Scale factor converting a sum of m_count sampled map cluster totals into percentage points.
    scale_denom = total_pairs

    if m_count == 1:
        ci_low = delta_pp
        ci_high = delta_pp
        min_lomo = delta_pp
        max_drop = 0.0
        ci_low_positive = bootstrap_samples >= 2 and total_sum > 0
    else:
        rng = SplitMix64(rng_seed)
        boot_sums = [0] * bootstrap_samples
        for b in range(bootstrap_samples):
            acc = 0
            for _ in range(m_count):
                acc += per_map_sum[rng.randbelow(m_count)]
            boot_sums[b] = acc
        boot_sums.sort()

        boot_pps = [s * 50.0 / scale_denom for s in boot_sums]
        ci_low = _percentile(boot_pps, 25, 1000)
        ci_high = _percentile(boot_pps, 975, 1000)

        if bootstrap_samples < 2:
            # A single bootstrap draw produces a degenerate point (ci_low == ci_high),
            # not a 95% confidence interval, so it cannot satisfy CI_low > 0.
            ci_low_positive = False
        else:
            # Exact strict > 0 check via linear interpolation on exact integer boot_sums.
            pos = Fraction(25 * (bootstrap_samples - 1), 1000)
            lo_i = math.floor(pos)
            hi_i = math.ceil(pos)
            if lo_i == hi_i:
                ci_low_positive = boot_sums[lo_i] > 0
            else:
                frac = pos - lo_i
                exact_lo_sum = Fraction(boot_sums[lo_i]) + frac * (
                    boot_sums[hi_i] - boot_sums[lo_i]
                )
                ci_low_positive = exact_lo_sum > 0

        lomo_denom = (m_count - 1) * rows_per_map
        lomo_vals = [
            float(Fraction((total_sum - s) * 50, lomo_denom)) for s in per_map_sum
        ]
        min_lomo = min(lomo_vals)
        max_drop = delta_pp - min_lomo

    meets_5pp = exact_delta >= THRESHOLD_PP and ci_low_positive

    return DeltaSummary(
        name=name,
        pair_count=total_pairs,
        map_count=m_count,
        delta_pp=delta_pp,
        ci_low_pp=ci_low,
        ci_high_pp=ci_high,
        min_leave_one_map_out_pp=min_lomo,
        max_single_map_drop_pp=max_drop,
        meets_5pp_and_ci=meets_5pp,
    )


def _summarize_freeze(scope: str, frozen_count: int, total_count: int) -> FreezeSummary:
    freeze_pct = float(Fraction(frozen_count * 100, total_count))
    meets_10pct = frozen_count * 100 <= MAX_FREEZE_PCT * total_count
    return FreezeSummary(
        scope=scope,
        frozen_count=frozen_count,
        total_count=total_count,
        freeze_pct=freeze_pct,
        meets_10pct=meets_10pct,
    )


def _evaluate_slice(
    label: str,
    table: dict[tuple[int, int, str, int, int, str], Row],
    map_ids: Sequence[int],
    spacings: Sequence[int],
    rivals: Sequence[str],
    bootstrap_samples: int,
    bootstrap_seed: int,
) -> SliceReport:
    rows_per_map = len(spacings) * len(rivals) * len(SEATS) * len(MIRRORS)

    comparisons: list[tuple[str, tuple[tuple[str, str, int], ...]]] = [
        ("live_minus_blind", (("live", "blind", 1),)),
        ("live_minus_fixed", (("live", "fixed", 1),)),
        ("live_minus_no_scout", (("live", "no_scout", 1),)),
        ("no_scout_minus_blind", (("no_scout", "blind", 1),)),
        ("open_live_minus_open_blind", (("open_live", "open_blind", 1),)),
        (
            "contest_reduction",
            (("live", "blind", 1), ("open_live", "open_blind", -1)),
        ),
        ("live_minus_open_live", (("live", "open_live", 1),)),
        ("blind_minus_open_blind", (("blind", "open_blind", 1),)),
    ]

    per_map_sums: dict[str, list[int]] = {name: [] for name, _ in comparisons}
    ord_frozen = 0
    ord_total = 0
    ref_frozen = 0
    ref_total = 0

    for map_id in map_ids:
        map_acc: dict[str, int] = {name: 0 for name, _ in comparisons}
        for d in spacings:
            for rival in rivals:
                for seat in SEATS:
                    for mirror in MIRRORS:
                        scores = {
                            v: table[(map_id, d, rival, seat, mirror, v)].score2
                            for v in VARIANTS
                        }
                        for name, terms in comparisons:
                            val = 0
                            for va, vb, sign in terms:
                                val += sign * (scores[va] - scores[vb])
                            map_acc[name] += val
                        live_row = table[(map_id, d, rival, seat, mirror, "live")]
                        if mirror == 0:
                            ord_total += 1
                            ord_frozen += live_row.freeze
                        else:
                            ref_total += 1
                            ref_frozen += live_row.freeze
        for name, _ in comparisons:
            per_map_sums[name].append(map_acc[name])

    # Derive distinct deterministic seeds per metric/slice so metrics don't reuse
    # identical draw streams while staying fully reproducible.
    summaries: dict[str, DeltaSummary] = {}
    for idx, (name, _) in enumerate(comparisons):
        slice_seed = bootstrap_seed ^ (hash_tag(label, name) + idx * 0x9E3779B9)
        summaries[name] = _summarize_delta(
            name=name,
            map_ids=map_ids,
            per_map_sum=per_map_sums[name],
            rows_per_map=rows_per_map,
            bootstrap_samples=bootstrap_samples,
            rng_seed=slice_seed,
        )

    return SliceReport(
        label=label,
        live_blind=summaries["live_minus_blind"],
        live_fixed=summaries["live_minus_fixed"],
        scout_only=summaries["live_minus_no_scout"],
        surface_only=summaries["no_scout_minus_blind"],
        open_live_blind=summaries["open_live_minus_open_blind"],
        contest_reduction=summaries["contest_reduction"],
        live_open_live=summaries["live_minus_open_live"],
        blind_open_blind=summaries["blind_minus_open_blind"],
        live_ordinary_freeze=_summarize_freeze(
            "live_ordinary (mirror=0)", ord_frozen, ord_total
        ),
        live_reflected_freeze=_summarize_freeze(
            "live_reflected (mirror=1)", ref_frozen, ref_total
        ),
        live_all_freeze=_summarize_freeze(
            "live_all (mirror=0+1)", ord_frozen + ref_frozen, ord_total + ref_total
        ),
    )


def hash_tag(label: str, name: str) -> int:
    """Stable FNV-1a 64-bit hash (unlike built-in hash(), invariant across runs)."""
    h = 0xCBF29CE484222325
    for byte in f"{label}:{name}".encode("utf-8"):
        h ^= byte
        h = (h * 0x100000001B3) & 0xFFFFFFFFFFFFFFFF
    return h


def _variant_mean_pct(
    table: dict[tuple[int, int, str, int, int, str], Row],
    variant: str,
) -> float:
    total = 0
    count = 0
    for key, row in table.items():
        if key[5] == variant:
            total += row.score2
            count += 1
    return float(Fraction(total * 50, count))


def _normalize_expected_rivals(expected_rivals: Sequence[str] | None) -> list[str]:
    if expected_rivals is None:
        return []
    cleaned = []
    for raw in expected_rivals:
        slug = raw.strip()
        if not slug or not _SLUG_RE.match(slug):
            raise ValidationError(f"Invalid declared rival slug {raw!r}")
        cleaned.append(slug)
    return sorted(set(cleaned))


def analyze_rows(
    rows: Sequence[Row],
    bootstrap_samples: int = DEFAULT_BOOTSTRAP_SAMPLES,
    bootstrap_seed: int = DEFAULT_BOOTSTRAP_SEED,
    expected_rivals: Sequence[str] | None = DEFAULT_PRODUCTION_RIVALS,
) -> dict[str, object]:
    if bootstrap_samples <= 0:
        raise ValueError("bootstrap_samples must be positive")

    declared_rivals = _normalize_expected_rivals(expected_rivals)
    tune_table, test_table, tune_maps, test_maps, rivals = load_and_validate(rows)

    aggregate = _evaluate_slice(
        label="aggregate",
        table=test_table,
        map_ids=test_maps,
        spacings=SPACINGS,
        rivals=rivals,
        bootstrap_samples=bootstrap_samples,
        bootstrap_seed=bootstrap_seed,
    )

    per_spacing = {
        str(d): _evaluate_slice(
            label=f"d={d}",
            table=test_table,
            map_ids=test_maps,
            spacings=(d,),
            rivals=rivals,
            bootstrap_samples=bootstrap_samples,
            bootstrap_seed=bootstrap_seed,
        ).to_dict()
        for d in SPACINGS
    }

    per_rival = {
        rival: _evaluate_slice(
            label=f"rival={rival}",
            table=test_table,
            map_ids=test_maps,
            spacings=SPACINGS,
            rivals=(rival,),
            bootstrap_samples=bootstrap_samples,
            bootstrap_seed=bootstrap_seed,
        ).to_dict()
        for rival in rivals
    }

    statistical_gates_passed = (
        aggregate.live_blind.meets_5pp_and_ci
        and aggregate.live_fixed.meets_5pp_and_ci
        and aggregate.live_ordinary_freeze.meets_10pct
    )
    production_sample_ok = (
        len(tune_maps) == PRODUCTION_TUNE_MAPS and len(test_maps) == PRODUCTION_TEST_MAPS
    )
    production_rivals_ok = bool(declared_rivals) and rivals == declared_rivals
    production_bootstrap_ok = (
        bootstrap_samples == DEFAULT_BOOTSTRAP_SAMPLES
        and bootstrap_seed == DEFAULT_BOOTSTRAP_SEED
    )
    production_pass = (
        statistical_gates_passed
        and production_sample_ok
        and production_rivals_ok
        and production_bootstrap_ok
    )

    tune_summary = {
        "map_count": len(tune_maps),
        "row_count": len(tune_table),
        "mean_pct": {v: _variant_mean_pct(tune_table, v) for v in VARIANTS},
    }

    test_summary = {
        "map_count": len(test_maps),
        "row_count": len(test_table),
        "spacings": list(SPACINGS),
        "rivals": rivals,
        "mean_pct": {v: _variant_mean_pct(test_table, v) for v in VARIANTS},
    }

    return {
        "schema": "frontier-csv-v1",
        "bootstrap_samples": bootstrap_samples,
        "bootstrap_seed": bootstrap_seed,
        "thresholds": {
            "exact_tune_maps": PRODUCTION_TUNE_MAPS,
            "exact_test_maps": PRODUCTION_TEST_MAPS,
            "declared_production_rivals": declared_rivals,
            "required_bootstrap_samples": DEFAULT_BOOTSTRAP_SAMPLES,
            "required_bootstrap_seed": DEFAULT_BOOTSTRAP_SEED,
            "min_delta_pp": THRESHOLD_PP,
            "require_ci_low_gt_zero": True,
            "max_live_ordinary_freeze_pct": MAX_FREEZE_PCT,
        },
        "tune_summary": tune_summary,
        "test_summary": test_summary,
        "aggregate": aggregate.to_dict(),
        "per_spacing": per_spacing,
        "per_rival": per_rival,
        "verdict": {
            "statistical_gates_passed": statistical_gates_passed,
            "production_sample_ok": production_sample_ok,
            "production_rivals_ok": production_rivals_ok,
            "production_bootstrap_ok": production_bootstrap_ok,
            "production_pass": production_pass,
            "note": (
                "Verdict evaluates primary statistical gates only (live - blind, "
                "live - fixed, and live ordinary freeze); demonstrating an actual "
                "decision reversal, scout contribution, and blocking value remains "
                "with #81. Synthetic or small fixtures test analysis mechanics only."
            ),
        },
    }


def analyze_csv_file(
    path: str | Path,
    bootstrap_samples: int = DEFAULT_BOOTSTRAP_SAMPLES,
    bootstrap_seed: int = DEFAULT_BOOTSTRAP_SEED,
    expected_rivals: Sequence[str] | None = DEFAULT_PRODUCTION_RIVALS,
) -> dict[str, object]:
    with Path(path).open("r", encoding="utf-8", newline="") as handle:
        rows = parse_csv_lines(handle)
    return analyze_rows(
        rows,
        bootstrap_samples=bootstrap_samples,
        bootstrap_seed=bootstrap_seed,
        expected_rivals=expected_rivals,
    )


def _fmt_delta(d: dict[str, object]) -> str:
    return (
        f"{d['delta_pp']:+.2f} pp "
        f"(95% CI [{d['ci_low_pp']:+.2f}, {d['ci_high_pp']:+.2f}], "
        f"LOMO min {d['min_leave_one_map_out_pp']:+.2f}, "
        f"n_pairs={d['pair_count']}, maps={d['map_count']})"
    )


def format_report(report: dict[str, object]) -> str:
    tune = report["tune_summary"]
    test = report["test_summary"]
    agg = report["aggregate"]
    gates = agg["primary_gates"]
    scout = agg["scout_only_diagnostics"]
    open_diag = agg["blocking_deletion_diagnostics"]
    verdict = report["verdict"]

    thresholds = report["thresholds"]
    lines = [
        f"Frontier Paired Analysis ({report['schema']})",
        f"Tune maps: {tune['map_count']} (exact {PRODUCTION_TUNE_MAPS}) | "
        f"Test maps: {test['map_count']} (exact {PRODUCTION_TEST_MAPS}) | "
        f"Spacings: {test['spacings']} | Rivals: {test['rivals']}",
        f"Bootstrap: B={report['bootstrap_samples']} map-cluster resamples (seed={report['bootstrap_seed']})",
        "",
        "== Aggregate (test split) ==",
        f"  [Gate] live - blind >= +5.00 pp & CI_low > 0: "
        f"{'PASS' if gates['live_minus_blind']['meets_5pp_and_ci'] else 'FAIL'} | "
        f"{_fmt_delta(gates['live_minus_blind'])}",
        f"  [Gate] live - fixed >= +5.00 pp & CI_low > 0: "
        f"{'PASS' if gates['live_minus_fixed']['meets_5pp_and_ci'] else 'FAIL'} | "
        f"{_fmt_delta(gates['live_minus_fixed'])}",
        f"  [Gate] live ordinary freeze <= 10.00%: "
        f"{'PASS' if gates['live_ordinary_freeze']['meets_10pct'] else 'FAIL'} | "
        f"{gates['live_ordinary_freeze']['frozen_count']}/{gates['live_ordinary_freeze']['total_count']} "
        f"({gates['live_ordinary_freeze']['freeze_pct']:.2f}%)",
        "",
        "== Scout-only Diagnostics (separate) ==",
        f"  live - no_scout:    {_fmt_delta(scout['live_minus_no_scout'])}",
        f"  no_scout - blind:   {_fmt_delta(scout['no_scout_minus_blind'])}",
        "",
        "== Blocking-deletion Diagnostics (separate) ==",
        f"  open_live - open_blind: {_fmt_delta(open_diag['open_live_minus_open_blind'])}",
        f"  contest_reduction:      {_fmt_delta(open_diag['contest_reduction'])}",
        "",
        "== Per Spacing ==",
    ]

    for d_key in sorted(report["per_spacing"], key=int):
        sl = report["per_spacing"][d_key]
        g = sl["primary_gates"]
        s = sl["scout_only_diagnostics"]
        o = sl["blocking_deletion_diagnostics"]
        lines.append(
            f"  d={d_key}: "
            f"live-blind={_fmt_delta(g['live_minus_blind'])} | "
            f"live-fixed={_fmt_delta(g['live_minus_fixed'])} | "
            f"scout={s['live_minus_no_scout']['delta_pp']:+.2f} pp | "
            f"open={o['open_live_minus_open_blind']['delta_pp']:+.2f} pp | "
            f"ord_freeze={g['live_ordinary_freeze']['freeze_pct']:.2f}%"
        )

    lines.append("")
    lines.append("== Per Rival ==")
    for rival_key in sorted(report["per_rival"]):
        sl = report["per_rival"][rival_key]
        g = sl["primary_gates"]
        s = sl["scout_only_diagnostics"]
        o = sl["blocking_deletion_diagnostics"]
        lines.append(
            f"  rival={rival_key}: "
            f"live-blind={_fmt_delta(g['live_minus_blind'])} | "
            f"live-fixed={_fmt_delta(g['live_minus_fixed'])} | "
            f"scout={s['live_minus_no_scout']['delta_pp']:+.2f} pp | "
            f"open={o['open_live_minus_open_blind']['delta_pp']:+.2f} pp | "
            f"ord_freeze={g['live_ordinary_freeze']['freeze_pct']:.2f}%"
        )

    lines.extend(
        [
            "",
            f"Primary statistical gates (live - blind, live - fixed, freeze): "
            f"{'PASS' if verdict['statistical_gates_passed'] else 'FAIL'}",
            f"Production sample requirement (exact 32 tune / 128 test): "
            f"{'PASS' if verdict['production_sample_ok'] else 'FAIL'}",
            f"Production declared rivals ({thresholds['declared_production_rivals']}): "
            f"{'PASS' if verdict['production_rivals_ok'] else 'FAIL'}",
            f"Production bootstrap protocol (B={DEFAULT_BOOTSTRAP_SAMPLES}, seed={DEFAULT_BOOTSTRAP_SEED}): "
            f"{'PASS' if verdict['production_bootstrap_ok'] else 'FAIL'}",
            f"Production pass: {'PASS' if verdict['production_pass'] else 'FAIL'}",
            f"Note: {verdict['note']}",
        ]
    )
    return "\n".join(lines)


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Validate and analyze #81 paired frontier CSV v1 outcomes."
    )
    parser.add_argument("csv_path", type=Path, help="Path to frozen CSV v1 file")
    parser.add_argument(
        "--json",
        action="store_true",
        help="Emit machine-readable JSON instead of text summary",
    )
    parser.add_argument(
        "--bootstrap-samples",
        type=int,
        default=DEFAULT_BOOTSTRAP_SAMPLES,
        help=f"Map-cluster bootstrap resamples (default {DEFAULT_BOOTSTRAP_SAMPLES})",
    )
    parser.add_argument(
        "--seed",
        type=int,
        default=DEFAULT_BOOTSTRAP_SEED,
        help="Deterministic SplitMix64 seed",
    )
    parser.add_argument(
        "--expected-rivals",
        type=str,
        default=",".join(DEFAULT_PRODUCTION_RIVALS),
        help=(
            "Comma-separated declared production rival slugs "
            f"(default {','.join(DEFAULT_PRODUCTION_RIVALS)})"
        ),
    )
    parser.add_argument(
        "--strict-gates",
        action="store_true",
        help="Exit 1 if primary statistical gates fail",
    )
    parser.add_argument(
        "--strict-production",
        action="store_true",
        help="Exit 1 unless production_pass is True",
    )
    args = parser.parse_args(argv)

    try:
        expected_rivals = [part.strip() for part in args.expected_rivals.split(",")]
        if not expected_rivals or any(not r for r in expected_rivals):
            raise ValidationError("--expected-rivals must contain non-empty rival slugs")
        report = analyze_csv_file(
            args.csv_path,
            bootstrap_samples=args.bootstrap_samples,
            bootstrap_seed=args.seed,
            expected_rivals=expected_rivals,
        )
    except (OSError, ValidationError, ValueError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 2

    if args.json:
        print(json.dumps(report, indent=2, sort_keys=True))
    else:
        print(format_report(report))

    if args.strict_production and not report["verdict"]["production_pass"]:
        return 1
    if args.strict_gates and not report["verdict"]["statistical_gates_passed"]:
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

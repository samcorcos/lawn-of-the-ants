"""Inspect tuning rows only. Formal evaluation belongs to the paired analysis."""

import csv
import sys
from pathlib import Path
import itertools

variants = ("live", "no_scout", "blind", "fixed", "open_live", "open_blind")
path = Path(sys.argv[1])
with (path / "pairs.csv").open() as f:
    rows = list(csv.DictReader(f))
keys = ("map", "d", "rival", "seat", "mirror", "variant")
expected = set(
    itertools.product(
        map(str, range(32)),
        ("360", "560", "760"),
        ("mobile", "parked"),
        "01",
        "01",
        variants,
    )
)
assert len(rows) == len(expected) and all(r["split"] == "tune" for r in rows)
assert {tuple(r[k] for k in keys) for r in rows} == expected
assert all(r["score2"] in ("0", "1", "2") and r["freeze"] in ("0", "1") for r in rows)
bycase = {tuple(r[k] for k in keys): int(r["score2"]) for r in rows}
for spacing in ("360", "560", "760", None):
    samples = [r for r in rows if not spacing or r["d"] == spacing]
    scores = []
    for v in variants:
        values = [int(r["score2"]) for r in samples if r["variant"] == v]
        scores.append(f"{50 * sum(values) / len(values):.2f}")
    freezes = [
        int(r["freeze"])
        for r in samples
        if r["variant"] == "live" and r["mirror"] == "0"
    ]
    print(
        spacing or "all",
        dict(zip(variants, scores)),
        "freeze",
        sum(freezes),
        "/",
        len(freezes),
    )
    if spacing:
        for left, right in [("fixed", "live"), ("live", "no_scout")]:
            examples = [
                k[:-1]
                for k in sorted(bycase)
                if k[1] == spacing
                and k[-1] == left
                and bycase[k] == 2
                and bycase[k[:-1] + (right,)] == 0
            ]
            print(
                left, "wins vs", right, "loses", len(examples), "example", examples[:1]
            )

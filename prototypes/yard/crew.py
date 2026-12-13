"""Compare staffing policies in the two paired panels from standing.rs."""
import csv
from itertools import combinations
from statistics import mean, stdev
from sys import argv

MODES = ("Manual", "Bulk", "Single", "Rest")
KEYS = ("plan", "seed", "side", "interval_ticks", "mode")


def load(path):
    data = {}
    with open(path, newline="") as f:
        for row in csv.DictReader(f):
            key = tuple(row[k] for k in KEYS)
            if key in data:
                raise ValueError(f"Repeated row {key}")
            data[key] = row
    return data


def report(group, name):
    print(name)
    print("mode    left right draw  inputs  edits   auto  empty  sites")
    for mode in MODES:
        rows = group[mode]
        print(f"{mode:7s}",
              *(f"{sum(r['result'] == '1' for r in rows[i::2]):4d}" for i in (0, 1)),
              f"{sum(r['result'] == '5' for r in rows):5d}",
              *(f"{mean(float(r[k]) for r in rows):6.2f}"
                for k in ("orders", "route_orders", "moves", "empty_worker_seconds", "seen")))
    print("change            gained lost delta_pp  SE_pp edit_delta  left_win left_loss")
    for a, b in combinations(MODES, 2):
        pairs = list(zip(group[a], group[b], strict=True))
        gained = [int(after["result"] == "1") - int(before["result"] == "1")
                  for before, after in pairs]
        maps = [(x + y) / 2 for x, y in zip(gained[::2], gained[1::2], strict=True)]
        shift = mean(int(q["route_orders"]) - int(p["route_orders"]) for p, q in pairs)
        examples = [next((p["seed"] for p, q in pairs if p["side"] == "0"
                          and p["result"] == old and q["result"] == new), "-")
                    for old, new in (("4", "1"), ("1", "4"))]
        print(f"{a+' to '+b:17s} {gained.count(1):6d} {gained.count(-1):4d}",
              f"{100*mean(maps):8.2f} {100*stdev(maps)/len(maps)**.5:6.2f}",
              f"{shift:10.2f} {examples[0]:>9s} {examples[1]:>9s}")
    print()


if __name__ == "__main__":
    data = load(argv[1] if len(argv) > 1 else "crew.csv")
    if len(argv) > 2:
        previous = load(argv[2])
        overlap = set(previous) & set(data)
        assert len(overlap) == 1024
        assert all(previous[k] == data[k] for k in overlap)
        print("Verified all 1,024 overlapping Manual and Rest rows.")
    for start in (256, 320):
        for plan in ("Sweep", "Ring"):
            for ticks in (15, 60):
                rows = {mode: [data[plan, str(seed), str(side), str(ticks), mode]
                               for seed in range(start, start + 64) for side in (0, 1)]
                        for mode in MODES}
                report(rows, f"{start}–{start+63} {plan} every {ticks/30:.1f} s")

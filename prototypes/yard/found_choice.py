"""Score branch selections with paired uncertainty at the map level."""
import csv
import math
import sys
from collections import Counter, defaultdict
from statistics import mean, median, stdev

RULES = {
    'plum': lambda r: r['frontier_plum'] >= 28,
    'low': lambda r: r['sugar'] < 35,
    'both': lambda r: r['sugar'] < 35 and r['frontier_plum'] >= 28,
    'early': lambda r: r['at'] <= 30 * 28,
    'clear': lambda r: r['rival'] == 0,
}


def compare(rows, choices, control):
    gains = losses = 0
    per_map = defaultdict(list)
    for r, selected, other in zip(rows, choices, control):
        gain = int(selected == 1) - int(other == 1)
        gains += gain == 1
        losses += gain == -1
        per_map[r['seed']].append(gain)
    # A yard's two seats share geometry. Estimate variability across maps.
    effects = [mean(xs) for xs in per_map.values()]
    half = 196 * stdev(effects) / math.sqrt(len(effects))
    return f'{gains}/{losses} ({100 * mean(effects):+.1f} ±{half:.1f} pp)'


def report(rows, pace, age, branch):
    subset = [r for r in rows if r['age'] == age and r['pace'] == pace]
    print('Rival pace', pace, 'age', age, 'launch', branch, 'starts', len(subset))
    proposals = [r['at'] / 30 for r in subset if r['at']]
    print('decisions', len(proposals), 'median time', median(proposals) if proposals else '-',
          'delayed legal', sum(r['sent'] for r in subset))
    go = [r[branch] for r in subset]
    stay = [r['stay'] for r in subset]
    print('always', Counter(go), 'never', Counter(stay))
    for name, rule in RULES.items():
        # The cue selects a complete branch from a common history, once.
        chosen = [r[branch] if rule(r) else r['stay'] for r in subset]
        print(name, 'accepted', sum(rule(r) and r['at'] != 0 for r in subset),
              'wins', chosen.count(1), 'draws', chosen.count(5),
              'vs launch', compare(subset, chosen, go),
              'vs stay', compare(subset, chosen, stay))


def main(path):
    with open(path, encoding='utf-8') as f:
        rows = [{k: int(v) for k, v in r.items()} for r in csv.DictReader(f)]
    seeds = {r['seed'] for r in rows}
    keys = {(r['seed'], r['seat'], r['age'], r['pace']) for r in rows}
    expected = {(s, i, a, p) for s in seeds for i in (0, 1)
                for a in (0, 2, 4) for p in (15, 60)}
    if len(seeds) < 2 or keys != expected or len(keys) != len(rows):
        raise ValueError('Expected both seats, both paces and three cues on at least two maps')
    for pace in (15, 60):
        for age, branch in [(4, 'go'), (2, 'go'), (0, 'go'), (0, 'late')]:
            report(rows, pace, age, branch)


if __name__ == '__main__':
    main(sys.argv[1])

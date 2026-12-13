"""Offline comparison of paired, correlated tuning runs. No test set inputs."""
import csv
import subprocess
from collections import Counter, defaultdict
from itertools import combinations, product
from pathlib import Path

root = Path(__file__).resolve().parent
out = root / 'target'


def read(name):
    with (out / name).open() as handle:
        yield from csv.DictReader(handle)


def case(row):
    return tuple(int(row[k]) for k in ('map', 'd', 'seat', 'mirror'))


table = defaultdict(lambda: defaultdict(dict))
for filename in ('results.csv', 'champions.csv'):
    for row in read(filename):
        cell = table[case(row)][row['rival']]
        assert row['plan'] not in cell
        cell[row['plan']] = int(row['score2'])

assert set(table) == set(product(range(32), (360, 560, 760), range(2), range(2)))
first = table[0, 360, 0, 0]
rivals = list(first)
plans = list(first[rivals[0]])
assert len(rivals) == 10 and len(plans) == 60
for data in table.values():
    assert list(data) == rivals and all(list(d) == plans for d in data.values())


def classify(pairs):
    if any(max(side) < 2 for side in zip(*pairs)):
        return 'unbeatable'
    if (2, 2) in pairs:
        return 'both'
    if (1, 2) in pairs or (2, 1) in pairs:
        return 'win_draw'
    if (1, 1) in pairs:
        return 'draw_draw'
    return 'forced_loss'


def compare(n):
    totals = Counter()
    cases = {}
    with (out / 'disjoint.csv').open('w') as f:
        for a, b in combinations(rivals[:n], 2):
            common = Counter()
            joint_wins = 0
            for key, data in table.items():
                replies = {p: (data[a][p], data[b][p]) for p in plans}
                kind = classify(list(replies.values()))
                totals[kind] += 1
                common.update({p: sum(pair) for p, pair in replies.items()})
                joint_wins += kind == 'both'
                if kind in ('both', 'unbeatable'):
                    continue
                cases[key, a, b] = kind
                wins = [':'.join(p for p in plans if data[r][p] == 2) for r in (a, b)]
                print(*key, a, b, kind, *wins, sep=',', file=f)
            best = max(plans, key=common.get)
            scores = Counter(row[r][best] for row in table.values() for r in (a, b))
            print(a, b, joint_wins, best, scores, round(100 * common[best] / 1536, 2))
    print(n, totals)
    name = f'timing-{n}.csv'
    with (out / name).open('w') as target:
        subprocess.run([out / 'timing'], cwd=root, stdout=target, check=True)
    # A pair needs only one timely choice among all its winning replies.
    raw, lead, scout, seen = set(), set(), set(), set()
    count = 0
    for row in read(name):
        count += 1
        key = case(row), row['rivalA'], row['rivalB']
        seen.add(key)
        command = int(row['branch'])
        if command >= int(row['economics']):
            continue
        if int(row['raw']) <= command:
            raw.add(key)
        if int(row['raw']) + 60 <= command:
            lead.add(key)
        if int(row['coarse']) + 120 <= command < int(row['passive']):
            scout.add(key)
    assert seen == set(cases)
    assert not any(cases[k] == 'forced_loss' for k in raw)
    print('Reply pairs, timely, one command lead, scout count lead', count, len(raw), len(lead), len(scout))
    return totals['forced_loss'], count, len(raw), len(scout)


assert compare(6) == (10, 35156, 171, 32)
assert compare(10) == (16, 69538, 387, 32)
branches = list(read('branch.csv'))
assert len(branches) == 4 * 384 * 3
for row in branches:
    assert int(row['score2']) == table[case(row)][row['rival']][row['pick']]

for direction in ('012', '210'):
    group = [r for r in branches if direction in r['rival']]
    live = [r for r in group if r['mask'] == 'Live']
    best = max(plans, key=lambda p: sum(table[case(r)][r['rival']][p] for r in live))
    deltas = Counter()
    for r in live:
        deltas[int(r['map'])] += int(r['score2']) - table[case(r)][r['rival']][best]
    for mask in ('Live', 'NoScout', 'Blind'):
        scores = [int(r['score2']) for r in group if r['mask'] == mask]
        assert len(scores) == 768
        print(direction, mask, round(50 * sum(scores) / len(scores), 2))
    print('Best fixed', best, 'seed signs', Counter((v > 0) - (v < 0) for v in deltas.values()))

example = {(x['rival'], x['mask']): int(x['score2']) for x in branches if case(x) == (5, 360, 0, 0)}
for mask, expected in [('Live', [2, 2]), ('NoScout', [0, 2]), ('Blind', [0, 2])]:
    assert [example[r, mask] for r in ('500-012-early', '600-012-early')] == expected

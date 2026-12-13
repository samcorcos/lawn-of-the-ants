"""Compare blind policies against a single count-driven choice at tick 720."""

import csv
import sys
from itertools import product

BRANCHES = {
    "script": ("North", "Center"),
    "auto": ("420-021-early", "420-120-early"),
    "both": ("420-012-early", "420-102-early"),
    "equal": ("330-012-early", "330-102-early"),
}
ARMS = ("live", "presence", "passive", "blind")
SPACINGS = ("360", "560", "760")
HEADER = "map,d,seat,mirror,rival,live,presence,passive,blind,plan,score,frozen,t,skipped,hatched"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read_games(stream):
    reader = csv.reader(stream)
    require(next(reader, None) == HEADER.split(","), "unexpected header")
    games = {}
    choices = {}
    for row in reader:
        m, d, seat, mirror, rival, *values = row
        live, presence, passive, blind, plan, score, frozen, tick, skipped, hatched = values
        key = d, m, seat, mirror, rival
        game = games.setdefault(key, {})
        require(plan not in game, "duplicate plan")
        require(score in ("0", "1", "2") and 720 < int(tick) <= 9000, "invalid result")
        require(all(v in ("true", "false") for v in (frozen, skipped, hatched)), "invalid flag")
        game[plan] = int(score), frozen == "true", skipped == "true", hatched == "true"
        arms = tuple(map(int, (live, presence, passive, blind)))
        require(blind == "0" and set(arms) <= {0, 1}, "unknown opening")
        require(choices.setdefault(key, arms) == arms, "choice changed across continuations")

    expected = product(SPACINGS, map(str, range(32)), ("0", "1"), ("false", "true"), ("6", "7"))
    require(set(games) == set(expected), "expected the full 32-map tuning set")
    menu = sorted(next(iter(games.values())))
    require(len(menu) == 67, "unexpected plan count")
    for key, game in games.items():
        require(sorted(game) == menu, "different plans between starts")
        # The branch is chosen once from the prefix. Subsequent play never
        # consults the other branch, so the two continuations can be reused.
        for label, sites in BRANCHES.items():
            for arm, i in zip(ARMS, choices[key]):
                game[label + "-" + arm] = game[sites[i]]
    return games, choices, menu


def wins_both(a, b, plan):
    return a[plan][0] == b[plan][0] == 2


def report(spacing, games, choices, menu):
    keys = [key for key in games if spacing in (key[0], "all")]
    rows = [games[k] for k in keys]
    pairs = [(games[k], games[k[:-1] + ("7",)]) for k in keys if k[-1] == "6"]
    best = max(menu, key=lambda plan: sum(row[plan][0] for row in rows))
    switches = list(map(sum, zip(*(choices[key] for key in keys))))
    print(spacing, len(rows), "games, best", best, "N->C live/presence/passive/blind", *switches)
    print("reply             W   D   L freeze skips hatchW score%")
    display = [
        "script-live", "script-presence", "script-passive", "script-blind", "Center", "Both",
        "auto-live", "auto-presence", "auto-passive", "auto-blind", "420-120-early",
        "both-live", "both-blind", "equal-live", "equal-blind", "330-102-early", "222-210-early", best,
    ]
    for name in dict.fromkeys(display):
        scores, freezes, skips, hatches = zip(*(row[name] for row in rows))
        w, d, loss = (scores.count(i) for i in (2, 1, 0))
        finished = sum(ok and score == 2 for ok, score in zip(hatches, scores))
        print(f"{name:16} {w:3} {d:3} {loss:3} {sum(freezes):4} {sum(skips):5} "
              f"{finished:6} {50 * sum(scores) / len(rows):6.2f}")

    shared = [(a, b) for a, b in pairs if any(wins_both(a, b, k) for k in menu)]
    print("pairs", len(pairs), "both beaten by best", sum(wins_both(a, b, best) for a, b in pairs),
          "any single plan", len(shared))
    for label in ("script", "auto"):
        arm = label + "-live"
        north, center = BRANCHES[label]
        reverse = [(a, b) for a, b in pairs if a[north][0] == b[center][0] == 2
                   and a[center][0] == b[north][0] == 0]
        clean = [(a, b) for a, b in reverse if not any(
            game[plan][2] for game in (a, b) for plan in (north, center))]

        def wins(group):
            return sum(wins_both(a, b, arm) for a, b in group)

        def exceptional(group):
            return sum(wins_both(a, b, arm) and not any(wins_both(a, b, k) for k in menu)
                       for a, b in group)

        print(arm, "strict reversals", len(reverse), "live exploited", wins(reverse),
              "wins both", wins(pairs), "wins both without common", exceptional(pairs))
        print("reversals without skips", len(clean), "exploited", wins(clean),
              "exploited despite no common", exceptional(clean))


if __name__ == "__main__":
    data = read_games(sys.stdin)
    for block in (*SPACINGS, "all"):
        report(block, *data)

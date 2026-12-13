"""Repeatable visual picks for CASENT0178774. No media dependencies.

Run python3 measure.py. Coordinates refer to original JPEG pixels from top left.
The last column of picks is a conservative distance allowance in pixels. Errors
include bar endpoint selection but exclude out-of-plane pose and optical effects.
"""
from math import dist

# Bar outer extents. Thick round caps make a few pixels ambiguous.
bars = {"face": (0.2, 122, 4), "top": (0.5, 174, 4), "side": (0.5, 174, 4)}
picks = [
    ("face", "Span across eyes and scape", (119, 288), (681, 288), 18),
    ("face", "Antennal socket centers", (302, 493), (516, 493), 22),
    ("face", "Right scape chord, base to elbow", (540, 470), (984, 127), 29),
    ("face", "Right visible eye height", (646, 215), (649, 350), 22),
    ("top", "Head width near widest section", (238, 311), (238, 644), 12),
    ("top", "Pronotum width", (369, 374), (369, 595), 13),
    ("top", "Mesosoma visible midline extent", (240, 487), (641, 470), 16),
    ("top", "Petiole transverse span", (681, 420), (681, 517), 15),
    ("top", "Gaster silhouette across axis", (839, 224), (790, 636), 25),
    ("side", "Eye major axis", (201, 308), (263, 368), 10),
    ("side", "Petiole blade horizontal span", (666, 238), (705, 238), 7),
    ("side", "Fore to mid coxa visible centers", (432, 314), (570, 338), 28),
    ("side", "Mid to hind coxa visible centers", (570, 338), (652, 338), 25),
]
for view, name, a, b, error in picks:
    mm, px, bar_error = bars[view]
    length = dist(a, b)
    estimate = mm * length / px
    low = mm * (length - error) / (px + bar_error)
    high = mm * (length + error) / (px - bar_error)
    print(f"{view} | {name} | {estimate:.2f} | {low:.2f}–{high:.2f}")

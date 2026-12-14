"""Assemble one offline game and direct entries to the same practice positions."""
import base64
import json
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parent
SHARED = ROOT.parent
REPO = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT
TARGET = ROOT / "target"
YARD = "e27bae841e6de94b6c57f4cf71a7279e3610253e"
GRASS = "e20ac53667bc11803a4940d96a437466bf44c5f0"
ENTRIES = (
    ("Contact", "decision", "At the bend"),
    ("Raid", "army", "The exposed entrance"),
    ("Landing", "landing", "Choose a landing"),
    ("Fronts", "fronts", "Two fronts"),
)


def read_asset(revision, name):
    # The downloadable source bundle carries the same pinned inputs.
    asset = ROOT / "assets" / name
    if len(sys.argv) == 1 and asset.is_file():
        return asset.read_bytes()
    return subprocess.check_output(["git", "-C", str(REPO), "show", revision + ":" + name])


def encode(data):
    return base64.b64encode(data).decode("ascii")


def build():
    scripts = [
        read_asset(YARD, "prototypes/yard/terrain.js").decode(),
        read_asset(YARD, "prototypes/yard/objects.js").decode(),
        read_asset(GRASS, "crates/grass/tactical/swarm.js").decode(),
    ]
    for module in ("land", "resources", "ants", "audio", "field", "soil",
                   "queen", "daughter", "nest-life", "colony", "council"):
        base = SHARED if module in {"land", "ants", "audio", "soil", "queen"} else ROOT
        scripts.append((base / (module + ".js")).read_text())
    tapes = {}
    for name, recording, _ in ENTRIES:
        tape = json.loads((ROOT / (recording + ".json")).read_text())
        if tape["version"] != 7:
            raise ValueError("Wrong version for " + name)
        tapes[name.lower()] = tape
    page = (ROOT / "index.html").read_text()
    page = page.replace("/*CODE*/", "\n;\n".join(scripts))
    page = page.replace("DATA_WASM", encode((TARGET / "game.wasm").read_bytes()))
    page = page.replace("DATA_DIRT", encode(read_asset(YARD, "prototypes/yard/habitat.png")))
    page = page.replace("DATA_STARTS", json.dumps(tapes, separators=(",", ":")))
    for name, title in [("", "Rim Race")] + [(n, t) for n, _, t in ENTRIES]:
        entry = page.replace("DATA_ENTRY", json.dumps(name.lower()))
        entry = entry.replace("Rim Race • Lawn of the Ants", title + " • Lawn of the Ants")
        suffix = "-" + name if name else ""
        (TARGET / ("Rim-Race" + suffix + ".html")).write_text(entry)


if __name__ == "__main__":
    build()

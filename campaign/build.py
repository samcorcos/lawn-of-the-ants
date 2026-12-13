"""Assemble both local playtests into one offline document. No downloads."""
import argparse
import base64
import json
import re
from pathlib import Path
import subprocess
import sys

root = Path(__file__).resolve().parent
repo = root.parent
parser = argparse.ArgumentParser()
parser.add_argument("--grass", type=Path, default=repo / "crates/grass")
parser.add_argument("--yard", type=Path, default=repo / "prototypes/yard")
parser.add_argument("--tactical", action="store_true", help="Use articulated 3D workers in all five missions")
parser.add_argument("--practice", action="store_true", help="Open a prepared planter loss in practice mode")
args = parser.parse_args()


def encoded(path):
    return base64.b64encode(path.read_bytes()).decode("ascii")


def assemble(folder, name):
    folder = folder.resolve()
    if not (folder / "client.js").exists() or "window.expedition" not in (folder / "client.js").read_text():
        parser.error(f"Missing the campaign-compatible {name} client. See campaign/README.md.")
    if name == 'yard' and 'wasm.reset_planter' not in (folder / "client.js").read_text():
        parser.error("The fifth mission needs the planter client. See campaign/README.md.")
    tactical = args.tactical and name == "grass"
    cmd = [sys.executable, "build.py"]
    page_name = name
    if tactical:
        cmd.append("--tactical")
        page_name = "tactical"
    elif args.tactical:
        cmd.extend(["--swarm", str(args.grass.resolve() / "tactical/swarm.js")])
        page_name = "yard-tactical"
    subprocess.run(cmd, cwd=folder, check=True)
    page = (folder / "target" / f"{page_name}.html").read_text()
    # Tactical grass uses its own JPEGs. Both yard variants use the shared PNG.
    picture = None if tactical else encoded(folder / "habitat.png")
    if page.count("<script>") != 1 or (picture and page.count(picture) != 1):
        raise ValueError("Unexpected standalone page format")
    if picture:
        page = page.replace(picture, "@@HABITAT@@")
    page = page.replace("<script>", "<script>window.expedition = parent.campaignSession;\n")
    # One copy each of the grass and yard binaries. Replays and practice
    # instantiate the very same engine as the playable mission.
    engines = re.findall(r"atob\('([A-Za-z0-9+/=]+)'\)", page)
    if len(engines) != 1 or not engines[0].startswith("AGFzbQ"):
        raise ValueError("The client needs a single embedded WASM binary")
    return picture, page.replace(engines[0], "@@ENGINE@@"), engines[0]


grass_field, grass, grass_engine = assemble(args.grass, "grass")
if 'id="crewCount"' not in grass or 'parties.save(s)' not in grass:
    parser.error("Build with the Grass client supporting saved crew sizes. See campaign/README.md.")
field, yard, yard_engine = assemble(args.yard, "yard")
if grass_field is not None and grass_field != field:
    parser.error("The shared lawn image differs between scenes")
# A separate opponent and WASM entry point. Never replay it as mission five.
match = (args.yard / "target/skirmish.html").read_text()
if match.count("<script>") != 1 or match.count(field) != 1 or match.count(' data-skirmish>') != 1:
    parser.error("The campaign needs the standalone yard skirmish. See campaign/README.md.")
if 'match.replay(wasm, read)' not in match or 'scoutPath: route.save()' not in yard:
    parser.error("Build with the Yard client supporting resumable field orders and skirmishes.")
if ('dataset.decision' not in match or 'id="crewCount"' not in match or 'watch.startAt(' not in match
        or not all((args.yard / f"target/decision-{i}.html").is_file() for i in range(1, 7))):
    parser.error("Build with the Yard client supporting all six decisions and partial trail orders. See campaign/README.md.")
match = match.replace(field, "@@HABITAT@@").replace("<script>", "<script>window.yardMatch = parent.yardMatch;\n")
art = encoded(repo / "assets/references/grass/grass-macro-contest.jpg")
practice = json.loads((root / "practice.json").read_text()) if args.practice else None
payload = json.dumps([field, grass, yard, grass_engine, yard_engine, practice, match]).replace("<", r"\u003c")
html = (root / "index.html").read_text().replace("TITLE_ART", art)
html = html.replace("/*REVIEW_CSS*/", (root / "review.css").read_text())
html = html.replace("/*ATLAS_CSS*/", (root / "atlas.css").read_text())
html = html.replace("/*LIVE_CSS*/", (root / "live.css").read_text())
modules = ["tape", "match_save", "reel", "replay_map", "field", "live", "practice", "review", "atlas", "host", "focus"]
code = "\n;\n".join((root / f"{module}.js").read_text() for module in modules)
html = html.replace("/*APP*/", code).replace("SCENE_PAYLOAD", payload)
out = root / "target" / ("practice.html" if args.practice else "lawn.html")
out.parent.mkdir(exist_ok=True)
out.write_text(html)
print(out)

"""Assemble both local playtests into one offline document. No downloads."""
import argparse
import base64
import json
from pathlib import Path
import subprocess
import sys

root = Path(__file__).resolve().parent
repo = root.parent
parser = argparse.ArgumentParser()
parser.add_argument("--grass", type=Path, default=repo / "crates/grass")
parser.add_argument("--yard", type=Path, default=repo / "prototypes/yard")
args = parser.parse_args()


def encoded(path):
    return base64.b64encode(path.read_bytes()).decode("ascii")


def assemble(folder, name):
    folder = folder.resolve()
    if not (folder / "client.js").exists() or "window.expedition" not in (folder / "client.js").read_text():
        parser.error(f"Missing the campaign-compatible {name} client. See campaign/README.md.")
    if name == 'yard' and 'wasm.reset_planter' not in (folder / "client.js").read_text():
        parser.error("The fifth mission needs the planter client. See campaign/README.md.")
    subprocess.run([sys.executable, "build.py"], cwd=folder, check=True)
    page = (folder / "target" / f"{name}.html").read_text()
    picture = encoded(folder / "habitat.png")
    if page.count(picture) != 1 or page.count("<script>") != 1:
        raise ValueError("Unexpected standalone page format")
    page = page.replace(picture, "@@HABITAT@@")
    page = page.replace("<script>", "<script>window.expedition = parent.campaignSession;\n")
    return picture, page


field, grass = assemble(args.grass, "grass")
other, yard = assemble(args.yard, "yard")
if field != other:
    parser.error("The shared lawn image differs between scenes")
art = encoded(repo / "assets/references/grass/grass-macro-contest.jpg")
payload = json.dumps([field, grass, yard]).replace("<", r"\u003c")
html = (root / "index.html").read_text().replace("TITLE_ART", art)
code = "\n;\n".join((root / filename).read_text() for filename in ["tape.js", "host.js"])
html = html.replace("/*APP*/", code).replace("SCENE_PAYLOAD", payload)
out = root / "target" / "lawn.html"
out.parent.mkdir(exist_ok=True)
out.write_text(html)
print(out)

"""Package a standalone offline game. Only needs Python 3 and rustup's wasm32-unknown-unknown target."""
import argparse
import base64
from pathlib import Path
import subprocess
import tempfile

root = Path(__file__).resolve().parent
parser = argparse.ArgumentParser()
parser.add_argument("--tactical", action="store_true", help="Build the overhead WebGL study")
args = parser.parse_args()


def encode(path):
    return base64.b64encode(path.read_bytes()).decode("ascii")

with tempfile.TemporaryDirectory() as scratch:
    wasm = Path(scratch) / "grass.wasm"
    subprocess.run(["rustc","--edition=2024","-O","-C","strip=debuginfo","--crate-type=cdylib",
                    "--target=wasm32-unknown-unknown","bridge.rs","-o",str(wasm)],cwd=root,check=True)
    payload=encode(wasm)

html = (root / "game.html").read_text().replace("WASM_BYTES", payload)
assets = root / "tactical"
if args.tactical:
    html = html.replace("image/png;base64,GRASS_BYTES", "image/jpeg;base64," + encode(assets/"loam.jpg"))
    script = (assets / "swarm.js").read_text() + "\n" + (assets / "view.js").read_text()
    script = script.replace("SUNLIGHT_BYTES", encode(assets / "sunlight.r8"))
    for patch in ["plum", "fly", "larva"]:
        script = script.replace(patch.upper() + "_BYTES", encode(assets / (patch + ".jpg")))
    html = html.replace("/*objects*/", script)
else:
    html = html.replace("GRASS_BYTES", encode(root/"habitat.png"))
controls = "\n;\n".join((root / name).read_text() for name in ["transit.js", "steer.js", "parties.js"])
html = html.replace("/*client*/", controls + "\n;\n/*client*/")
for module in ["objects", "light", "trails", "ants", "sound", "client"]:
    html = html.replace(f"/*{module}*/", (root / f"{module}.js").read_text())
out = root / "target" / ("tactical.html" if args.tactical else "grass.html")
out.parent.mkdir(exist_ok=True)
out.write_text(html)
print(out)

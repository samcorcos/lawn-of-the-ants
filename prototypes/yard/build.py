"""Compile one offline HTML file with Rust's wasm32-unknown-unknown target."""
from pathlib import Path
import base64
import subprocess

root = Path(__file__).resolve().parent
out = root / "target"
out.mkdir(exist_ok=True)
wasm = out / "yard.wasm"
subprocess.run([
    "rustc", "--edition=2024", "-O", "-C", "strip=debuginfo", "--crate-type=cdylib",
    "--target=wasm32-unknown-unknown", "bridge.rs", "-o", str(wasm)
], cwd=root, check=True)
html = (root / "game.html").read_text()
for token, asset in [("WASM_BYTES", wasm), ("GRASS_BYTES", root / "habitat.png")]:
    html = html.replace(token, base64.b64encode(asset.read_bytes()).decode("ascii"))
scripts = ["terrain", "objects", "trails", "ants", "mist", "minimap", "planter", "sound", "client"]
code = "\n;\n".join((root / f"{name}.js").read_text() for name in scripts)
# Keep the experimental planner out of ordinary and hosted builds.
crew = "\n;\n".join((root / f"{name}.js").read_text() for name in ["crew", "crew_ui"])
practice = html.replace('<html lang="en">', '<html lang="en" data-planter data-crews>', 1)
(out / "crews.html").write_text(practice.replace("/*GAME*/", crew + "\n;\n" + code))
html = html.replace("/*GAME*/", code)
(out / "yard.html").write_text(html)
(out / "planters.html").write_text(html.replace('<html lang="en">', '<html lang="en" data-planter>', 1))
print(out / "yard.html")
print(out / "planters.html")
print(out / "crews.html")

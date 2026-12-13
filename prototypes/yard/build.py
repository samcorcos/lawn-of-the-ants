"""Compile one offline HTML file with Rust's wasm32-unknown-unknown target."""
from pathlib import Path
import argparse
import base64
import subprocess

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--swarm", type=Path, help="Embed the supplied tactical/swarm.js in Skirmish and a separate tactical yard page")
args = parser.parse_args()
swarm = args.swarm.read_text() if args.swarm else None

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
# One shared system preference for every yard renderer, including offline builds.
scripts = ["../motion/motion", "surface", "skirmish", "skirmish_steer", "skirmish_contact", "skirmish_marks", "terrain", "objects", "trails", "ants", "mist", "minimap", "planter", "sound", "client"]
code = "\n;\n".join((root / f"{name}.js").read_text() for name in scripts)
# The hidden command strip opens only inside a hosted campaign.
html = html.replace('<div id="screen">', (root / "skirmish.html").read_text().replace(
    '<div id="command">', '<div id="command" hidden>') + '<div id="screen">', 1)
# Keep the experimental planner out of ordinary and hosted builds.
crew = "\n;\n".join((root / f"{name}.js").read_text() for name in ["crew", "crew_ui"])
practice = html.replace('<html lang="en">', '<html lang="en" data-planter data-crews>', 1)
(out / "crews.html").write_text(practice.replace("/*GAME*/", crew + "\n;\n" + code))
standard = html
html = html.replace("/*GAME*/", code)
# The campaign injects a session into the one inline script. A duplicate
# opening tag, even in a JS comment, would break its string replacement.
if html.count("<script>") != 1 or html.count("</script>") != 1:
    raise ValueError("The yard must have a single inline script for campaign assembly")
(out / "yard.html").write_text(html)
(out / "planters.html").write_text(html.replace('<html lang="en">', '<html lang="en" data-planter>', 1))
print(out / "yard.html")
print(out / "planters.html")
print(out / "crews.html")

# The alternative opponent stays outside campaign replays.
skirmish = out / "skirmish.wasm"
subprocess.run([
    "rustc", "--edition=2024", "--cfg", "skirmish", "-O", "-C", "strip=debuginfo",
    "--crate-type=cdylib", "--target=wasm32-unknown-unknown", "bridge.rs", "-o", str(skirmish)
], cwd=root, check=True)
source = (root / "game.html").read_text()
source = source.replace('<html lang="en">', '<html lang="en" data-planter data-skirmish>', 1)
source = source.replace('</style>', (root / "skirmish.css").read_text() + '</style>', 1)
source = source.replace('<footer>', (root / "skirmish.html").read_text() + '<footer>', 1)
source = source.replace("WASM_BYTES", base64.b64encode(skirmish.read_bytes()).decode("ascii"))
source = source.replace("GRASS_BYTES", base64.b64encode((root / "habitat.png").read_bytes()).decode("ascii"))
nest = base64.b64encode((root / "skirmish_nest.png").read_bytes()).decode("ascii")
extras = [f"const nestTile = new Image(); nestTile.src = 'data:image/png;base64,{nest}';"]
if swarm is not None:
    extras.extend([swarm, (root / "skirmish_3d.js").read_text()])
controls = "\n;\n".join(extras)
if swarm is not None:
    # Keep the original WASM and commands. Only share the skirmish painters.
    tactical = standard.replace("/*GAME*/", controls + "\n;\n" + code)
    (out / "yard-tactical.html").write_text(tactical)
    print(out / "yard-tactical.html")
path_orders = (root / "waypoints.js").read_text()
decisions = (root / "decisions.js").read_text()
# Add box selection only to the skirmish. Recorded campaigns still use FieldOrders.
match_scripts = [*scripts[:-1], "formation", "shadow", "client"]
match_code = "\n;\n".join((root / f"{name}.js").read_text() for name in match_scripts)
game = source.replace("/*GAME*/", "\n;\n".join([controls, path_orders, decisions, match_code]))
(out / "skirmish.html").write_text(game)
print(out / "skirmish.html")
for i in (1, 2, 3, 4):
    page = game.replace(' data-skirmish>', f' data-skirmish data-decision="{i}">', 1)
    (out / f"decision-{i}.html").write_text(page)

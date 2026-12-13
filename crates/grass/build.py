"""Package a standalone offline game. Only needs Python 3 and rustup's wasm32-unknown-unknown target."""
import base64
from pathlib import Path
import subprocess
import tempfile

root = Path(__file__).resolve().parent
def encode(path):
    return base64.b64encode(path.read_bytes()).decode("ascii")

with tempfile.TemporaryDirectory() as scratch:
    wasm = Path(scratch) / "grass.wasm"
    subprocess.run(["rustc","--edition=2024","-O","-C","strip=debuginfo","--crate-type=cdylib",
                    "--target=wasm32-unknown-unknown",str(root/"bridge.rs"),"-o",str(wasm)],check=True)
    payload=encode(wasm)

html=(root/"game.html").read_text().replace("WASM_BYTES",payload).replace("GRASS_BYTES",encode(root/"habitat.png"))
for module in ["objects","light","trails","ants","sound","client"]:
    html=html.replace(f"/*{module}*/",(root/f"{module}.js").read_text())
out=root/"target"/"grass.html"
out.parent.mkdir(exist_ok=True)
out.write_text(html)
print(out)

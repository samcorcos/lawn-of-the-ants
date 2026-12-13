"""Build a self-contained local prototype. Needs rustup target wasm32-unknown-unknown."""
import base64
from pathlib import Path
import subprocess
import tempfile

root = Path(__file__).resolve().parent
with tempfile.TemporaryDirectory() as scratch:
    wasm = Path(scratch) / "patio.wasm"
    subprocess.run([
        "rustc", "--edition=2024", "-O", "-C", "strip=debuginfo", "--crate-type=cdylib",
        "--target=wasm32-unknown-unknown", str(root / "bridge.rs"), "-o", str(wasm)
    ], check=True)
    payload = base64.b64encode(wasm.read_bytes()).decode("ascii")

html = (root / "game.html").read_text().replace("WASM_BYTES", payload)
for module in ["arena", "water", "trails", "ants", "client"]:
    html = html.replace(f"/*{module}*/", (root / f"{module}.js").read_text())
out = root / "target" / "lawn-of-the-ants.html"
out.parent.mkdir(exist_ok=True)
out.write_text(html)
print(out)

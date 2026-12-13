"""Build the self-contained atlas and model archive offline with Python 3.11+.

From this directory, put the Antscan workbook in downloads/ants.xlsx. See
index_scans.py for its source. With NumPy 2.5.5 and fast-simplification 0.2.0
installed for simplify.py, reproduce the inputs and bundle as follows.

    python3 index_scans.py
    python3 fetch.py $(python3 build.py --codes)
    python3 simplify.py $(python3 build.py --codes)
    python3 build.py

Only fetch.py needs a network connection. Keep downloads/ and target/ local.
The default build verifies the reviewed source and derived hashes. Platform
differences in numerical simplification may change the output. Investigate
differences before using --record to update provenance.json for a new release.
"""
import argparse
import base64
import hashlib
from html import escape
import io
import json
import math
from pathlib import Path
import re
import struct
import zipfile

ROOT = Path(__file__).resolve().parent
RAW = ROOT / "downloads"
OUT = ROOT / "target"
LOCK = ROOT / "provenance.json"
CODES = ("11-32", "10-19", "10-20", "10-23", "20-47", "20-48", "24-27", "GAGA-M-1",
         "11-10", "11-08")
LICENSE = "https://creativecommons.org/licenses/by/4.0/"
# All ten individual DOI records list these creators and publishers. Review
# every additional specimen before extending this shared attribution.
DATASET_CREDIT = (
    "Julian Katzke, Francisco Hita Garcia, Philipp D. Lösel, Tomáš Faragó, Evan P. Economo, "
    "Thomas van de Kamp, Fumika Azuma, Marcus Zuber, Elias Hamann and Chandan Sarkar (2025). "
    "Karlsruhe Institute of Technology and Okinawa Institute of Science and Technology Graduate University."
)
CHANGES = ("Coincident STL points merged, triangles reduced, duplicate faces removed, axes aligned, centered "
           "and scaled uniformly to a two-unit span. Smooth normals and a display material added.")
NOTICE = f"""Antscan specimen studies

Antscan and the contributors listed below provide the specimen data under
Creative Commons Attribution 4.0 International (CC BY 4.0).
{LICENSE}
https://www.antscan.info/species-list-scans
https://www.antscan.info/s/antscan_metadata-b4ne.xlsx

Dataset creators and publishers
{DATASET_CREDIT}
Each entry below lists the specimen contributor and individual dataset DOI.

Katzke et al. High-throughput phenomics of global ant biodiversity.
Nature Methods 23, 663–672 (2026).
https://doi.org/10.1038/s41592-026-03005-0

{CHANGES}
These static study models are unrigged. Size, orientation and color are for
display. Consult the original data for physical measurements. Simplification
can remove thin features. Retain the specimen attribution, source and license
links when sharing models, and identify any changes you make.

For 11-08 and 11-10 the workbook flags the original taxon label Colobopsis
truncatus as invalid and gives the checked name Colobopsis truncata. Both
records have empty scan and identification problem fields.

The accompanying provenance.json contains SHA-256 digests and source links.
"""


def digest(data):
    return hashlib.sha256(data).hexdigest()


def file_digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def js_data(value):
    # A script element is parsed by HTML before JavaScript sees the JSON.
    data = json.dumps(value, ensure_ascii=True, separators=(",", ":"), allow_nan=False)
    return data.replace("<", r"\u003c").replace(">", r"\u003e").replace("&", r"\u0026")


def atlas(records, models):
    template = (ROOT / "catalog.html").read_text(encoding="utf-8")
    viewer = (ROOT / "viewer.js").read_text(encoding="utf-8")
    inserts = {"VIEWER": viewer, "SCANS": js_data(records), "MODELS": js_data(models),
               "DATASET_CREDIT": escape(DATASET_CREDIT)}
    if any(template.count("/*" + k + "*/") != 1 for k in inserts):
        raise ValueError("Missing or repeated template placeholder")
    page = re.sub(r"/\*(VIEWER|SCANS|MODELS|DATASET_CREDIT)\*/", lambda m: inserts[m[1]], template)
    scripts = re.findall(r"<script>(.*?)</script>", page, flags=re.S)
    if len(scripts) != 2 or "</script" in viewer.lower():
        raise ValueError("Unexpected inline script")
    hashes = " ".join("'sha256-" + base64.b64encode(hashlib.sha256(s.encode()).digest()).decode()
                      + "'" for s in scripts)
    policy = ("default-src 'none'; base-uri 'none'; form-action 'none'; "
              "style-src 'unsafe-inline'; script-src " + hashes)
    return page.replace("<title>", '<meta http-equiv="Content-Security-Policy" content="'
                        + policy + '">\n<title>', 1).encode()


def unique_faces(data):
    """Decimation occasionally creates coincident, opposite-winding triangles."""
    n, t = struct.unpack_from("<II", data)
    if not n or not t or len(data) != 8 + 12 * (n + t):
        raise ValueError("Invalid binary mesh length")
    seen, faces = set(), bytearray()
    for tri in struct.iter_unpack("<III", data[8 + n*12:]):
        key = tuple(sorted(tri))
        if key not in seen:
            faces.extend(struct.pack("<III", *tri))
            seen.add(key)
    return struct.pack("<II", n, len(seen)) + data[8:8 + n*12] + faces


def geometry(data):
    """Validate the indexed binary preview and accumulate area-weighted normals."""
    n, t = struct.unpack_from("<II", data)
    if not n or not t or len(data) != 8 + 12 * (n + t):
        raise ValueError("Invalid binary mesh length")
    xyz, indices = data[8:8 + 12*n], data[8 + 12*n:]
    points = list(struct.iter_unpack("<fff", xyz))
    if not all(math.isfinite(v) and abs(v) <= 1.00001 for p in points for v in p):
        raise ValueError("Invalid normalized positions")
    normals = [[0., 0., 0.] for _ in points]
    for i, j, k in struct.iter_unpack("<III", indices):
        if max(i, j, k) >= n:
            raise ValueError("Index exceeds vertex count")
        a, b, c = points[i], points[j], points[k]
        x, y, z = b[0]-a[0], b[1]-a[1], b[2]-a[2]
        u, v, w = c[0]-a[0], c[1]-a[1], c[2]-a[2]
        nx, ny, nz = y*w-z*v, z*u-x*w, x*v-y*u
        for vertex in (i, j, k):
            normal = normals[vertex]
            normal[0] += nx
            normal[1] += ny
            normal[2] += nz
    packed = bytearray(12*n)
    for i, (x, y, z) in enumerate(normals):
        size = math.sqrt(x*x + y*y + z*z)
        normal = (x/size, y/size, z/size) if size else (0., 0., 1.)
        struct.pack_into("<fff", packed, 12*i, *normal)
    bounds = {"min": list(map(min, zip(*points))), "max": list(map(max, zip(*points)))}
    return xyz + packed + indices, n, t, bounds


def glb(data, label, meta):
    blob, n, t, bounds = geometry(data)
    attribution = (f"{meta['credit']} · {DATASET_CREDIT} · {meta['doi']} · {meta['source']} · "
                   f"{meta['license']} · {LICENSE}")
    doc = {
        "asset": {"version": "2.0", "generator": "Ant specimen atlas", "copyright": attribution,
                  "extras": {**meta, "datasetCredit": DATASET_CREDIT, "licenseUrl": LICENSE, "changes": CHANGES}},
        "scene": 0, "scenes": [{"nodes": [0]}], "nodes": [{"mesh": 0, "name": label}],
        "meshes": [{"name": label, "primitives": [{
            "attributes": {"POSITION": 0, "NORMAL": 1}, "indices": 2, "material": 0}]}],
        "materials": [{"name": "Study bronze", "doubleSided": True, "pbrMetallicRoughness": {
            "baseColorFactor": [.24, .095, .039, 1], "metallicFactor": .06, "roughnessFactor": .42}}],
        "buffers": [{"byteLength": len(blob)}],
        "bufferViews": [
            {"buffer": 0, "byteOffset": 0, "byteLength": n*12, "target": 34962},
            {"buffer": 0, "byteOffset": n*12, "byteLength": n*12, "target": 34962},
            {"buffer": 0, "byteOffset": n*24, "byteLength": t*12, "target": 34963}],
        "accessors": [
            {"bufferView": 0, "componentType": 5126, "count": n, "type": "VEC3", **bounds},
            {"bufferView": 1, "componentType": 5126, "count": n, "type": "VEC3"},
            {"bufferView": 2, "componentType": 5125, "count": t*3, "type": "SCALAR"}],
    }
    header = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode()
    header += b" " * (-len(header) % 4)
    return (struct.pack("<4sIII4s", b"glTF", 2, 28+len(header)+len(blob), len(header), b"JSON")
            + header + struct.pack("<I4s", len(blob), b"BIN\0") + blob)


def bundle(record=False):
    data = (ROOT / "scans.json").read_bytes()
    rows = json.loads(data)
    by_scan = {r["scan"]: r for r in rows}
    if len(by_scan) != len(rows) or len({r["id"] for r in rows}) != len(rows):
        raise ValueError("Duplicate specimen or vial label")
    for r in rows:
        if r["doi"] and not re.fullmatch(r"https://doi\.org/10\.35097/[a-z0-9]{16}", r["doi"]):
            raise ValueError("Unexpected DOI")
    manifest = {
        "workbook": "https://www.antscan.info/s/antscan_metadata-b4ne.xlsx",
        "workbook_sha256": file_digest(RAW / "ants.xlsx"),
        "scans_sha256": digest(data), "records": len(rows),
        "dataset_credit": DATASET_CREDIT, "license": LICENSE, "changes": CHANGES, "models": []}
    notices = [NOTICE]
    files, models = {}, {}
    for code in CODES:
        r = by_scan[code]
        meta = json.loads((RAW / (code + ".json")).read_bytes())
        if (set(meta) != {"source", "credit", "license", "doi", "triangles", "sha256"}
                or meta["license"] != "CC BY 4.0" or meta["doi"] != r["doi"] or not r["doi"]
                or not meta["credit"].endswith(" · " + r["id"])
                or not re.fullmatch(r"https://biomedisa\.info/antscan/specimen/[0-9]+", meta["source"])
                or not re.fullmatch(r"CASENT[0-9]+", r["id"])
                or not re.fullmatch(r"[A-Za-z]+ [a-z]+", r["name"])):
            raise ValueError(f"Check source metadata for {code}")
        raw = RAW / (code + ".stl")
        if raw.stat().st_size != 84 + 50*meta["triangles"] or file_digest(raw) != meta["sha256"]:
            raise ValueError(f"Check STL for {code}")
        reduced = (RAW / (code + ".bin")).read_bytes()
        preview = unique_faces(reduced)
        models[code] = {**meta, "data": base64.b64encode(preview).decode()}
        label = " ".join(filter(None, (r["name"], r["detail"], r["caste"], r["id"])))
        name = label.replace(" ", "-") + ".glb"
        n, t = struct.unpack_from("<II", preview)
        details = {"scan": code, "id": r["id"], "credit": meta["credit"], "source": meta["source"],
                   "license": meta["license"], "doi": meta["doi"], "stl_sha256": meta["sha256"],
                   "stl_triangles": meta["triangles"], "decimated_sha256": digest(reduced),
                   "preview_sha256": digest(preview),
                   "preview_vertices": n, "preview_triangles": t}
        files[name] = glb(preview, label, details)
        manifest["models"].append({**details, "file": name, "glb_sha256": digest(files[name])})
        notices.append("\n".join((name, meta["credit"], meta["source"], meta["doi"])) + "\n")
        print(label, n, "vertices,", t, "triangles", flush=True)
    files["provenance.json"] = (json.dumps(manifest, ensure_ascii=False, indent=2) + "\n").encode()
    if not record and json.loads(LOCK.read_bytes()) != manifest:
        raise ValueError("Inputs or geometry differ from provenance.json")
    files["NOTICES.txt"] = "\n".join(notices).encode()
    html = atlas(rows, models)
    archive = io.BytesIO()
    with zipfile.ZipFile(archive, "w") as z:
        for name, contents in files.items():
            info = zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            z.writestr(info, contents, compress_type=zipfile.ZIP_DEFLATED, compresslevel=6)
    OUT.mkdir(exist_ok=True)
    for file, contents in (("Ant-atlas.html", html), ("Ant-models.zip", archive.getvalue())):
        (OUT / file).write_bytes(contents)
        print(file, len(contents), digest(contents))
    if record:
        LOCK.write_bytes(files["provenance.json"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--codes", action="store_true", help="print required vial codes and exit")
    parser.add_argument("--record", action="store_true", help="replace provenance after reviewing new inputs")
    args = parser.parse_args()
    if args.codes:
        print(*CODES)
    else:
        bundle(args.record)

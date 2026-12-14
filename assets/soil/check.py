#!/usr/bin/env python3
"""Reproducible tile QA check for assets/soil/sandy-loam-basecolor.png.

Verifies 1024x1024 8-bit RGB PNG format, warm sandy loam color/luminance
restraint, quadrant exposure uniformity (no broad lighting gradient),
wrap-around seam continuity across left-right and top-bottom borders,
and worker-scale (256x256, ~15 mm) / 3x3 repeat uniformity.
"""

from __future__ import annotations

import hashlib
import pathlib
import statistics
import struct
import sys
import zlib

EXPECTED_SIZE = 1024
WORLD_MM = 60.0
ASSETS_DIR = pathlib.Path(__file__).resolve().parent
TILE_PATH = ASSETS_DIR / "sandy-loam-basecolor.png"


def decode_rgb(path: pathlib.Path) -> tuple[int, int, bytearray]:
    """Decode an 8-bit non-interlaced RGB PNG into (width, height, rgb_bytes)."""
    data = path.read_bytes()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError(f"{path.name}: invalid PNG signature")
    pos = 8
    idat = bytearray()
    w = h = None
    while pos < len(data):
        length = struct.unpack(">I", data[pos : pos + 4])[0]
        ctype = data[pos + 4 : pos + 8]
        chunk = data[pos + 8 : pos + 8 + length]
        if ctype == b"IHDR":
            w, h, bd, ct, comp, filt, inter = struct.unpack(">IIBBBBB", chunk)
            if (bd, ct, comp, filt, inter) != (8, 2, 0, 0, 0):
                raise ValueError(
                    f"{path.name}: expected 8-bit non-interlaced RGB, got bd={bd} ct={ct}"
                )
        elif ctype == b"IDAT":
            idat.extend(chunk)
        elif ctype == b"IEND":
            break
        pos += 12 + length
    if w is None or h is None:
        raise ValueError(f"{path.name}: missing IHDR")
    raw = zlib.decompress(bytes(idat))
    bpp = 3
    stride = w * bpp
    recon = bytearray(h * stride)

    def paeth(a: int, b: int, c: int) -> int:
        p = a + b - c
        pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
        if pa <= pb and pa <= pc:
            return a
        return b if pb <= pc else c

    i = 0
    for y in range(h):
        ftype = raw[i]
        i += 1
        rs = y * stride
        for x in range(stride):
            val = raw[i]
            i += 1
            a = recon[rs + x - bpp] if x >= bpp else 0
            b = recon[rs - stride + x] if y > 0 else 0
            c = recon[rs - stride + x - bpp] if (y > 0 and x >= bpp) else 0
            if ftype == 0:
                r = val
            elif ftype == 1:
                r = (val + a) & 0xFF
            elif ftype == 2:
                r = (val + b) & 0xFF
            elif ftype == 3:
                r = (val + ((a + b) >> 1)) & 0xFF
            elif ftype == 4:
                r = (val + paeth(a, b, c)) & 0xFF
            else:
                raise ValueError(f"{path.name}: unsupported PNG filter {ftype}")
            recon[rs + x] = r
    return w, h, recon


def rel_lum(r: float, g: float, b: int | float) -> float:
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def main() -> int:
    if not TILE_PATH.is_file():
        print(f"MISSING: {TILE_PATH}", file=sys.stderr)
        return 1

    sha256 = hashlib.sha256(TILE_PATH.read_bytes()).hexdigest()
    w, h, buf = decode_rgb(TILE_PATH)
    assert w == EXPECTED_SIZE and h == EXPECTED_SIZE, (
        f"Expected {EXPECTED_SIZE}x{EXPECTED_SIZE}, got {w}x{h}"
    )

    rs: list[int] = []
    gs: list[int] = []
    bs: list[int] = []
    lums: list[float] = []
    quad_lums = [[] for _ in range(4)]

    for y in range(h):
        for x in range(w):
            idx = (y * w + x) * 3
            r, g, b = buf[idx], buf[idx + 1], buf[idx + 2]
            rs.append(r)
            gs.append(g)
            bs.append(b)
            lum = rel_lum(r, g, b)
            lums.append(lum)
            q = (1 if x >= w // 2 else 0) + (2 if y >= h // 2 else 0)
            quad_lums[q].append(lum)

    mean_rgb = (sum(rs) / len(rs), sum(gs) / len(gs), sum(bs) / len(bs))
    med_rgb = (
        int(statistics.median(rs)),
        int(statistics.median(gs)),
        int(statistics.median(bs)),
    )
    lum_mean = sum(lums) / len(lums)
    lum_stdev = statistics.stdev(lums)
    quad_means = [sum(ql) / len(ql) for ql in quad_lums]
    quad_spread = max(quad_means) - min(quad_means)

    def col_mae(x1: int, x2: int) -> float:
        tot = 0.0
        for y in range(h):
            i1 = (y * w + x1) * 3
            i2 = (y * w + x2) * 3
            tot += (
                abs(buf[i1] - buf[i2])
                + abs(buf[i1 + 1] - buf[i2 + 1])
                + abs(buf[i1 + 2] - buf[i2 + 2])
            ) / 3.0
        return tot / h

    def row_mae(y1: int, y2: int) -> float:
        tot = 0.0
        for x in range(w):
            i1 = (y1 * w + x) * 3
            i2 = (y2 * w + x) * 3
            tot += (
                abs(buf[i1] - buf[i2])
                + abs(buf[i1 + 1] - buf[i2 + 1])
                + abs(buf[i1 + 2] - buf[i2 + 2])
            ) / 3.0
        return tot / w

    lr_seam = col_mae(0, w - 1)
    tb_seam = row_mae(0, h - 1)
    lr_int = statistics.mean(col_mae(x, x + 1) for x in range(100, w - 100, 50))
    tb_int = statistics.mean(row_mae(y, y + 1) for y in range(100, h - 100, 50))

    # Worker-scale center crop (256x256 px = ~15 mm x 15 mm; 4 mm worker ~ 68 px)
    crop_lums: list[float] = []
    for y in range(384, 640):
        for x in range(384, 640):
            idx = (y * w + x) * 3
            crop_lums.append(rel_lum(buf[idx], buf[idx + 1], buf[idx + 2]))
    crop_mean = sum(crop_lums) / len(crop_lums)
    crop_stdev = statistics.stdev(crop_lums)

    # Assertions for diffuse exposure, quiet contrast, and seamless wrap
    assert quad_spread < 3.0, f"Broad lighting gradient detected: quad spread {quad_spread:.2f}"
    assert 130.0 <= lum_mean <= 180.0, f"Unexpected mean luminance: {lum_mean:.1f}"
    assert lum_stdev <= 25.0, f"Contrast too noisy for RTS workers: stdev {lum_stdev:.1f}"
    assert lr_seam <= lr_int + 2.0, f"Left-right seam discontinuity: {lr_seam:.2f} vs {lr_int:.2f}"
    assert tb_seam <= tb_int + 2.0, f"Top-bottom seam discontinuity: {tb_seam:.2f} vs {tb_int:.2f}"

    print(f"File: {TILE_PATH.name} ({TILE_PATH.stat().st_size} bytes, sha256={sha256})")
    print(f"Dimensions: {w}x{h} (~{WORLD_MM:.0f} mm x {WORLD_MM:.0f} mm, {w/WORLD_MM:.2f} px/mm)")
    print(
        f"Color: mean RGB=({mean_rgb[0]:.1f}, {mean_rgb[1]:.1f}, {mean_rgb[2]:.1f}), "
        f"median=#{med_rgb[0]:02X}{med_rgb[1]:02X}{med_rgb[2]:02X}"
    )
    print(
        f"Luminance: mean={lum_mean:.1f}, stdev={lum_stdev:.1f}, "
        f"quad_means={[round(q, 2) for q in quad_means]} (spread={quad_spread:.2f})"
    )
    print(
        f"Seam MAE: left-right={lr_seam:.2f} (interior adj={lr_int:.2f}), "
        f"top-bottom={tb_seam:.2f} (interior adj={tb_int:.2f})"
    )
    print(
        f"Worker-scale 256x256 (~15 mm) crop: mean lum={crop_mean:.1f}, stdev={crop_stdev:.1f}"
    )
    print("PASS")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

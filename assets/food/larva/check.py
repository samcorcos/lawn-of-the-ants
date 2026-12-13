#!/usr/bin/env python3
"""Reproducible sprite validation for assets/food/larva/.

Verifies 594x594 8-bit RGBA format, zero leaked RGB on transparent pixels,
single connected component, world-unit footprint under 100 world units
(594 px = 264 world units -> 2.25 px / world unit), clear alpha padding,
light (#ffffff, RGB 255,255,255) and dark (#121613, RGB 18,22,19) edge compositing
(no halo overshoot), open transparent south approach corridor, and reduced-scale
silhouette checks (115% tile 304px, far-atlas 198px, 33% tile 87px, 64x64, 32x32).
"""

from __future__ import annotations

import math
import pathlib
import struct
import sys
import zlib
from collections import deque

EXPECTED_SIZE = 594
WORLD_UNITS = 264.0
PX_PER_UNIT = EXPECTED_SIZE / WORLD_UNITS  # 2.25 px / world unit
MAX_FOOTPRINT_WORLD = 100.0
PROCEDURAL_CATERPILLAR_DIAMETER_WORLD = 116.0  # 2 * (39 + 19) in objects.js:387-389
ASSETS_DIR = pathlib.Path(__file__).resolve().parent
SPRITE_FILE = "larva-curled.png"
LIGHT_BG_RGB = (255, 255, 255)  # #ffffff
DARK_BG_RGB = (18, 22, 19)  # #121613


def decode_rgba(path: pathlib.Path) -> tuple[int, int, bytearray]:
    data = path.read_bytes()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError(f"{path.name}: invalid PNG signature")
    pos = 8
    idat = bytearray()
    w = h = None
    while pos < len(data):
        length = struct.unpack(">I", data[pos:pos + 4])[0]
        ctype = data[pos + 4:pos + 8]
        chunk = data[pos + 8:pos + 8 + length]
        if ctype == b"IHDR":
            w, h, bd, ct, comp, filt, inter = struct.unpack(">IIBBBBB", chunk)
            if (bd, ct, comp, filt, inter) != (8, 6, 0, 0, 0):
                raise ValueError(f"{path.name}: expected 8-bit non-interlaced RGBA, got bd={bd} ct={ct}")
        elif ctype == b"IDAT":
            idat.extend(chunk)
        elif ctype == b"IEND":
            break
        pos += 12 + length
    if w is None or h is None:
        raise ValueError(f"{path.name}: missing IHDR")
    raw = zlib.decompress(bytes(idat))
    bpp = 4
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
                raise ValueError(f"{path.name}: unsupported filter {ftype}")
            recon[rs + x] = r
    return w, h, recon


def rel_lum(r: float, g: float, b: float) -> float:
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def downsample_mask(w: int, h: int, buf: bytearray, n: int, thresh: float = 0.35) -> list[bool]:
    mask = []
    for oy in range(n):
        y0 = (oy * h) // n
        y1 = max(y0 + 1, ((oy + 1) * h) // n)
        for ox in range(n):
            x0 = (ox * w) // n
            x1 = max(x0 + 1, ((ox + 1) * w) // n)
            acc = 0.0
            cnt = 0
            for y in range(y0, y1):
                for x in range(x0, x1):
                    acc += buf[(y * w + x) * 4 + 3] / 255.0
                    cnt += 1
            mask.append((acc / cnt) >= thresh)
    return mask


def mask_metrics(mask: list[bool], n: int) -> dict:
    xs = [i % n for i, v in enumerate(mask) if v]
    ys = [i // n for i, v in enumerate(mask) if v]
    assert xs and ys, f"empty mask at {n}x{n}"
    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    span_w = max_x - min_x + 1
    span_h = max_y - min_y + 1
    area = len(xs)
    bbox_fill = area / (span_w * span_h)
    return {
        "area": area,
        "span": (span_w, span_h),
        "coverage": area / (n * n),
        "bbox_fill": bbox_fill,
        "world_span": (span_w * WORLD_UNITS / n, span_h * WORLD_UNITS / n),
    }


def main() -> int:
    path = ASSETS_DIR / SPRITE_FILE
    w, h, buf = decode_rgba(path)
    assert (w, h) == (EXPECTED_SIZE, EXPECTED_SIZE), f"Expected {EXPECTED_SIZE}x{EXPECTED_SIZE}, got {w}x{h}"

    min_x, min_y, max_x, max_y = w, h, -1, -1
    leaked_rgb = 0
    sx = sy = sw = 0.0
    sr = sg = sb = opaque_cnt = 0
    for y in range(h):
        for x in range(w):
            i = (y * w + x) * 4
            r, g, b, a = buf[i], buf[i + 1], buf[i + 2], buf[i + 3]
            if a == 0:
                if r or g or b:
                    leaked_rgb += 1
                continue
            min_x = min(min_x, x)
            max_x = max(max_x, x)
            min_y = min(min_y, y)
            max_y = max(max_y, y)
            sx += x * a
            sy += y * a
            sw += a
            if a >= 220:
                sr += r
                sg += g
                sb += b
                opaque_cnt += 1

    assert leaked_rgb == 0, f"{leaked_rgb} transparent pixels carry non-zero RGB"
    span_w = max_x - min_x + 1
    span_h = max_y - min_y + 1
    world_w = span_w / PX_PER_UNIT
    world_h = span_h / PX_PER_UNIT
    assert max(world_w, world_h) < MAX_FOOTPRINT_WORLD, (
        f"Footprint {world_w:.1f}x{world_h:.1f} world units exceeds < {MAX_FOOTPRINT_WORLD}"
    )

    pad_left, pad_top = min_x, min_y
    pad_right, pad_bottom = (w - 1) - max_x, (h - 1) - max_y
    min_pad = min(pad_left, pad_top, pad_right, pad_bottom)
    assert min_pad >= 180, f"Insufficient alpha padding: {min_pad} px"

    # Connected component count (alpha >= 16)
    seen = bytearray(w * h)
    comps = 0
    for start in range(w * h):
        if seen[start] or buf[start * 4 + 3] < 16:
            continue
        comps += 1
        q = deque([start])
        seen[start] = 1
        while q:
            cur = q.popleft()
            cy, cx = divmod(cur, w)
            for dy in (-1, 0, 1):
                ny = cy + dy
                if not (0 <= ny < h):
                    continue
                for dx in (-1, 0, 1):
                    nx = cx + dx
                    if not (0 <= nx < w):
                        continue
                    nb = ny * w + nx
                    if not seen[nb] and buf[nb * 4 + 3] >= 16:
                        seen[nb] = 1
                        q.append(nb)
    assert comps == 1, f"Expected 1 connected component, got {comps}"

    # Light (#ffffff / RGB 255,255,255) and dark (#121613 / RGB 18,22,19) edge halo check
    dark_overshoot = 0.0
    light_undershoot = 0.0
    edge_px = 0
    lr, lg, lb = LIGHT_BG_RGB
    dr, dg, db = DARK_BG_RGB
    dark_bg_lum = rel_lum(dr, dg, db)
    light_bg_lum = rel_lum(lr, lg, lb)
    for y in range(h):
        for x in range(w):
            i = (y * w + x) * 4
            a = buf[i + 3]
            if not (1 <= a < 255):
                continue
            edge_px += 1
            nbr_lums = []
            for dy in range(-2, 3):
                for dx in range(-2, 3):
                    nx, ny = x + dx, y + dy
                    if 0 <= nx < w and 0 <= ny < h:
                        ni = (ny * w + nx) * 4
                        if buf[ni + 3] >= 220:
                            nbr_lums.append(rel_lum(buf[ni], buf[ni + 1], buf[ni + 2]))
            if not nbr_lums:
                continue
            lo, hi = min(nbr_lums), max(nbr_lums)
            af = a / 255.0
            r, g, b = buf[i], buf[i + 1], buf[i + 2]
            dark_l = rel_lum(r * af + dr * (1 - af), g * af + dg * (1 - af), b * af + db * (1 - af))
            light_l = rel_lum(r * af + lr * (1 - af), g * af + lg * (1 - af), b * af + lb * (1 - af))
            dark_overshoot = max(dark_overshoot, dark_l - max(hi, dark_bg_lum))
            light_undershoot = max(light_undershoot, min(lo, light_bg_lum) - light_l)

    assert dark_overshoot <= 2.0 and light_undershoot <= 2.0, (
        f"Edge halo detected: dark_overshoot={dark_overshoot:.2f}, light_undershoot={light_undershoot:.2f}"
    )

    # Open transparent bottom/south approach check:
    # 1) Lower-edge clearance below the sprite (bottom padding >= 80 world units).
    # 2) Central south corridor from bottom of tile up into the inner bay (`x in [274..319]`,
    #    `y in [297..593]`) must remain >= 90% transparent so ants walking up from the south stay clear.
    bay_x0, bay_x1 = 274, 320  # ~20.4 world units wide centered on x=296.5
    bay_y0, bay_y1 = 297, 594  # center to bottom edge (132 world units tall)
    bay_total = (bay_x1 - bay_x0) * (bay_y1 - bay_y0)
    bay_opaque = sum(
        1
        for y in range(bay_y0, bay_y1)
        for x in range(bay_x0, bay_x1)
        if buf[(y * w + x) * 4 + 3] >= 16
    )
    bay_clear_frac = 1.0 - bay_opaque / bay_total
    assert bay_clear_frac >= 0.90, f"South approach bay obscured: clear_frac={bay_clear_frac:.3f}"

    # Also verify the bottom half of the sprite's own bounding box has an open gap (top half has
    # higher opaque fill than the central bottom half).
    mid_y = (min_y + max_y) // 2
    cx0, cx1 = (min_x + max_x) // 2 - 28, (min_x + max_x) // 2 + 28
    top_center_fill = sum(
        1 for y in range(min_y, mid_y) for x in range(cx0, cx1) if buf[(y * w + x) * 4 + 3] >= 16
    ) / max(1, (mid_y - min_y) * (cx1 - cx0))
    bot_center_fill = sum(
        1 for y in range(mid_y, max_y + 1) for x in range(cx0, cx1) if buf[(y * w + x) * 4 + 3] >= 16
    ) / max(1, (max_y + 1 - mid_y) * (cx1 - cx0))
    assert top_center_fill > 0.35 and bot_center_fill < 0.08, (
        f"Arc is not open toward bottom: top_center={top_center_fill:.3f}, bot_center={bot_center_fill:.3f}"
    )

    mean_rgb = (sr / opaque_cnt, sg / opaque_cnt, sb / opaque_cnt)
    mean_lum = rel_lum(*mean_rgb)
    # Check dull olive-green restraint (not neon lime `#a6d62c`/`#e3f78c` which have lum > 155, g > 200)
    assert mean_rgb[1] > mean_rgb[0] and mean_rgb[1] > mean_rgb[2], "Expected green-dominant body"
    assert mean_lum < 150.0, f"Body too bright/neon: lum={mean_lum:.1f}"

    cx, cy = sx / sw, sy / sw
    box_cx, box_cy = (min_x + max_x) / 2.0, (min_y + max_y) / 2.0
    print(f"=== {SPRITE_FILE} ({w}x{h} RGBA over {WORLD_UNITS:.0f} world units) ===")
    print(
        f"  alpha>=1 bbox=({min_x},{min_y})-({max_x},{max_y}) span={span_w}x{span_h} px "
        f"({world_w:.2f}x{world_h:.2f} world vs procedural {PROCEDURAL_CATERPILLAR_DIAMETER_WORLD:.0f}+ world)"
    )
    print(
        f"  padding=(L:{pad_left}, T:{pad_top}, R:{pad_right}, B:{pad_bottom}) px "
        f"(min {min_pad} px = {min_pad / PX_PER_UNIT:.1f} world) | components={comps} | leaked_rgb={leaked_rgb}"
    )
    print(
        f"  box_offset=({box_cx - 296.5:+.1f},{box_cy - 296.5:+.1f}) px | "
        f"centroid_offset=({cx - 296.5:+.1f},{cy - 296.5:+.1f}) px"
    )
    print(
        f"  south_corridor_clear={bay_clear_frac:.3f} (x={bay_x0}..{bay_x1}, y={bay_y0}..{bay_y1}) | "
        f"arch_center_fill(top={top_center_fill:.3f}, bottom={bot_center_fill:.3f})"
    )
    print(
        f"  edges={edge_px} px (light=#ffffff, dark=#121613) | "
        f"dark_halo_overshoot={dark_overshoot:.2f} | "
        f"light_fringe_undershoot={light_undershoot:.2f} | "
        f"mean_rgb=({mean_rgb[0]:.0f},{mean_rgb[1]:.0f},{mean_rgb[2]:.0f}) lum={mean_lum:.1f}"
    )

    print("=== Reduced-Scale & Zoom Silhouette Checks ===")
    # 115% zoom: 264 * 1.15 = ~304 px tile; 33% zoom / far atlas: 198x198 & ~87 px drawn; plus 64x64 / 32x32
    for label, n in (("115%-tile (304px)", 304), ("far-atlas (198px)", 198), ("33%-tile (87px)", 87), ("64x64", 64), ("32x32", 32)):
        m = downsample_mask(w, h, buf, n)
        st = mask_metrics(m, n)
        assert st["world_span"][0] < MAX_FOOTPRINT_WORLD and st["world_span"][1] < MAX_FOOTPRINT_WORLD
        print(
            f"  {label:18s}: opaque={st['area']:5d} px ({st['coverage']*100:5.2f}%) | "
            f"span={st['span'][0]}x{st['span'][1]} px ({st['world_span'][0]:.1f}x{st['world_span'][1]:.1f} world) | "
            f"bbox_fill={st['bbox_fill']:.3f}"
        )

    print(
        "PASS: all bounds, open south approach, light/dark (#ffffff/#121613) edge compositing, "
        "and reduced-silhouette checks passed."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())

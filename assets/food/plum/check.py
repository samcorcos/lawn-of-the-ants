#!/usr/bin/env python3
"""Reproducible sprite validation for assets/food/plum/.

Verifies PNG RGBA dimensions, transparent padding, zero edge clipping,
world-unit footprint around the origin (594 px = 264 world units),
light/dark/tan-soil edge compositing (no white fringe halo), and
reduced-scale silhouette separation between the two plum fragments.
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
ASSETS_DIR = pathlib.Path(__file__).resolve().parent
FILES = ("plum-crescent-skin.png", "plum-bruised-wedge.png")


def decode_rgba(path: pathlib.Path) -> tuple[int, int, bytearray]:
    """Decode an 8-bit RGBA PNG into (width, height, pixel_bytes)."""
    data = path.read_bytes()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError(f"{path.name}: invalid PNG signature")
    pos = 8
    idat = bytearray()
    w = h = bd = ct = None
    while pos < len(data):
        length = struct.unpack(">I", data[pos : pos + 4])[0]
        ctype = data[pos + 4 : pos + 8]
        chunk = data[pos + 8 : pos + 8 + length]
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


def inspect_sprite(name: str, w: int, h: int, buf: bytearray) -> dict:
    """Validate format, padding, alpha bounds, connected components, and edge compositing."""
    assert w == EXPECTED_SIZE and h == EXPECTED_SIZE, f"{name}: expected {EXPECTED_SIZE}x{EXPECTED_SIZE}, got {w}x{h}"

    min_x, min_y, max_x, max_y = w, h, -1, -1
    min128_x, min128_y, max128_x, max128_y = w, h, -1, -1
    sx = sy = sw = 0.0
    area128 = 0
    leaked_transparent_rgb = 0

    for y in range(h):
        for x in range(w):
            idx = (y * w + x) * 4
            r, g, b, a = buf[idx], buf[idx + 1], buf[idx + 2], buf[idx + 3]
            if a == 0:
                if r or g or b:
                    leaked_transparent_rgb += 1
                continue
            if x < min_x: min_x = x
            if x > max_x: max_x = x
            if y < min_y: min_y = y
            if y > max_y: max_y = y
            sx += x * a
            sy += y * a
            sw += a
            if a >= 128:
                area128 += 1
                if x < min128_x: min128_x = x
                if x > max128_x: max128_x = x
                if y < min128_y: min128_y = y
                if y > max128_y: max128_y = y

    assert leaked_transparent_rgb == 0, f"{name}: {leaked_transparent_rgb} zero-alpha pixels carry non-zero RGB"
    assert max_x >= min_x and max_y >= min_y, f"{name}: empty sprite"

    pad_left, pad_top = min_x, min_y
    pad_right, pad_bottom = (w - 1) - max_x, (h - 1) - max_y
    min_pad = min(pad_left, pad_top, pad_right, pad_bottom)
    assert min_pad >= 120, f"{name}: insufficient transparent padding ({min_pad} px)"

    span_w = max_x - min_x + 1
    span_h = max_y - min_y + 1
    world_w = span_w / PX_PER_UNIT
    world_h = span_h / PX_PER_UNIT
    assert 120.0 <= max(world_w, world_h) <= 140.0, (
        f"{name}: max opaque span {max(world_w, world_h):.2f} world units outside [120, 140]"
    )

    # Verify single connected component at alpha >= 16 (no detached specks or islands).
    vis = bytearray(w * h)
    components = 0
    for y in range(h):
        for x in range(w):
            p = y * w + x
            if vis[p] or buf[p * 4 + 3] < 16:
                continue
            components += 1
            q = deque([p])
            vis[p] = 1
            while q:
                cur = q.popleft()
                cy, cx = divmod(cur, w)
                for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                    if 0 <= ny < h and 0 <= nx < w:
                        np = ny * w + nx
                        if not vis[np] and buf[np * 4 + 3] >= 16:
                            vis[np] = 1
                            q.append(np)
    assert components == 1, f"{name}: expected 1 connected component (alpha>=16), found {components}"

    # Check semi-transparent edge pixels (1 <= alpha < 235) against dark and light backgrounds.
    dark_bg = (18, 22, 19)
    light_bg = (255, 255, 255)
    soil_bg = (184, 155, 110)
    dark_overshoot = 0.0
    light_undershoot = 0.0
    edge_count = 0

    for y in range(2, h - 2):
        for x in range(2, w - 2):
            idx = (y * w + x) * 4
            a = buf[idx + 3]
            if not (1 <= a < 235):
                continue
            edge_count += 1
            af = a / 255.0
            r, g, b = buf[idx], buf[idx + 1], buf[idx + 2]
            # Neighboring opaque interior max luminance within 3x3
            nbr_lums = []
            for dy in (-2, -1, 0, 1, 2):
                for dx in (-2, -1, 0, 1, 2):
                    nidx = ((y + dy) * w + (x + dx)) * 4
                    if buf[nidx + 3] >= 200:
                        nbr_lums.append(rel_lum(buf[nidx], buf[nidx + 1], buf[nidx + 2]))
            max_nbr = max(nbr_lums) if nbr_lums else rel_lum(r, g, b)
            min_nbr = min(nbr_lums) if nbr_lums else rel_lum(r, g, b)

            comp_dark = rel_lum(
                r * af + dark_bg[0] * (1 - af),
                g * af + dark_bg[1] * (1 - af),
                b * af + dark_bg[2] * (1 - af),
            )
            allowed_dark = max(rel_lum(*dark_bg), max_nbr)
            dark_overshoot = max(dark_overshoot, comp_dark - allowed_dark)

            comp_light = rel_lum(
                r * af + light_bg[0] * (1 - af),
                g * af + light_bg[1] * (1 - af),
                b * af + light_bg[2] * (1 - af),
            )
            allowed_light = min(rel_lum(*light_bg), min_nbr)
            light_undershoot = max(light_undershoot, allowed_light - comp_light)

    assert dark_overshoot <= 6.0, f"{name}: white-halo overshoot on dark bg ({dark_overshoot:.2f})"
    assert light_undershoot <= 6.0, f"{name}: dark-fringe undershoot on light bg ({light_undershoot:.2f})"

    # Mean opaque RGB & contrast against tan soil
    sum_r = sum_g = sum_b = 0.0
    for y in range(h):
        for x in range(w):
            idx = (y * w + x) * 4
            if buf[idx + 3] >= 128:
                sum_r += buf[idx]
                sum_g += buf[idx + 1]
                sum_b += buf[idx + 2]
    mean_rgb = (sum_r / area128, sum_g / area128, sum_b / area128)
    soil_dist = math.sqrt(sum((a - b) ** 2 for a, b in zip(mean_rgb, soil_bg)))

    origin = (w - 1) / 2.0
    box_cx = (min_x + max_x) / 2.0
    box_cy = (min_y + max_y) / 2.0
    return {
        "name": name,
        "bbox_1": (min_x, min_y, max_x, max_y),
        "span_px": (span_w, span_h),
        "span_world": (world_w, world_h),
        "padding_px": (pad_left, pad_top, pad_right, pad_bottom),
        "box_center_offset_px": (box_cx - origin, box_cy - origin),
        "centroid_offset_px": (sx / sw - origin, sy / sw - origin),
        "area128_px": area128,
        "edge_pixels": edge_count,
        "dark_halo_overshoot": dark_overshoot,
        "light_fringe_undershoot": light_undershoot,
        "mean_rgb": mean_rgb,
        "mean_lum": rel_lum(*mean_rgb),
        "soil_rgb_dist": soil_dist,
    }


def downsample_mask(w: int, h: int, buf: bytearray, target: int) -> list[bool]:
    """Box-average alpha down to target x target and threshold at 0.35 coverage."""
    mask = [False] * (target * target)
    for ty in range(target):
        y0 = int(ty * h / target)
        y1 = max(y0 + 1, int((ty + 1) * h / target))
        for tx in range(target):
            x0 = int(tx * w / target)
            x1 = max(x0 + 1, int((tx + 1) * w / target))
            total = 0
            count = 0
            for y in range(y0, y1):
                for x in range(x0, x1):
                    total += buf[(y * w + x) * 4 + 3]
                    count += 1
            mask[ty * target + tx] = (total / (count * 255.0)) >= 0.35
    return mask


def mask_metrics(mask: list[bool], n: int) -> dict:
    area = sum(mask)
    minx, miny, maxx, maxy = n, n, -1, -1
    perim = 0
    for y in range(n):
        for x in range(n):
            if not mask[y * n + x]:
                continue
            minx, maxx = min(minx, x), max(maxx, x)
            miny, maxy = min(miny, y), max(maxy, y)
            for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
                if not (0 <= ny < n and 0 <= nx < n and mask[ny * n + nx]):
                    perim += 1
    bbox_area = max(1, (maxx - minx + 1) * (maxy - miny + 1))
    isoperimetric = (4.0 * math.pi * area) / max(1, perim * perim)
    return {
        "area": area,
        "coverage": area / (n * n),
        "bbox_fill": area / bbox_area,
        "isoperimetric": isoperimetric,
    }


def main() -> int:
    loaded = {}
    stats = {}
    for fname in FILES:
        path = ASSETS_DIR / fname
        w, h, buf = decode_rgba(path)
        loaded[fname] = (w, h, buf)
        stats[fname] = inspect_sprite(fname, w, h, buf)

    print("=== Sprite Dimensions, Padding & Edge Check ===")
    for fname in FILES:
        s = stats[fname]
        print(
            f"{fname}: 594x594 RGBA | "
            f"alpha>=1 bbox={s['bbox_1']} span={s['span_px'][0]}x{s['span_px'][1]} px "
            f"({s['span_world'][0]:.1f}x{s['span_world'][1]:.1f} world) | "
            f"min_pad={min(s['padding_px'])} px | "
            f"box_offset=({s['box_center_offset_px'][0]:+.1f},{s['box_center_offset_px'][1]:+.1f}) px | "
            f"centroid_offset=({s['centroid_offset_px'][0]:+.1f},{s['centroid_offset_px'][1]:+.1f}) px"
        )
        print(
            f"  edges={s['edge_pixels']} px | dark_halo_overshoot={s['dark_halo_overshoot']:.2f} | "
            f"light_fringe_undershoot={s['light_fringe_undershoot']:.2f} | "
            f"mean_rgb=({s['mean_rgb'][0]:.0f},{s['mean_rgb'][1]:.0f},{s['mean_rgb'][2]:.0f}) "
            f"lum={s['mean_lum']:.1f} soil_dist={s['soil_rgb_dist']:.1f}"
        )

    c_lum = stats[FILES[0]]["mean_lum"]
    w_lum = stats[FILES[1]]["mean_lum"]
    rgb_sep = math.sqrt(sum((a - b) ** 2 for a, b in zip(stats[FILES[0]]["mean_rgb"], stats[FILES[1]]["mean_rgb"])))
    print(f"Pair color separation: delta_lum={abs(w_lum - c_lum):.1f}, rgb_dist={rgb_sep:.1f}")
    assert abs(w_lum - c_lum) >= 40.0 and rgb_sep >= 80.0, "Pair lacks sufficient luminance/color separation"

    print("=== Reduced-Scale Silhouette Separation ===")
    for n in (198, 64, 32):
        m0 = downsample_mask(*loaded[FILES[0]], n)
        m1 = downsample_mask(*loaded[FILES[1]], n)
        inter = sum(a and b for a, b in zip(m0, m1))
        union = sum(a or b for a, b in zip(m0, m1))
        xor = sum(a != b for a, b in zip(m0, m1))
        iou = inter / max(1, union)
        s0 = mask_metrics(m0, n)
        s1 = mask_metrics(m1, n)
        print(
            f"  {n:3d}x{n:<3d}: IoU={iou:.3f} xor/union={xor / max(1, union):.3f} | "
            f"crescent(cov={s0['coverage']:.3f}, fill={s0['bbox_fill']:.3f}, iso={s0['isoperimetric']:.3f}) | "
            f"wedge(cov={s1['coverage']:.3f}, fill={s1['bbox_fill']:.3f}, iso={s1['isoperimetric']:.3f})"
        )
        assert s0["area"] > 0 and s1["area"] > 0
        assert iou <= 0.45, f"Silhouettes overlap too closely at {n}x{n}: IoU={iou:.3f}"
        assert abs(s1["bbox_fill"] - s0["bbox_fill"]) >= 0.10, (
            f"Concavity/fill separation too small at {n}x{n}"
        )

    print("PASS: all clipping, padding, light/dark edge, and reduced silhouette checks passed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())

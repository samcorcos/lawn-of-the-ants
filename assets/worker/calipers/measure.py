"""Measure the original Antscan STLs on CPU. See README.md for protocol and attribution."""
from pathlib import Path
import hashlib
import sys
import numpy as np

# Local frame in the original STL, in inferred micrometres.
# Origin, transverse, toward jaws, toward crown, (eye front, eye crown).
# Hand picks and bilateral alignment, held constant for repeatable calipers.
FRAMES = {
    '11-32': (
        '181c18a23a29a52f6c7efdb9bf9b6154bf781cab15dafb4c0b81381ffc2996b5',
        (1019.285, 1227.529, 632.055),
        ((.343187, -.930682, -.126703), (-.884386, -.365616, .290148),
         (-.316360, .012479, -.948557)),
        (-25, 0)),
    '10-19': (
        '1d8c7f92a1e70895d78ac9751d125e099a6c9834b270c0dda96916556ea761d9',
        (968.295, 1617.774, 526.181),
        ((.814042, -.077368, -.575631), (-.288544, -.914003, -.285205),
         (-.504062, .398263, -.766360)),
        (0, -12)),
}

def head(path, digest, origin, basis):
    with path.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != digest:
            raise ValueError(f"Expected original study STL for {path}")
    faces = np.memmap(path, mode='r', offset=84, dtype=[
        ('normal', '<f4', 3), ('vertices', '<f4', (3, 3)), ('attr', '<u2')])
    chunks = []
    for start in range(0, len(faces), 200000):
        v = faces['vertices'][start:start+200000].reshape(-1, 3)
        local = (v - origin) @ np.asarray(basis).T
        x, y, z = local.T
        mask = (abs(x) < 750) & (abs(y) < 280) & (abs(z) < 230)
        chunks.append(local[mask])
    pts = np.concatenate(chunks)
    return np.unique(pts, axis=0)

def chord(points, y0, z0, half=10):
    x, y, z = points.T
    patch = x[(abs(y - y0) <= half) & (abs(z - z0) <= half)]
    # Use the first surface from the midline. An antenna crosses each red
    # eye in profile. A disconnected outer layer is not cheek or eye.
    ends = []
    for sign in (-1, 1):
        ray = np.sort(sign * patch[sign * patch > 0])
        first = np.split(ray, np.where(np.diff(ray) > 18)[0] + 1)[0]
        if len(first) < 5 or np.ptp(first) > 40:
            raise ValueError(f"Ambiguous surface at {(y0, z0, sign)}")
        ends.append(np.median(first))
    return sum(ends), abs(ends[1] - ends[0])

def measure(code, base):
    digest, origin, basis, (y, z) = FRAMES[code]
    points = head(base / (code + '.stl'), digest, origin, basis)
    eye = [chord(points, y+i, z+j) for i in (0, -15, 15) for j in (0, -15, 15)]
    back = [max(chord(points, y-150+i, k) for k in range(-140, 81, 10))
            for i in (0, -20, 20)]
    for label, results in (('eye', eye), ('behind', back)):
        values, asym = np.asarray(results).T
        print(f'{code} {label}  nominal {values[0]:.1f} µm  '
              f'range {values.min():.1f}–{values.max():.1f}  '
              f'max side discrepancy {max(asym):.1f} µm')
    print(f"width ratio {eye[0][0]/back[0][0]:.3f}")

if __name__ == '__main__':
    for code in FRAMES:
        measure(code, Path(sys.argv[1]))

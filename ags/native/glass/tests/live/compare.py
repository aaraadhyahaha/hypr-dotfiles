#!/usr/bin/env python3
"""compare.py A.ppm B.ppm [ROWS] [GLW]: pixel-compare the top ROWS rows (default 60) of two
grim -t ppm captures; with GLW (a glass-wallprep file) also compare B against it.
Prints mismatch counts and the worst channel difference. Exit 1 on any mismatch."""
import sys


def read_ppm(path):
    data = open(path, "rb").read()
    fields, pos = [], 0
    while len(fields) < 4:
        while data[pos:pos + 1].isspace():
            pos += 1
        if data[pos:pos + 1] == b"#":
            pos = data.index(b"\n", pos) + 1
            continue
        end = pos
        while not data[end:end + 1].isspace():
            end += 1
        fields.append(data[pos:end])
        pos = end
    assert fields[0] == b"P6" and fields[3] == b"255", fields
    w, h = int(fields[1]), int(fields[2])
    return w, h, data[pos + 1:], 3


def read_glw(path):
    data = open(path, "rb").read()
    assert data[:4] == b"GLW1"
    w, h = int.from_bytes(data[4:8], "little"), int.from_bytes(data[8:12], "little")
    return w, h, data[12:], 4


def diff(a, b, rows, label):
    (aw, _, ad, ac), (bw, _, bd, bc) = a, b
    assert aw == bw, (aw, bw)
    bad, worst, first = 0, 0, None
    for y in range(rows):
        for x in range(aw):
            i, j = (y * aw + x) * ac, (y * bw + x) * bc
            d = max(abs(ad[i + k] - bd[j + k]) for k in range(3))
            if d:
                bad += 1
                worst = max(worst, d)
                first = first or (x, y)
    print(f"  {label}: {aw}x{rows} px, mismatched {bad}, worst channel diff {worst}" + (f", first at {first}" if first else ""))
    return bad


rows = int(sys.argv[3]) if len(sys.argv) > 3 else 60
a, b = read_ppm(sys.argv[1]), read_ppm(sys.argv[2])
bad = diff(a, b, rows, "glass vs hidden")
if len(sys.argv) > 4:
    bad += diff(b, read_glw(sys.argv[4]), rows, "hidden vs glass-wallprep")
sys.exit(1 if bad else 0)

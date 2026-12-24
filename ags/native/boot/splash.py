#!/usr/bin/env python3
"""Tacet's mark on black as a BMP, for the boot image: splash.py OUT [SCREEN_HEIGHT]

The same size and place as at the start of the lock screen: MARK in widget/lock/lockModel.ts.
"""
import struct
import sys

SIZE = 132 / 864  # of the screen's height
PARTS = [(25, 31.25, 75, 56.25), (6.25, 18.75, 93.75, 31.25), (6.25, 68.75, 93.75, 81.25)]

out, height = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 1080
k = height * SIZE / 100
n = (int(100 * k) + 5) // 4 * 4  # a multiple of 4: centred on whole pixels, no row padding


def cover(a, b, i):
    """how much of pixel i lies between a and b (box units from the mark's middle)"""
    a, b = n / 2 + (a - 50) * k, n / 2 + (b - 50) * k
    return max(0, min(b, i + 1) - max(a, i))


rows = bytearray()
for y in reversed(range(n)):  # BMP rows go upwards
    for x in range(n):
        v = min(1, sum(cover(l, r, x) * cover(t, b, y) for l, t, r, b in PARTS))
        rows += bytes([round(255 * v)] * 3)
with open(out, "wb") as f:
    f.write(struct.pack("<2sIHHI", b"BM", 54 + len(rows), 0, 0, 54))
    f.write(struct.pack("<IiiHHIIiiII", 40, n, n, 1, 24, 0, len(rows), 2835, 2835, 0, 0))
    f.write(rows)

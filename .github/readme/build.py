#!/usr/bin/env python3
"""Draws the README's SVG panels into ../assets.

    python3 .github/readme/build.py [wallpaper]

GitHub loads no fonts inside an SVG image, so all text is turned into outlines
with rsvg-convert. Needs rsvg-convert, ImageMagick, Tacet Serif, Adwaita Sans
and Material Symbols Rounded.
The screenshots (../assets/*.webp) are embedded, so run this again after
retaking one.
"""

import base64
import json
import math
import re
import subprocess
import sys
from pathlib import Path

ASSETS = Path(__file__).resolve().parent.parent / "assets"
WALLPAPER = Path(
    sys.argv[1]
    if len(sys.argv) > 1
    else (Path.home() / ".cache/last_wall").read_text().strip()
)

SERIF = "Tacet Serif Display"
SANS = "Adwaita Sans"
SYMBOLS = "Material Symbols Rounded"

PLATE = "#101317"
RAISED = "#1a1f26"
EDGE = "#ffffff"
INK = "#eef0f3"
MUTED = "#98a1ad"
FAINT = "#5b636e"
WARN = "#d99a3d"

# River's pill: its text at scale 1, and what pill.mjs doesn't say
PILL_TEXT = 13
WATER_BANK = "#10211f"
WATER_ALERT = "#e8785a"

W = 1200


def esc(s):
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def text_element(x, y, s, size, fill=INK, family=SANS, weight=400, anchor="start"):
    return (
        f'<text x="{x}" y="{y}" font-family="{family}" font-size="{size}" '
        f'font-weight="{weight}" fill="{fill}" text-anchor="{anchor}">{esc(s)}</text>'
    )


def outline(elements, width, height):
    """Text elements in, path elements out."""
    if not elements:
        return ""
    source = (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}">'
        + "".join(elements)
        + "</svg>"
    )
    out = subprocess.run(
        ["rsvg-convert", "-f", "svg"],
        input=source.encode(),
        capture_output=True,
        check=True,
    ).stdout.decode()
    body = out[out.index(">", out.index("<svg")) + 1 : out.rindex("</svg>")]
    return re.sub(r"\d+\.\d+", lambda m: f"{float(m[0]):.1f}", body).strip()


def measure(s, size, family=SANS, weight=400):
    path = outline([text_element(0, size, s, size, INK, family, weight)], 4000, size * 2)
    xs = []
    for d in re.findall(r' d="([^"]*[CLZ][^"]*)"', path):
        numbers = re.findall(r"-?\d+(?:\.\d+)?", d)
        xs += [float(n) for n in numbers[::2]]
    return max(xs, default=0)


def data_uri(path, mime="image/webp"):
    return f"data:{mime};base64," + base64.b64encode(Path(path).read_bytes()).decode()


def image_size(path):
    out = subprocess.run(
        ["magick", "identify", "-format", "%w %h", str(path)],
        capture_output=True,
        check=True,
    ).stdout.split()
    return int(out[0]), int(out[1])


class Panel:
    def __init__(self, width, height, label):
        self.width, self.height, self.label = width, height, label
        self.shapes, self.texts, self.defs = [], [], []
        self.clips = 0

    def add(self, markup):
        self.shapes.append(markup)

    def rect(self, x, y, w, h, r=0, fill=PLATE, extra=""):
        self.add(
            f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{fill}" {extra}/>'
        )

    def plate(self, x, y, w, h, r=26, fill=PLATE):
        self.rect(x, y, w, h, r, fill)

    def edge(self, x, y, w, h, r=26, opacity=0.09):
        self.rect(
            x + 0.5, y + 0.5, w - 1, h - 1, r, "none",
            f'stroke="{EDGE}" stroke-opacity="{opacity}"',
        )

    def text(self, x, y, s, size, fill=INK, family=SANS, weight=400, anchor="start"):
        self.texts.append(text_element(x, y, s, size, fill, family, weight, anchor))

    def title(self, x, y, s, size=38, fill=INK, anchor="start"):
        self.text(x, y, s, size, fill, SERIF, 400, anchor)

    def clip(self, x, y, w, h, r):
        self.clips += 1
        name = f"c{self.clips}"
        self.defs.append(
            f'<clipPath id="{name}"><rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}"/></clipPath>'
        )
        return f"url(#{name})"

    def image(self, uri, x, y, w, h, r=0, clip=None, fit="xMidYMid slice"):
        clip = clip or self.clip(x, y, w, h, r)
        self.add(
            f'<g clip-path="{clip}"><image x="{x}" y="{y}" width="{w}" height="{h}" '
            f'preserveAspectRatio="{fit}" href="{uri}"/></g>'
        )

    def chips(self, right, y, keys, size=18):
        """Key caps, right aligned, 34 high."""
        x = right
        for key in reversed(keys):
            w = max(34, round(measure(key, size, SANS, 500)) + 22)
            x -= w
            self.rect(x, y, w, 34, 9, RAISED, f'stroke="{EDGE}" stroke-opacity=".14"')
            self.text(x + w / 2, y + 23, key, size, INK, SANS, 500, "middle")
            x -= 7
        return x

    def save(self, name):
        defs = f"<defs>{''.join(self.defs)}</defs>" if self.defs else ""
        svg = (
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {self.width} {self.height}" '
            f'width="{self.width}" height="{self.height}" role="img" aria-label="{esc(self.label)}">'
            f"{defs}{''.join(self.shapes)}{outline(self.texts, self.width, self.height)}</svg>\n"
        )
        (ASSETS / f"{name}.svg").write_text(svg)


def mark(panel, x, y, width, fill=INK):
    """Tacet's mark: a bar, a block and a bar."""
    k = width / 138.88
    for dx, dy, w, h in ((0, 0, 138.88, 19.84), (29.76, 18.81, 79.36, 40.71), (0, 79.36, 138.88, 19.84)):
        panel.rect(round(x + dx * k, 2), round(y + dy * k, 2), round(w * k, 2), round(h * k, 2), 0, fill)


# ---------------------------------------------------------------- hero

def hero():
    H = 1096
    p = Panel(W, H, "Tacet: a calm Hyprland desktop, with a shell written from scratch")
    backdrop = subprocess.run(
        ["magick", str(WALLPAPER), "-resize", "480x", "-blur", "0x9", "-quality", "80", "jpg:-"],
        capture_output=True,
        check=True,
    ).stdout
    uri = "data:image/jpeg;base64," + base64.b64encode(backdrop).decode()
    p.image(uri, 8, 8, W - 16, H - 16, 36)
    p.defs.append(
        f'<linearGradient id="shade" x1="0" y1="0" x2="0" y2="1">'
        f'<stop offset="0" stop-color="{PLATE}" stop-opacity=".94"/>'
        f'<stop offset=".34" stop-color="{PLATE}" stop-opacity=".82"/>'
        f'<stop offset="1" stop-color="{PLATE}" stop-opacity=".3"/></linearGradient>'
    )
    p.rect(8, 8, W - 16, H - 16, 36, "url(#shade)")
    p.edge(8, 8, W - 16, H - 16, 36, 0.12)

    mark(p, 72, 79, 124)
    p.title(222, 168, "Tacet", 138)
    p.title(72, 248, "A calm Hyprland desktop, with a shell written from scratch.", 37, "#cdd2da")

    x = 72
    for label in ("Hyprland in Lua", "AGS v3 and GTK4", "TypeScript", "matugen", "kitty and fish"):
        w = round(measure(label, 19)) + 34
        p.rect(x, 280, w, 40, 20, "#ffffff", 'fill-opacity=".09"')
        p.edge(x, 280, w, 40, 20, 0.12)
        p.text(x + w / 2, 306, label, 19, INK, SANS, 400, "middle")
        x += w + 10

    p.defs.append(
        '<filter id="drop" x="-20%" y="-20%" width="140%" height="150%">'
        '<feDropShadow dx="0" dy="22" stdDeviation="26" flood-color="#000" flood-opacity=".55"/></filter>'
    )
    p.rect(56, 360, 1088, 680, 18, PLATE, 'filter="url(#drop)"')
    p.image(data_uri(ASSETS / "desktop.webp"), 56, 360, 1088, 680, 18)
    p.edge(56, 360, 1088, 680, 18, 0.2)
    p.save("hero")


# ---------------------------------------------------------------- navigation

def pills():
    for name, label in (
        ("live", "Try it live ↗"),
        ("tour", "Tour"),
        ("keys", "Keys"),
        ("install", "Install"),
        ("missing", "Not included"),
        ("dev", "Development"),
    ):
        w = round(measure(label, 22, SANS, 500)) + 60
        p = Panel(w + 12, 52, label)
        p.plate(6, 2, w, 48, 24)
        p.edge(6, 2, w, 48, 24, 0.14)
        p.text(6 + w / 2, 34, label, 22, INK, SANS, 500, "middle")
        p.save(f"nav-{name}")


# ---------------------------------------------------------------- principles

def card(p, x, y, w, h, title, lines):
    p.plate(x, y, w, h)
    p.edge(x, y, w, h)
    p.title(x + 28, y + h - 92, title, 31)
    for i, line in enumerate(lines):
        p.text(x + 28, y + h - 56 + i * 27, line, 19, MUTED)


def toggle(p, x, y, on):
    p.rect(x, y, 34, 19, 9.5, INK if on else "#3a414b")
    p.add(f'<circle cx="{x + (24.5 if on else 9.5)}" cy="{y + 9.5}" r="7" fill="{PLATE if on else INK}"/>')


def principles():
    cw, ch = 384, 348
    p = Panel(W, ch * 2 + 32, "Six ideas: one shell, one ink, start to finish, motion that explains, keyboard first, settings in one place")
    cells = [(8 + c * (cw + 16), 8 + r * (ch + 16)) for r in range(2) for c in range(3)]

    # one shell
    x, y = cells[0]
    card(p, x, y, cw, ch, "One shell", ["Bar, dock, launcher, settings,", "notifications and lock screen."])
    sx, sy = x + 28, y + 28
    p.rect(sx, sy, 328, 176, 14, RAISED)
    p.rect(sx + 10, sy + 9, 308, 10, 5, "#3a414b")
    for i in range(5):
        p.rect(sx + 250 + i * 12, sy + 11, 7, 6, 3, INK)
    p.rect(sx + 18, sy + 34, 56, 56, 12, "#2b323b")
    p.add(f'<circle cx="{sx + 46}" cy="{sy + 62}" r="19" fill="none" stroke="{INK}" stroke-width="2.5"/>')
    p.add(f'<path d="M{sx + 46} {sy + 50}v12l9 6" fill="none" stroke="{INK}" stroke-width="2.5" stroke-linecap="round"/>')
    p.rect(sx + 18, sy + 98, 56, 40, 10, "#2b323b")
    p.rect(sx + 90, sy + 40, 150, 100, 12, "#333b46")
    p.rect(sx + 102, sy + 52, 126, 14, 7, INK, 'fill-opacity=".85"')
    for i in range(3):
        p.rect(sx + 102, sy + 78 + i * 18, 96 - i * 18, 8, 4, MUTED, 'fill-opacity=".7"')
    p.rect(sx + 252, sy + 34, 60, 76, 12, "#2b323b")
    p.rect(sx + 80, sy + 148, 168, 22, 9, "#3a414b")
    for i in range(7):
        p.rect(sx + 88 + i * 22, sy + 153, 13, 12, 4, INK, f'fill-opacity="{0.9 if i % 2 == 0 else 0.6}"')

    # one ink
    x, y = cells[1]
    card(p, x, y, cw, ch, "One ink", ["The colour is your wallpaper's.", "The shell uses it for warnings."])
    for i, opacity in enumerate((1, 0.74, 0.52, 0.34, 0.2)):
        p.add(f'<circle cx="{x + 62 + i * 49}" cy="{y + 80}" r="34" fill="{INK}" fill-opacity="{opacity}" stroke="{PLATE}" stroke-width="3"/>')
    bx, by = x + 96, y + 150
    p.rect(bx, by, 130, 48, 13, "none", f'stroke="{WARN}" stroke-width="3"')
    p.rect(bx + 135, by + 15, 8, 18, 3, WARN)
    p.rect(bx + 8, by + 8, 18, 32, 6, WARN)
    p.text(bx + 155, by + 33, "9%", 25, WARN, SANS, 600)

    # start to finish
    x, y = cells[2]
    card(p, x, y, cw, ch, "Start to finish", ["One mark opens the desktop at", "login and closes it at shutdown."])
    mark(p, x + 144, y + 42, 96)
    p.rect(x + 40, y + 156, 304, 2, 1, FAINT)
    for i, label in enumerate(("Boot", "Lock", "Desktop", "Off")):
        cx = x + 52 + i * 93.5
        p.add(f'<circle cx="{cx}" cy="{y + 157}" r="7" fill="{INK if i == 2 else PLATE}" stroke="{INK}" stroke-width="2"/>')
        p.text(cx, y + 192, label, 17, INK if i == 2 else MUTED, SANS, 400, "middle")

    # motion: the genie
    x, y = cells[3]
    card(p, x, y, cw, ch, "Motion that explains", ["A minimized window pours into", "the dock, so you see where it went."])
    l, t, r = x + 88, y + 22, x + 296
    a, b = l + 92, l + 122  # the dock icon it goes into
    window = f"M{l} {t}H{r}C{r} {t + 32} {r} {t + 64} {r} {t + 96}H{l}C{l} {t + 64} {l} {t + 32} {l} {t}Z"
    neck = f"M{l} {t + 26}H{r}C{r} {t + 80} {b} {t + 86} {b} {t + 136}H{a}C{a} {t + 86} {l} {t + 80} {l} {t + 26}Z"
    gone = f"M{a} {t + 142}H{b}C{b} {t + 143} {b} {t + 144} {b} {t + 145}H{a}C{a} {t + 144} {a} {t + 143} {a} {t + 142}Z"
    p.add(
        "<style>.still{display:none}@media (prefers-reduced-motion:reduce){.moving{display:none}.still{display:inline}}</style>"
        f'<path class="still" d="{neck}" fill="{INK}" fill-opacity=".8"/>'
        f'<path class="moving" d="{window}" fill="{INK}" fill-opacity=".8">'
        f'<animate attributeName="d" dur="6s" repeatCount="indefinite" calcMode="spline" '
        f'keyTimes="0;.3;.44;.56;.7;.86;1" keySplines="{";".join([".4 0 .2 1"] * 6)}" '
        f'values="{";".join([window, window, neck, gone, gone, window, window])}"/></path>'
    )
    p.rect(x + 80, y + 170, 224, 30, 12, "#3a414b")
    for i in range(6):
        p.rect(x + 94 + i * 35, y + 175, 21, 20, 6, INK, f'fill-opacity="{1 if i == 3 else 0.45}"')

    # keyboard first
    x, y = cells[4]
    card(p, x, y, cw, ch, "Keyboard first", ["Everything opens from a key.", "Arrows drive the bar and dock."])
    for kx, kw, label in ((x + 38, 112, "Super"), (x + 178, 170, "Space")):
        p.rect(kx, y + 82, kw, 84, 17, "#07090b")
        p.rect(kx, y + 74, kw, 84, 17, RAISED, f'stroke="{EDGE}" stroke-opacity=".22"')
        p.text(kx + kw / 2, y + 124, label, 25, INK, SANS, 500, "middle")
    p.text(x + 164, y + 124, "+", 24, FAINT, SANS, 400, "middle")

    # settings
    x, y = cells[5]
    card(p, x, y, cw, ch, "No config hunting", ["A Settings app with twelve", "pages and live search."])
    p.rect(x + 28, y + 28, 328, 44, 13, RAISED, f'stroke="{EDGE}" stroke-opacity=".18"')
    p.add(f'<g fill="none" stroke="{MUTED}" stroke-width="2.5" stroke-linecap="round"><circle cx="{x + 52}" cy="{y + 48}" r="7"/><path d="M{x + 57} {y + 53}l6 6"/></g>')
    p.text(x + 72, y + 57, "dock", 20, INK)
    p.rect(x + 116, y + 39, 2, 22, 1, INK)
    for i, (label, on) in enumerate((("Magnification", True), ("Window previews", True), ("Auto-hide", False))):
        ry = y + 84 + i * 44
        p.rect(x + 28, ry, 328, 38, 11, RAISED)
        p.text(x + 46, ry + 25, label, 17, INK)
        toggle(p, x + 308, ry + 10, on)
    p.save("principles")


# ---------------------------------------------------------------- section titles

def headings():
    for name, title, line in (
        ("tour", "Tour", "What is on screen"),
        ("keys", "Keys", "Hold Super and press a lit key"),
        ("install", "Install", "Five steps, the last one optional"),
        ("missing", "Not included", "What the repository leaves out"),
        ("dev", "Development", "Where things live"),
    ):
        for theme, ink, muted in (("dark", INK, MUTED), ("light", "#16191d", "#59616c")):
            p = Panel(W, 128, title)
            p.title(10, 94, title, 66, ink)
            p.text(W - 10, 94, line, 23, muted, SANS, 400, "end")
            p.rect(10, 116, W - 20, 2, 1, muted, 'fill-opacity=".28"')
            p.save(f"h-{name}-{theme}")


# ---------------------------------------------------------------- tour

def wide(name, source, title, lines, keys=()):
    iw, ih = image_size(ASSETS / source)
    w = 1128
    h = round(w * ih / iw)
    top = 100 + len(lines) * 31
    H = top + h + 52
    p = Panel(W, H, f"{title}. {' '.join(lines)}")
    p.plate(8, 8, W - 16, H - 16)
    p.edge(8, 8, W - 16, H - 16)
    p.title(44, 76, title, 44)
    for i, line in enumerate(lines):
        p.text(44, 116 + i * 31, line, 21, MUTED)
    if keys:
        p.chips(W - 44, 44, list(keys))
    p.image(data_uri(ASSETS / source), 36, top, w, h, 18)
    p.save(name)


def half(name, source, title, line, keys=()):
    p = Panel(600, 512, f"{title}. {line}")
    p.plate(8, 8, 584, 496)
    clip = p.clip(8, 8, 584, 496, 26)
    p.image(data_uri(ASSETS / source), 8, 8, 584, 365, clip=clip)
    p.rect(8, 372.5, 584, 1, 0, EDGE, 'fill-opacity=".1"')
    p.title(36, 429, title, 33)
    p.text(36, 471, line, 19, MUTED)
    if keys:
        p.chips(564, 401, list(keys), 17)
    p.edge(8, 8, 584, 496)
    p.save(name)


def water():
    """River's pill in its states, drawn by the shell's own code (pill.mjs)."""
    chars = sorted(set("0:12DeepgramYou switched windows. Text copiedThe mic is muted"))
    beside = measure("HH", PILL_TEXT, SANS, 500)
    widths = {c: measure(f"H{c}H", PILL_TEXT, SANS, 500) - beside for c in chars}
    out = subprocess.run(["node", Path(__file__).with_name("pill.mjs"), json.dumps(widths)], capture_output=True, check=True)
    return json.loads(out.stdout)


def rounded(points, k):
    """A closed outline, rounded off between its points, k times as large."""
    P = [(x * k, y * k) for x, y in points]
    mid = lambda a, b: f"{(a[0] + b[0]) / 2:.1f} {(a[1] + b[1]) / 2:.1f}"
    curves = (f"Q{p[0]:.1f} {p[1]:.1f} {mid(p, q)}" for p, q in zip(P, P[1:] + P[:1]))
    return f"M{mid(P[-1], P[0])}{''.join(curves)}Z"


def pill(p, scene, cx, bottom, k):
    """The pill, k times as large, centred on cx."""
    colour = lambda c: "#%02x%02x%02x" % tuple(c)
    p.add(f'<g transform="translate({cx} {bottom})">')
    p.add(f'<path d="{rounded(scene["bank"], k)}" fill="{WATER_BANK}" stroke="{INK}" stroke-opacity=".2"/>')
    for f in scene["water"]:
        p.add(f'<path d="{rounded(f["points"], k)}" fill="{colour(f["colour"])}"/>')
    for part in scene["stem"]["parts"]:
        p.add(f'<path d="{rounded(part, k)}" fill="{colour(scene["stem"]["colour"])}"/>')
    if scene["cut"]:
        x, y = scene["cut"]["x"] * k, scene["cut"]["y"] * k
        p.add(f'<rect x="{x - 2:.1f}" y="{y - 5:.1f}" width="4" height="10" rx="2" fill="{WATER_ALERT}"/>')
    if scene["ring"]:
        x, y, r = (scene["ring"][v] * k for v in ("x", "y", "r"))
        p.add(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r:.1f}" fill="{WATER_BANK}" stroke="{INK}" stroke-width="{2 * k:.1f}"/>')
    p.add("</g>")
    for l in scene["letters"]:
        # outlined where it lies, then leant with the water under it
        x, y = cx + l["x"] * k, bottom + l["y"] * k
        letter = outline([text_element(x, y + 4.7 * k, l["c"], PILL_TEXT * k, colour(l["colour"]), SANS, 500, "middle")], W, 410)
        p.add(f'<g transform="rotate({math.degrees(l["angle"]):.1f} {x:.1f} {y:.1f})">{letter}</g>')
    if scene["note"]:
        n = scene["note"]
        x, y = cx + n["x"] * k, bottom + n["y"] * k
        mx, my = x + 7 * k, y - 5 * k
        p.add(
            f'<g fill="none" stroke="{WATER_ALERT}" stroke-width="2" stroke-linecap="round">'
            f'<rect x="{mx - 4:.1f}" y="{my - 10:.1f}" width="8" height="14" rx="4"/>'
            f'<path d="M{mx - 8:.1f} {my:.1f}a8 8 0 0 0 16 0M{mx:.1f} {my + 8:.1f}v3M{mx - 9:.1f} {my - 9:.1f}l19 19"/></g>'
        )
        p.text(round(x + 24 * k, 1), round(y + .2 * k, 1), n["text"], PILL_TEXT * k, INK, SANS, 500)


def river():
    title = "River"
    lines = (
        "Push-to-talk dictation. Your speech is recognised in the cloud, with your own API keys: there is no offline mode.",
        "River is a separate program: github.com/aaraadhyahaha/river. This repository has its pill and its key bind.",
    )
    p = Panel(W, 410, f"{title}. {' '.join(lines)}")
    p.plate(8, 8, W - 16, 394)
    p.edge(8, 8, W - 16, 394)
    p.title(44, 76, title, 44)
    for i, line in enumerate(lines):
        p.text(44, 116 + i * 31, line, 21, MUTED)
    p.chips(W - 44, 44, ["Right Alt"])
    scenes = water()
    cw, top = 365, 180
    cards = (
        ("Hold to talk", "A draft shows as you speak."),
        ("Tap for hands-free", "Tap again to finish, Esc to cancel."),
        ("A note if it needs you", "A muted mic, or text copied instead."),
    )
    for i, (name, note) in enumerate(cards):
        x = 36 + i * (cw + 16.5)
        cx, py = x + cw / 2, top + 30
        p.rect(x, top, cw, 194, 18, RAISED)
        pill(p, (scenes["loop"][0], scenes["hands"], scenes["muted"])[i], cx, py + 57, 1.4)
        p.title(cx, top + 133, name, 28, INK, "middle")
        p.text(cx, top + 166, note, 18, MUTED, SANS, 400, "middle")
    p.save("river")


def osd():
    """The shell's OSD (ags/styles/_osd.scss), enlarged, in three of its states."""
    title = "Volume and brightness"
    lines = (
        "One small card above the dock, drawn like the menus. It leaves by itself.",
        "It also answers for the microphone, Caps Lock, the keyboard light and a new sound output.",
    )
    p = Panel(W, 290, f"{title}. {' '.join(lines)}")
    p.plate(8, 8, W - 16, 274)
    p.edge(8, 8, W - 16, 274)
    p.title(44, 76, title, 44)
    for i, line in enumerate(lines):
        p.text(44, 116 + i * 31, line, 21, MUTED)
    cw, ch, top = 365, 62, 184
    for i, (sign, level, value) in enumerate((("light_mode", 0.7, "70%"), ("volume_off", 0.35, "—"), ("mic_off", None, "Mic muted"))):
        x = 36 + i * (cw + 16.5)
        mid = top + ch / 2
        p.rect(x, top, cw, ch, 19, RAISED)
        p.edge(x, top, cw, ch, 19, 0.2)
        p.text(x + 20, mid + 13, sign, 26, INK, SYMBOLS)
        if level is None:
            p.text(x + 61, mid + 7, value, 19)
            continue
        muted = value == "—"
        line = cw - 61 - 84
        p.rect(x + 61, mid - 3.5, line, 7, 3.5, INK, 'fill-opacity=".22"')
        p.rect(x + 61, mid - 3.5, round(line * level), 7, 3.5, INK, 'fill-opacity=".5"' if muted else "")
        p.text(x + cw - 21, mid + 7, value, 19, MUTED if muted else INK, SANS, 400, "end")
    p.save("osd")


def lock():
    p = Panel(W, 756, "Lock screen: a program of its own, with hyprlock as the fallback")
    p.image(data_uri(ASSETS / "lock.webp"), 8, 8, 1184, 740, 26)
    p.defs.append(
        f'<radialGradient id="corner" gradientUnits="userSpaceOnUse" cx="8" cy="8" r="600">'
        f'<stop offset="0" stop-color="{PLATE}" stop-opacity=".95"/>'
        f'<stop offset=".55" stop-color="{PLATE}" stop-opacity=".7"/>'
        f'<stop offset="1" stop-color="{PLATE}" stop-opacity="0"/></radialGradient>'
    )
    p.rect(8, 8, 1184, 740, 26, "url(#corner)")
    p.title(44, 76, "Lock screen", 44)
    for i, line in enumerate(("A program of its own, with hyprlock", "as the fallback. Shutting down asks", "apps to close and waits for unsaved", "work. It never forces them.")):
        p.text(44, 116 + i * 31, line, 21, "#c3c9d2")
    p.chips(W - 44, 44, ["Super", "L"])
    p.edge(8, 8, 1184, 740)
    p.save("lock")


def tour():
    wide("menubar", "menus.webp", "Menu bar", [
        "A logo menu, menus for the app in focus, workspaces and a status menu for each thing that has one.",
        "Microphone, camera, screen recording and the focus timer appear only while in use.",
    ])
    wide("dock", "dock.webp", "Dock", [
        "Magnification, badges, window previews, folder stacks, Trash and per-app sound.",
        "Drag to reorder, drop files on an app, or assign an app to a workspace.",
    ], ["Super", "H"])
    half("launcher", "launcher.webp", "Launcher", "Apps and actions. It learns what you pick.", ["Super", "Space"])
    half("files", "files.webp", "File search", "Names and previews in the same field.", ["Super", "Shift", "F"])
    half("clipboard", "clipboard.webp", "Clipboard", "Everything you copied, with a preview.", ["Super", "Shift", "V"])
    half("stack", "stack.webp", "Folder stacks", "Open a folder straight from the dock.")
    wide("windows", "tiled.webp", "Windows", [
        "Dwindle tiling with soft blur. A floated window remembers its size and place for each app.",
        "The Desk puts one PDF beside one browser window and holds notifications back.",
    ], ["Super", "D"])
    river()
    lock()
    half("settings", "settings.webp", "Settings", "Twelve pages, searchable.", ["Super", ","])
    half("notices", "datemenu.webp", "Notifications", "Toasts drop from the clock, then wait by the calendar.", ["Super", "N"])
    half("widgets", "widgets.webp", "Widgets", "Drag them out of the gallery.", ["Super", "G"])
    half("capture", "shotmenu.webp", "Screenshots", "Region, window or screen, then edit or copy. Or record.", ["Print"])
    osd()
    wide("themes", "themes.webp", "Light and dark", [
        "Pick a wallpaper from a grid, with the arrow keys or the mouse. matugen then tints the surfaces",
        "from it and themes the shell, kitty, fish, starship, GTK, Qt and hyprlock together.",
    ], ["Super", "W"])


# ---------------------------------------------------------------- keyboard

ROWS = [
    [("`", 1), *[(k, 1) for k in "1234567890"], ("-", 1.5)],
    [("Tab", 1.5), *[(k, 1) for k in "QWERTYUIOP"], ("[", 1)],
    [("Caps", 1.75), *[(k, 1) for k in "ASDFGHJKL"], (";", 1), ("'", 0.75)],
    [("Shift", 2.25), *[(k, 1) for k in "ZXCVBNM"], (",", 1), (".", 1), ("Shift ", 1.25)],
    [("Ctrl", 1.25), ("Super", 1.5), ("Alt", 1.25), ("Space", 2.5), ("Alt ", 1.25), ("Print", 1.75),
     ("←", 0.75), ("↑", 0.75), ("↓", 0.75), ("→", 0.75)],
]

BOUND = {
    "Q": "Terminal", "W": "Wallpaper", "E": "Files", "O": "Find PDF", "P": "Pseudo",
    "A": "Controls", "S": "Scratch", "D": "Desk", "F": "Focus", "G": "Widgets",
    "H": "Minimize", "J": "Split", "L": "Lock", "X": "Power", "C": "Close",
    "V": "Float", "N": "Notices", "M": "Power", ",": "Settings", ".": "Emoji",
    "Space": "Launcher", "Print": "Capture",
    **{k: "" for k in "1234567890"},
    "←": "", "↑": "", "↓": "", "→": "",
}


def keyboard():
    unit, kh, gap = 1136 / 12.5, 84, 8
    H = 8 + 28 + 5 * (kh + gap) + 108
    p = Panel(W, H, "Keyboard map of the shortcuts used with Super, and Right Alt for dictation. The full list is below.")
    p.plate(8, 8, W - 16, H - 16)
    p.edge(8, 8, W - 16, H - 16)
    y = 36
    for row in ROWS:
        x = 36.0
        for key, units in row:
            w = units * unit - gap
            label = key.strip()
            if label == "Super":
                p.rect(x - 3, y - 3, w + 6, kh + 6, 14, "none", f'stroke="{INK}" stroke-width="2"')
            lit = label in BOUND or label == "Super"
            talk = key == "Alt "  # River's key: bound, but without Super, so outlined rather than lit
            p.rect(round(x, 1), y, round(w, 1), kh, 11, INK if lit else RAISED)
            if talk:
                p.rect(round(x + 1, 1), y + 1, round(w - 2, 1), kh - 2, 10, "none", f'stroke="{INK}" stroke-width="2"')
            colour = PLATE if lit else INK if talk else FAINT
            action = "hold" if label == "Super" else "Dictate" if talk else BOUND.get(label, "")
            if action:
                p.text(round(x + 11, 1), y + 33, label, 23, colour, SANS, 600)
                p.text(round(x + 11, 1), y + kh - 15, action, 14, MUTED if talk else "#3d444e", SANS, 500)
            else:
                p.text(round(x + w / 2, 1), y + kh / 2 + 7, label, 19 if lit else 17, colour, SANS, 600 if lit else 400, "middle")
            x += units * unit
        y += kh + gap
    p.text(44, y + 36, "1 to 0 switch workspace. Arrows move focus. Right Alt, without Super, is for dictation.", 21, INK)
    p.text(44, y + 70, "Add Shift to find files (F), open the clipboard (V), hide an app (H) or reach the menu bar (M) and dock (D).", 19, MUTED)
    p.save("keyboard")


# ---------------------------------------------------------------- install steps

def steps():
    p = Panel(W, 208, "Install steps: packages, config, native parts, first run, then login and boot (optional)")
    p.plate(8, 8, W - 16, 192)
    p.edge(8, 8, W - 16, 192)
    items = (
        ("Packages", "pacman and AUR"),
        ("Config", "copy into ~/.config"),
        ("Native parts", "wallpaper, dock, lock"),
        ("First run", "colours, then log in"),
        ("Login and boot", "optional"),
    )
    step = (W - 16) / 5
    centres = [8 + step * (i + 0.5) for i in range(5)]
    p.rect(centres[0], 67, centres[3] - centres[0], 2, 1, FAINT)
    p.add(f'<path d="M{centres[3]} 68H{centres[4]}" stroke="{FAINT}" stroke-width="2" stroke-dasharray="5 7"/>')
    for i, (cx, (title, note)) in enumerate(zip(centres, items)):
        optional = i == 4
        p.add(f'<circle cx="{cx}" cy="68" r="25" fill="{PLATE if optional else INK}" stroke="{INK}" stroke-width="2"/>')
        p.text(cx, 76, str(i + 1), 22, INK if optional else PLATE, SANS, 700, "middle")
        p.title(cx, 135, title, 28, INK, "middle")
        p.text(cx, 167, note, 17, MUTED, SANS, 400, "middle")
    p.save("steps")


# ---------------------------------------------------------------- reference panels

def prefixes():
    p = Panel(W, 232, "Launcher prefixes and typed actions")
    p.plate(8, 8, W - 16, 216)
    p.edge(8, 8, W - 16, 216)
    p.title(44, 68, "Type more than a name", 33)
    items = (("=", "calculate"), (":", "emoji"), (">", "run a command"), ("/", "files"), (",", "PDFs"))
    for i, (key, label) in enumerate(items):
        x = 44 + i * 224
        p.rect(x, 92, 46, 46, 12, INK)
        p.text(x + 23, 124, key, 27, PLATE, SANS, 700, "middle")
        p.text(x + 60, 122, label, 19, MUTED)
    x = 44
    for action in ("timer 10m tea", "vol 30", "wifi off", "dark", "focus 25"):
        w = round(measure(action, 19)) + 34
        p.rect(x, 160, w, 40, 11, RAISED, f'stroke="{EDGE}" stroke-opacity=".14"')
        p.text(x + w / 2, 186, action, 19, INK, SANS, 400, "middle")
        x += w + 10
    p.save("prefixes")


def missing():
    items = (
        ("Tacet Serif", ["Cut from Newsreader. Without it,", "titles use SF Pro or your serif."], ""),
        ("Pane Voice icons", ["Symbols can use Material Symbols", "Rounded. Set your app icons in"], "hypr/scripts/theme-apply.sh"),
        ("SF Pro", ["Apple's font. Without it you get", "your default sans-serif."], ""),
        ("MacTahoe cursors", ["Set your own in env.lua and", "autostart.lua, both in"], "hypr/conf/"),
        ("slate", ["A todo overlay on Super + T.", "Remove the bind in"], "hypr/conf/binds.lua"),
    )
    ch = 178
    p = Panel(W, ch * 3 + 48, "Not included")
    for i, (name, lines, path) in enumerate(items):
        row, col = divmod(i, 3)
        cw = (W - 16 - 16 * (2 - row)) // (3 - row)  # three cards, then two wider ones
        x, y = 8 + col * (cw + 16), 8 + row * (ch + 16)
        p.rect(x + 1, y + 1, cw - 2, ch - 2, 22, "none", f'stroke="{FAINT}" stroke-width="2" stroke-dasharray="7 7"')
        p.rect(x + 6, y + 6, cw - 12, ch - 12, 18, PLATE)
        p.title(x + 28, y + 56, name, 30)
        for n, line in enumerate(lines):
            p.text(x + 28, y + 96 + n * 27, line, 19, MUTED)
        if path:
            p.text(x + 28, y + 150, path, 18, INK, "Adwaita Mono")
    x, y = 8, 8 + 2 * (ch + 16)
    p.rect(x + 1, y + 1, W - 18, ch - 2, 22, "none", f'stroke="{FAINT}" stroke-width="2" stroke-dasharray="7 7"')
    p.rect(x + 6, y + 6, W - 28, ch - 12, 18, PLATE)
    p.title(x + 28, y + 56, "River", 30)
    for n, line in enumerate((
        "The dictation service behind Right Alt: a separate program, github.com/aaraadhyahaha/river. It uses the cloud.",
        "Without it the pill never appears and the key does nothing useful. Remove the bind in",
    )):
        p.text(x + 28, y + 96 + n * 27, line, 19, MUTED)
    p.text(x + 28, y + 150, "hypr/conf/binds.lua", 18, INK, "Adwaita Mono")
    p.save("missing")


def folder(p, x, y, opacity=0.85):
    p.add(f'<path d="M{x} {y + 3}q0-3 3-3h8l4 4h11q3 0 3 3v13q0 3-3 3h-23q-3 0-3-3z" fill="{INK}" fill-opacity="{opacity}"/>')


def tree():
    p = Panel(W, 490, "Repository layout: ags is the shell, hypr the compositor config, matugen the colour templates, kitty, fish, fastfetch and yazi the terminal side, and todoist-theme gives Todoist Vaultite's colours")
    p.plate(8, 8, W - 16, 474)
    p.edge(8, 8, W - 16, 474)
    folder(p, 44, 40)
    p.text(84, 59, "ags", 23, INK, "Adwaita Mono", 700)
    p.text(250, 59, "the shell", 20, MUTED)
    children = (
        ("widget", "one folder per feature"),
        ("service", "system state, timers, preferences"),
        ("styles", "one SCSS partial per widget"),
        ("native", "C and Rust: dock effects, lock screen, wallpaper, boot"),
    )
    p.rect(58, 72, 2, 3 * 46 + 36, 1, FAINT)
    for i, (name, note) in enumerate(children):
        y = 92 + i * 46
        p.rect(59, y + 14, 26, 2, 1, FAINT)
        p.rect(94, y, 132, 32, 9, RAISED)
        p.text(108, y + 22, name, 19, INK, "Adwaita Mono")
        p.text(250, y + 22, note, 20, MUTED)
    for i, (name, note) in enumerate((
        ("hypr", "Hyprland config in Lua, idle config, theme scripts"),
        ("matugen", "colour templates for everything that is themed"),
        ("kitty  fish  fastfetch  yazi", "terminal, shell, greeting, files"),
    )):
        y = 292 + i * 46
        folder(p, 44, y)
        p.text(84, y + 19, name, 21, INK, "Adwaita Mono", 700)
        p.text(84 + max(166, measure(name, 21, "Adwaita Mono", 700) + 28), y + 19, note, 20, MUTED)
    # an extra, so quieter than the rows above
    folder(p, 44, 430, 0.35)
    p.text(84, 448, "todoist-theme", 18, MUTED, "Adwaita Mono")
    p.text(250, 448, "Todoist in Vaultite's colours", 18, FAINT)
    p.save("tree")


def docs():
    for name, title, lines in (
        ("map", "Feature map", ["Which files make", "up each feature."]),
        ("principles", "Principles", ["Why it is designed", "this way."]),
        ("design", "Design rules", ["Tokens, type", "and motion."]),
        ("lab", "Test lab", ["Try changes in a", "nested session."]),
    ):
        p = Panel(300, 168, f"{title}: {' '.join(lines)}")
        p.plate(6, 6, 288, 156, 22)
        p.edge(6, 6, 288, 156, 22, 0.14)
        p.title(28, 56, title, 31)
        for i, line in enumerate(lines):
            p.text(28, 94 + i * 27, line, 19, MUTED)
        p.add(f'<path d="M252 34h16v16M268 34l-18 18" fill="none" stroke="{MUTED}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>')
        p.save(f"doc-{name}")


# ---------------------------------------------------------------- footer

def footer():
    for theme, ink, muted in (("dark", INK, MUTED), ("light", "#16191d", "#59616c")):
        p = Panel(W, 210, "Tacet: the word in sheet music that tells an instrument to stay silent")
        for i in range(5):
            y = 36 + i * 14
            p.rect(120, y, 410, 1, 0, muted, 'fill-opacity=".35"')
            p.rect(670, y, 410, 1, 0, muted, 'fill-opacity=".35"')
        mark(p, 560, 36, 80, ink)
        p.title(W / 2, 160, "Tacet is the word in sheet music that tells an instrument to stay silent.", 31, ink, "middle")
        p.text(W / 2, 198, "This desktop does a lot, and draws little attention to itself.", 20, muted, SANS, 400, "middle")
        p.save(f"footer-{theme}")


if __name__ == "__main__":
    for build in (hero, pills, principles, headings, tour, prefixes, keyboard, steps, missing, tree, docs, footer):
        build()

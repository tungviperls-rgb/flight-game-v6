#!/usr/bin/env python3
"""Rasterize recorded Sable Fjord Run draw commands into PNG screenshots.

The commands come from the game's own renderer (tools/make-shots.mjs), so the
screenshots show real gameplay scenes, just painted by Pillow instead of a
browser canvas. Usage: python3 tools/rasterize.py
"""
import json
import math
import os
import re
import sys

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
FONT_DIRS = ["/usr/share/fonts/truetype/dejavu", "/usr/share/fonts/truetype/liberation"]


def font(size, weight):
    size = max(8, int(round(size)))
    names = (["DejaVuSans-Bold.ttf", "LiberationSans-Bold.ttf"] if str(weight) >= "600"
             else ["DejaVuSans.ttf", "LiberationSans-Regular.ttf"])
    for d in FONT_DIRS:
        for name in names:
            path = os.path.join(d, name)
            if os.path.exists(path):
                return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def parse_color(value, alpha=1.0):
    if value is None:
        return (0, 0, 0, 0)
    value = str(value).strip()
    a = alpha
    if value.startswith("#"):
        h = value[1:]
        if len(h) == 3:
            h = "".join(c * 2 for c in h)
        r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
    else:
        m = re.match(r"rgba?\(([^)]+)\)", value)
        parts = [float(p) for p in m.group(1).split(",")]
        r, g, b = parts[0], parts[1], parts[2]
        if len(parts) > 3:
            a = a * parts[3]
    return (int(r), int(g), int(b), max(0, min(255, int(round(a * 255)))))


class Painter:
    def __init__(self, w, h):
        self.img = Image.new("RGBA", (w, h), (29, 36, 71, 255))
        self.w, self.h = w, h

    def _draw(self, bbox, fn, alpha):
        """Draw fn(draw, offset) either directly (opaque) or via a cropped
        overlay so translucent shapes composite like a browser canvas."""
        if alpha >= 0.995:
            fn(ImageDraw.Draw(self.img), (0, 0))
            return
        x0 = max(0, int(math.floor(bbox[0])) - 2)
        y0 = max(0, int(math.floor(bbox[1])) - 2)
        x1 = min(self.w, int(math.ceil(bbox[2])) + 2)
        y1 = min(self.h, int(math.ceil(bbox[3])) + 2)
        if x1 <= x0 or y1 <= y0:
            return
        overlay = Image.new("RGBA", (x1 - x0, y1 - y0), (0, 0, 0, 0))
        fn(ImageDraw.Draw(overlay), (-x0, -y0))
        self.img.alpha_composite(overlay, (x0, y0))

    def sky(self, stops):
        stops = sorted((float(at), parse_color(c)) for at, c in stops)
        px = self.img.load()
        for y in range(self.h):
            t = y / max(1, self.h - 1)
            for i in range(len(stops) - 1):
                a0, c0 = stops[i]
                a1, c1 = stops[i + 1]
                if a0 <= t <= a1:
                    k = 0 if a1 == a0 else (t - a0) / (a1 - a0)
                    color = tuple(int(c0[j] + (c1[j] - c0[j]) * k) for j in range(3)) + (255,)
                    break
            else:
                color = stops[-1][1]
            for x in range(self.w):
                px[x, y] = color

    def poly(self, pts, fill, alpha=1.0):
        color = parse_color(fill, alpha)
        xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
        self._draw((min(xs), min(ys), max(xs), max(ys)),
                   lambda d, o: d.polygon([(x + o[0], y + o[1]) for x, y in pts], fill=color),
                   color[3] / 255)

    def circle(self, x, y, r, fill, alpha=1.0):
        self.ellipse(x, y, r, r, fill, alpha)

    def ellipse(self, x, y, rx, ry, fill, alpha=1.0, rot=0.0):
        color = parse_color(fill, alpha)
        rx, ry = max(0.4, rx), max(0.4, ry)
        if not rot:
            self._draw((x - rx, y - ry, x + rx, y + ry),
                       lambda d, o: d.ellipse([x - rx + o[0], y - ry + o[1],
                                               x + rx + o[0], y + ry + o[1]], fill=color),
                       color[3] / 255)
            return
        # Rotated ellipse: approximate with a polygon (canvas rotates clockwise
        # in screen space, matching the sign used here).
        pts = []
        for i in range(40):
            a = i / 40 * math.tau
            ex, ey = math.cos(a) * rx, math.sin(a) * ry
            pts.append((x + ex * math.cos(rot) - ey * math.sin(rot),
                        y + ex * math.sin(rot) + ey * math.cos(rot)))
        self.poly(pts, fill, alpha)

    def ring(self, x, y, r, color_value, width, alpha=1.0):
        color = parse_color(color_value, alpha)
        r = max(0.6, r)
        self._draw((x - r - width, y - r - width, x + r + width, y + r + width),
                   lambda d, o: d.ellipse([x - r + o[0], y - r + o[1],
                                           x + r + o[0], y + r + o[1]],
                                          outline=color, width=max(1, int(round(width)))),
                   color[3] / 255)

    def line(self, x1, y1, x2, y2, color_value, width, alpha=1.0):
        color = parse_color(color_value, alpha)
        w = max(1, int(round(width)))
        self._draw((min(x1, x2) - w, min(y1, y2) - w, max(x1, x2) + w, max(y1, y2) + w),
                   lambda d, o: d.line([x1 + o[0], y1 + o[1], x2 + o[0], y2 + o[1]],
                                       fill=color, width=w, joint="curve"),
                   color[3] / 255)

    def rect(self, x, y, w, h, fill, alpha=1.0):
        color = parse_color(fill, alpha)
        self._draw((x, y, x + w, y + h),
                   lambda d, o: d.rectangle([x + o[0], y + o[1], x + w + o[0], y + h + o[1]], fill=color),
                   color[3] / 255)

    def text(self, s, x, y, size, color_value, align="left", weight="600", alpha=1.0):
        if alpha <= 0:
            return
        color = parse_color(color_value, alpha)
        fnt = font(size, weight)
        anchor = {"left": "ls", "center": "ms", "right": "rs"}.get(align, "ls")
        # Wide enough for the whole string in any alignment.
        half_w = len(s) * size * 0.42 + size
        bbox = (x - half_w * 2, y - size * 1.5, x + half_w * 2, y + size * 0.8)

        def paint(d, o):
            d.text((x + o[0] + 1.5, y + o[1] + 1.5), s, font=fnt,
                   fill=(5, 8, 16, int(165 * alpha)), anchor=anchor)
            d.text((x + o[0], y + o[1]), s, font=fnt, fill=color, anchor=anchor)

        self._draw(bbox, paint, min(alpha, 0.99))


def main():
    src = os.path.join(HERE, "shots-commands.json")
    with open(src, encoding="utf-8") as fh:
        shots = json.load(fh)
    out_dir = os.path.join(ROOT, "screenshots")
    os.makedirs(out_dir, exist_ok=True)
    for shot in shots:
        painter = Painter(shot["width"], shot["height"])
        for cmd in shot["commands"]:
            op, args = cmd[0], cmd[1:]
            getattr(painter, op)(*args)
        dest = os.path.join(out_dir, shot["file"])
        painter.img.convert("RGB").save(dest, "PNG", optimize=True)
        print(f"{dest}  {shot['width']}x{shot['height']}  {os.path.getsize(dest)} bytes")
    return 0


if __name__ == "__main__":
    sys.exit(main())

# Draws the CreasePoints mark: red cricket ball with seam + gold plus badge, on navy.
import sys
from PIL import Image, ImageDraw

NAVY = (19, 35, 91, 255); RED = (214, 40, 57, 255); DARKRED = (160, 24, 40, 255)
WHITE = (255, 255, 255, 255); GOLD = (245, 183, 0, 255); INK = (16, 32, 74, 255)
out = sys.argv[1]

def mark(size, bg=None, mono=False, scale=1.0):
    S = size * 4
    im = Image.new("RGBA", (S, S), bg or (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    cx, cy, r = S * 0.47, S * 0.53, S * 0.30 * scale
    body = WHITE if mono else RED
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=body)
    if not mono:  # clean crescent shade, lower right
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=DARKRED)
        d.ellipse([cx - r * 1.0, cy - r * 1.0, cx + r * 0.9, cy + r * 0.9], fill=RED)
    import math
    seam = (0, 0, 0, 0) if mono else WHITE
    w = max(2, int(r * 0.07))
    ex, ey = r * 1.0, r * 1.3          # seam ellipse radii; centre sits left so the seam bows right
    ox = cx - ex * 0.93
    def sx(y, off):
        k = (y - cy) / ey
        return ox + off + ex * math.sqrt(max(0.0, 1 - k * k))
    for off in (-r * 0.15, r * 0.15):
        pts = [(sx(cy + t * r / 40, off), cy + t * r / 40) for t in range(-34, 35)]
        d.line(pts, fill=seam, width=w, joint="curve")
    for t in range(-4, 5):  # stitches across the seam
        y = cy + t * r * 0.19
        d.line([sx(y, -r * 0.27), y - r * 0.035, sx(y, r * 0.27), y + r * 0.035], fill=seam, width=max(1, int(w * 0.6)))
    # gold plus badge, top right
    bx, by, br = cx + r * 0.78, cy - r * 0.78, r * 0.42
    d.ellipse([bx - br, by - br, bx + br, by + br], fill=WHITE if mono else GOLD, outline=(0, 0, 0, 0) if mono else NAVY, width=int(br * 0.14))
    pc = (0, 0, 0, 0) if mono else INK
    a, t = br * 0.55, br * 0.18
    d.rectangle([bx - a, by - t, bx + a, by + t], fill=pc)
    d.rectangle([bx - t, by - a, bx + t, by + a], fill=pc)
    return im.resize((size, size), Image.LANCZOS)

mark(1024, NAVY).save(f"{out}/icon.png")
Image.new("RGBA", (512, 512), NAVY).save(f"{out}/android-icon-background.png")
mark(512, scale=0.72).save(f"{out}/android-icon-foreground.png")   # inside the adaptive safe zone
mark(432, mono=True, scale=0.72).save(f"{out}/android-icon-monochrome.png")
mark(400).save(f"{out}/splash-icon.png")
mark(48, NAVY).save(f"{out}/favicon.png")

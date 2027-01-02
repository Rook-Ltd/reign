#!/usr/bin/env python3
"""Copy Rook brand derivatives over every upstream image touchpoint. Re-runnable.
Run rebrand/gen_assets.py first. Requires Pillow."""
import re
import shutil
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
G = ROOT / "brand" / "generated"
# Docs site static images: Docusaurus kept them in website/static/img; upstream v1.1.0 moved the
# docs to Fumadocs/Next.js in apps/docs (public/img). Use whichever this tree has.
DOCS_IMG = next((d for d in (ROOT / "website/static/img", ROOT / "apps/docs/public/img") if d.is_dir()),
                ROOT / "apps/docs/public/img")

def png(src: Path, dst: Path, size: int):
    Image.open(src).convert("RGBA").resize((size, size), Image.LANCZOS).save(dst)

mark = G / "rook-mark-2048.png"
outline = G / "rook-mark-outline-1024.png"

# README + docs banner / social
shutil.copy(G / "banner.png", ROOT / "assets/banner.png")
shutil.copy(G / "banner.png", DOCS_IMG / "reign-banner.png")
# Docs site logo + favicons (outline reads better small)
png(mark, DOCS_IMG / "logo.png", 512)
png(mark, DOCS_IMG / "apple-touch-icon.png", 180)
png(outline, DOCS_IMG / "favicon-16x16.png", 16)
png(outline, DOCS_IMG / "favicon-32x32.png", 32)
shutil.copy(G / "favicon.ico", DOCS_IMG / "favicon.ico")
shutil.copy(G / "rook-mark-outline.svg", DOCS_IMG / "favicon.svg")
(DOCS_IMG / "nous-logo.png").unlink(missing_ok=True)
# Web dashboard favicon (index.html declares it as svg+xml; ship an .ico anyway, browsers sniff)
shutil.copy(G / "favicon.ico", ROOT / "web/public/favicon.ico")
# Desktop app (Electron)
shutil.copy(G / "icon.icns", ROOT / "apps/desktop/assets/icon.icns")
shutil.copy(G / "icon.ico", ROOT / "apps/desktop/assets/icon.ico")
png(mark, ROOT / "apps/desktop/assets/icon.png", 1024)
png(mark, ROOT / "apps/desktop/public/apple-touch-icon.png", 180)
png(mark, ROOT / "apps/desktop/public/rook-mark.png", 512)
# Empty-chat imagemark (masked in chat/intro.tsx): the outline mark, viewBox cropped to the
# mark itself so `contain` sizes the ring rather than the 1366-wide artboard.
_svg = (G / "rook-mark-outline.svg").read_text()
_svg = re.sub(r'viewBox="[^"]*"', 'viewBox="318 22 725 725"', _svg).replace(' style="enable-background:new 0 0 1366 768;"', "")
(ROOT / "apps/desktop/public/rook-mark-outline.svg").write_text(_svg)
(ROOT / "web/public/rook-mark-outline.svg").write_text(_svg)  # dashboard sidebar mark
(ROOT / "apps/desktop/public/nous-girl.jpg").unlink(missing_ok=True)
for p in [ROOT / "apps/desktop/public/reign.png", ROOT / "apps/desktop/public/reign-sprite.png"]:
    p.unlink(missing_ok=True)
shutil.rmtree(ROOT / "apps/desktop/public/reign-frames", ignore_errors=True)
# Desktop backdrop: rendered at 2.5% opacity with mix-blend-difference + invert,
# so a plain black outline mark on white becomes a faint watermark.
W = 2000
bg = Image.new("RGB", (W, int(W * 1.6)), (255, 255, 255))
m = Image.open(outline).convert("RGBA").resize((int(W * 0.8), int(W * 0.8)), Image.LANCZOS)
bg.paste(m, (int(W * 0.1), int(W * 0.25)), m)
bg.save(ROOT / "apps/desktop/public/ds-assets/filler-bg0.jpg", quality=85)
# Tauri bootstrap installer
ti = ROOT / "apps/bootstrap-installer/src-tauri/icons"
png(mark, ti / "32x32.png", 32)
png(mark, ti / "128x128.png", 128)
png(mark, ti / "128x128@2x.png", 256)
shutil.copy(G / "icon.icns", ti / "icon.icns")
shutil.copy(G / "icon.ico", ti / "icon.ico")
png(mark, ROOT / "apps/bootstrap-installer/public/rook-mark.png", 512)
(ROOT / "apps/bootstrap-installer/public/nous-girl.jpg").unlink(missing_ok=True)
# Touchpoints upstream added after the fork (skipped on an older tree that lacks them): the
# dark/dock/Windows-dark app icons, the macOS 26 Icon Composer layers, the docs dark logo, and
# the nous-girl marks. BrandMark shows the Rook mark, but those files still ship and other
# checks list them, so they are overwritten rather than deleted.
def place(src_fn, dst: Path):
    if dst.parent.is_dir():
        src_fn(dst)

for name in ("icon-dark.icns",):
    place(lambda d: shutil.copy(G / "icon.icns", d), ROOT / "apps/desktop/assets" / name)
place(lambda d: shutil.copy(G / "icon.ico", d), ROOT / "apps/desktop/assets/icon-dark.ico")
for rel in ("apps/desktop/assets/icon-dark.png", "apps/desktop/assets/icon-mac.png",
            "apps/desktop/assets/icon.icon/Assets/art-light.png",
            "apps/desktop/assets/icon.icon/Assets/art-dark.png",
            "apps/desktop/assets/icon.icon/Assets/mono.png"):
    place(lambda d: png(mark, d, 1024), ROOT / rel)
place(lambda d: png(mark, d, 512), DOCS_IMG / "logo-dark.png")
for rel in ("apps/desktop/public/nous-girl.png", "apps/desktop/public/nous-girl-dark.png",
            "apps/bootstrap-installer/public/nous-girl.png"):
    if (ROOT / rel).exists():
        png(mark, ROOT / rel, 256)
if (DOCS_IMG / "nous-logo-dark.png").exists():
    png(mark, DOCS_IMG / "nous-logo-dark.png", 150)
# Upstream v1.x "Portal" interface: its wing glyph (catalog-wing-retro.svg) is a luminance mask in the
# sidebar badge, the boot-failure screen and catalog art. Swap in a Rook silhouette: the rook outline is
# the tail of rook-mark.svg's disk path (after the outer arc), closed along its base. Same 78.1x156.92
# box the CSS sizes the mask to, light fill (luminance mask), no rotation needed (mapping.yaml drops it).
def _rook_glyph(dst: Path):
    d = re.findall(r' d="([^"]+)"', (G / "rook-mark.svg").read_text(encoding="utf-8"))[0]
    start = "560.082031 673.242188"
    rook = "M " + start + " " + d[d.index(start) + len(start):].strip().rstrip("Z").strip() + " Z"
    dst.write_text('<svg xmlns="http://www.w3.org/2000/svg" width="78.1" height="156.92" viewBox="194 100 380 640" '
                   f'fill="none"><path fill="#F2F2F2" d="{rook}"/></svg>\n', encoding="utf-8")
place(_rook_glyph, ROOT / "apps/desktop/src/assets/catalog-wing-retro.svg")
print("images placed")

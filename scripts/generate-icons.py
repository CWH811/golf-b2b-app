#!/usr/bin/env python3
"""Generate GCore's square PWA icons from the existing brand asset.

SUPERSEDED: PWA icons are generated at runtime (lib/icon-image.tsx)
and the logo is served from base64 in lib/logo-image.ts via
app/logo.jpg/route.ts — binary files can't be pushed through the
text-only deploy tooling. Kept for reference only; the source asset
below no longer exists as a file. The manifest previously
pointed at that wide image while claiming 192x192 / 512x512, which
browsers reject or letterbox. This script crops the square "G" mark
out of the wordmark and writes proper square icons:

  public/icons/icon-192.png          192x192  (purpose: any)
  public/icons/icon-512.png          512x512  (purpose: any)
  public/icons/icon-maskable-512.png 512x512  (purpose: maskable —
                                     the G sits inside the center
                                     safe zone over a blurred fill
                                     of the same concrete texture)
  public/apple-touch-icon.png        180x180  (iOS home screen)

Run from the repo root:  python3 scripts/generate-icons.py
Requires Pillow:         pip install Pillow
"""

from pathlib import Path

from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "public" / "logo.jpg"
ICONS_DIR = ROOT / "public" / "icons"

# Square crop around the "G" in the 1408x768 wordmark. Chosen so the
# neighboring "C" (starts ~x=435) and the tagline (starts ~y=480)
# stay out of frame.
G_CROP = (150, 205, 410, 465)  # 260x260


def load_g_mark() -> Image.Image:
    logo = Image.open(SOURCE).convert("RGB")
    if logo.size != (1408, 768):
        raise SystemExit(
            f"Unexpected logo size {logo.size}; re-check G_CROP before regenerating."
        )
    return logo.crop(G_CROP)


def save(image: Image.Image, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path, format="PNG", optimize=True)
    print(f"wrote {path.relative_to(ROOT)} ({image.size[0]}x{image.size[1]})")


def main() -> None:
    g = load_g_mark()

    for size in (192, 512):
        save(g.resize((size, size), Image.LANCZOS), ICONS_DIR / f"icon-{size}.png")

    save(g.resize((180, 180), Image.LANCZOS), ROOT / "public" / "apple-touch-icon.png")

    # Maskable: platforms may crop to a circle/squircle, so keep the
    # mark inside the center ~72% and fill the rest with a blurred,
    # darkened version of the same crop so the concrete texture
    # continues to the edges with no visible seam.
    canvas_size = 512
    background = (
        g.resize((canvas_size, canvas_size), Image.LANCZOS)
        .filter(ImageFilter.GaussianBlur(radius=24))
        .point(lambda value: int(value * 0.72))
    )
    mark_size = int(canvas_size * 0.72)
    mark = g.resize((mark_size, mark_size), Image.LANCZOS)
    offset = (canvas_size - mark_size) // 2
    background.paste(mark, (offset, offset))
    save(background, ICONS_DIR / "icon-maskable-512.png")


if __name__ == "__main__":
    main()

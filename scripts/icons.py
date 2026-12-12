#!/usr/bin/env python3
"""Makes the site's icons from the app icon master (twistcraft repo design/icon/icon-1024.png).

Usage: python3 scripts/icons.py <path to icon-1024.png>
Writes favicon-32.png, favicon.png (96), favicon.ico (16-64), apple-touch-icon.png (180, square:
iOS rounds it) and assets/img/mark-64/128/256.png (rounded like the app icon), and copies the
master to og-icon.png for scripts/og.html. Then render og.png from scripts/og.html (see there).
"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parent.parent
master = Image.open(sys.argv[1]).convert('RGB')


def rounded(size):
    big = size * 4
    mask = Image.new('L', (big, big), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, big - 1, big - 1), radius=round(big * 0.225), fill=255)
    out = master.resize((size, size), Image.LANCZOS).convert('RGBA')
    out.putalpha(mask.resize((size, size), Image.LANCZOS))
    return out


rounded(32).save(root / 'favicon-32.png')
rounded(96).save(root / 'favicon.png')
rounded(64).save(root / 'favicon.ico', sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])
master.resize((180, 180), Image.LANCZOS).save(root / 'apple-touch-icon.png')
for size in (64, 128, 256):
    rounded(size).save(root / f'assets/img/mark-{size}.png')
master.save(root / 'og-icon.png')
print('icons written')

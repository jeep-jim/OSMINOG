#!/usr/bin/env python3
"""Reproduce the TV banner from the owner's existing pixel geometry, not AI art."""
import json
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent
pixels = json.loads((ROOT.parent / 'mouse/mouse-head.json').read_text())['pixels']
image = Image.new('RGB', (320, 180), '#101116')
draw = ImageDraw.Draw(image)
for y, row in enumerate(pixels):
    for x, value in enumerate(row):
        if value == '1':
            draw.rectangle((28 + x * 4, 55 + y * 4, 31 + x * 4, 58 + y * 4), fill='#F6F3FF')
font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 29)
draw.text((126, 72), 'Mouse TV', font=font, fill='#F6F3FF')
destination = ROOT / 'app/src/main/res/drawable-nodpi/mouse_tv_banner.png'
destination.parent.mkdir(parents=True, exist_ok=True)
image.save(destination, optimize=True)

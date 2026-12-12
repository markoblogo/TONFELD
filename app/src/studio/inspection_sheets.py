"""Contact sheets only. Exact source PNGs are decoded by the qualified FFmpeg path."""
import json
import math
from pathlib import Path
import sys
from PIL import Image, ImageDraw, ImageFont, ImageOps

plan = Path(sys.argv[1])
data = json.loads(plan.read_text())
font_path = Path('/System/Library/Fonts/Supplemental/Arial.ttf')
font = ImageFont.truetype(str(font_path), 14) if font_path.exists() else ImageFont.load_default(size=14)
for page in range(math.ceil(len(data['requests']) / 16)):
    rows = data['requests'][page * 16:(page + 1) * 16]
    sheet = Image.new('RGB', (1344, math.ceil(len(rows) / 4) * 240), '#18201f')
    draw = ImageDraw.Draw(sheet)
    for cell, row in enumerate(rows):
        x, y = (cell % 4) * 336, (cell // 4) * 240
        with Image.open(plan.parent / row['file']) as image:
            thumb = ImageOps.contain(image.convert('RGB'), (320, 180))
            sheet.paste(thumb, (x + 8 + (320 - thumb.width) // 2, y + 8 + (180 - thumb.height) // 2))
        source = data['source']
        draw.text((x + 8, y + 192), source['name'][:29] + ' / ' + source['sha256'][:8], font=font, fill='white')
        label = f"{row['normalizedTimeSec']:.6f}s  frame {row['frameIndex']}  request {row['requestIndex']}"
        draw.text((x + 8, y + 214), label, font=font, fill='white')
    sheet.save(plan.parent / rows[0]['sheet'], format='PNG')

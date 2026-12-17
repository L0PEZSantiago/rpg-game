"""Réutilise les visages dessinés par make_heroes.py, sans arme, tenue ni contour."""
from pathlib import Path
import json

root = Path(__file__).resolve().parents[1]
src = root / 'docs/outils-dessin/make_heroes.py'
code = src.read_text(encoding="utf-8-sig").split("def main():")[0]
# Conserver le même repère que draw_front et écarter les autres calques.
before, front = code.split("def draw_front(", 1)
head = front.split("    # tête\n", 1)[1].split("    art.outline()", 1)[0]
front = front.split("    # dans le dos", 1)[0] + head + "    return art\n"
ctx = {'__file__': str(src)}
exec(compile(before + "def draw_front(" + front, str(src), 'exec'), ctx)
chars = ".abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"
def pack(image):
    colors = [0]
    rows = []
    for line in image.px[6:31]:
        row = ""
        for r, g, b, a in line[20:44]:
            color = (r << 16 | g << 8 | b) if a else 0
            if color not in colors:
                colors.append(color)
            row += chars[colors.index(color)]
        rows.append(row.rstrip('.'))
    return {'colors': colors, 'rows': rows}

lines = ['// Généré par scripts/gen-hero-heads.py à partir des portraits du jeu.', 'export const HEADS = {']
for name, hero in ctx['HEROES'].items():
    if name == 'warrior':
        continue
    side = ctx['Art']()
    ctx['head_side'](side, hero, 32, 23)
    data = {'side': pack(side), 'front': pack(ctx['draw_front'](hero))}
    for key in ['skin', 'cloth', 'cloth2', 'trim']:
        r, g, b, _ = hero[key]
        data[key] = r << 16 | g << 8 | b
    lines.append('  ' + name + ': ' + json.dumps(data) + ',')
lines.append('}')
(root / 'src/ui/heroes/heads.js').write_text('\n'.join(lines) + '\n', encoding='utf8')

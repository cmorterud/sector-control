# Writes the Bellum Magnum wordmark, stacked lockup and icon as outlined SVG paths
# (docs/brand/*.svg and public/favicon.svg), so they look the same everywhere
# without shipping a font. Needs fontTools and the Cinzel font by Natanael Gama (OFL):
#   pip install fonttools && (cd /tmp && npm pack @fontsource/cinzel && tar xzf fontsource-cinzel-*.tgz)
#   F=/tmp/package/files/cinzel-latin
#   python3 tools/brand-wordmark.py $F-700-normal.woff $F-400-normal.woff /tmp/brand
#   cp /tmp/brand/wordmark-*.svg /tmp/brand/lockup-square.svg docs/brand/ && cp /tmp/brand/favicon.svg public/
# Then `npm run brand` re-renders the PNG icons and link previews from favicon.svg.
import sys, os
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen
bold, regular, out = sys.argv[1], sys.argv[2], sys.argv[3]
MUD, BONE, FLARE, AMBER = '#2a221b', '#ece4d0', '#c8452f', '#d9a441'
def run(path, text, size, track, x0=0, y0=0):
    f = TTFont(path); gs = f.getGlyphSet(); cmap = f.getBestCmap(); s = size/f['head'].unitsPerEm
    cap = (f['OS/2'].sCapHeight or 700)*s; x = x0; d = []
    for ch in text:
        g = cmap[ord(ch)]; pen = SVGPathPen(gs)
        gs[g].draw(TransformPen(pen, (s,0,0,-s,x,y0+cap))); d.append(pen.getCommands())
        x += gs[g].width*s + track
    return ' '.join(d), x-track-x0, cap
os.makedirs(out, exist_ok=True)
def r(v): return f'{v:.1f}'
# Horizontal wordmark: name, flare rule, eyebrow line.
name, w, cap = run(bold, 'BELLUM MAGNUM', 120, 14, 40, 40)
eyeline_y = 40+cap+30
eye, ew, ecap = run(regular, 'FIRST WORLD WAR  ·  FREE IN YOUR BROWSER', 26, 5, 40, eyeline_y+22)
W = max(w, ew)+80; H = eyeline_y+22+ecap+40
for variant, ink, bg in (('light', BONE, None), ('dark', MUD, None), ('on-mud', BONE, MUD)):
    back = f'<rect width="{r(W)}" height="{r(H)}" rx="16" fill="{bg}"/>' if bg else ''
    open(f'{out}/wordmark-{variant}.svg','w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {r(W)} {r(H)}" role="img" aria-label="Bellum Magnum">{back}<path fill="{ink}" d="{name}"/><rect x="40" y="{r(eyeline_y)}" width="{r(w)}" height="6" fill="{FLARE}"/><path fill="{ink}" fill-opacity="0.8" d="{eye}"/></svg>\n')
# Stacked lockup for square thumbnails.
l1, w1, c1 = run(bold, 'BELLUM', 150, 10, 0, 60)
l2, w2, c2 = run(bold, 'MAGNUM', 150, 10, 0, 60+c1+40)
S = max(w1, w2)+120
def centred(text, y, size, track, path=bold):
    _, tw, _ = run(path, text, size, track)
    return run(path, text, size, track, (S-tw)/2, y)
a = centred('BELLUM', 60, 150, 10); b = centred('MAGNUM', 60+c1+56, 150, 10)
ruley = 60+c1+28
LH = 60+c1+56+c2+60
open(f'{out}/lockup-square.svg','w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {r(S)} {r(LH)}" role="img" aria-label="Bellum Magnum"><rect width="{r(S)}" height="{r(LH)}" rx="24" fill="{MUD}"/><path fill="{BONE}" d="{a[0]}"/><rect x="{r((S-a[1])/2)}" y="{r(ruley)}" width="{r(a[1])}" height="8" fill="{FLARE}"/><path fill="{BONE}" d="{b[0]}"/></svg>\n')
# Stacked, no panel: for the link preview's dark side.
open(f'{out}/wordmark-stacked-light.svg','w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {r(S)} {r(LH)}" role="img" aria-label="Bellum Magnum"><path fill="{BONE}" d="{a[0]}"/><rect x="{r((S-a[1])/2)}" y="{r(ruley)}" width="{r(a[1])}" height="8" fill="{FLARE}"/><path fill="{BONE}" d="{b[0]}"/></svg>\n')
# Icon: BM monogram over a flare-red dawn line, on mud.
f = TTFont(bold); gs = f.getGlyphSet(); cmap = f.getBestCmap()
mono, mw, mc = run(bold, 'BM', 46, 0.5)
size = 46*min(1, 46/mw)  # fit the monogram 9 units in from each side
mono, mw, mc = run(bold, 'BM', size, 0.5)
ox, oy = (64-mw)/2, (64-mc-10)/2
mono, mw, mc = run(bold, 'BM', size, 0.5, ox, oy)
open(f'{out}/favicon.svg','w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">\n  <!-- Bellum Magnum: memorial-capital BM over a flare-red line, on trench mud. docs/brand/README.md -->\n  <rect width="64" height="64" rx="14" fill="{MUD}"/>\n  <rect x="8" y="{r(oy+mc+6)}" width="48" height="4" rx="1" fill="{FLARE}"/>\n  <path fill="{BONE}" d="{mono}"/>\n</svg>\n')
print('wordmark', r(W), r(H), 'mono', r(mw), r(mc))

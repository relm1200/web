#!/usr/bin/env python3
"""Regenerate the Volcano theme's base rules from the Ember theme.

Volcano (midnight navy, gold, cream, lava orange) shares Ember's layout and
armor details, so its base rules are Ember's rules with a color map applied.
The generated rules sit between the GENERATED markers in styles.css; the
hand-written Volcano extras that follow the markers are kept as they are.

Run from the dashboard folder after changing Ember:  python3 tools/volcano-theme.py
"""
import re, sys, pathlib

CSS = pathlib.Path(__file__).resolve().parent.parent / 'styles.css'
START = '/* ==== Volcano theme: GENERATED from Ember by tools/volcano-theme.py. Do not edit by hand. ==== */'
END = '/* ==== end of generated Volcano rules ==== */'

HEX = {
    # charcoal plates -> midnight navy plates
    '#08090b': '#050b14', '#090a0c': '#060d17', '#0b0c0e': '#081220', '#0c0d10': '#0a1526',
    '#0d0e11': '#0b1628', '#0e0f12': '#0b1729', '#0f1013': '#0c182b', '#111215': '#0d1a2c',
    '#121317': '#0f1c30', '#141519': '#101e33', '#15161a': '#112036', '#16171b': '#122137',
    '#17181c': '#122238', '#18191d': '#13233a', '#1a1b20': '#15263e', '#1b1c21': '#162740',
    '#1c1d22': '#172942', '#222328': '#1c2f4a', '#22232a': '#1c2f4a', '#23242a': '#1d304b',
    '#24252b': '#1e314d', '#26272d': '#203450', '#383b44': '#2e4566', '#140c09': '#0a1220',
    # orange -> gold / lava
    '#f26a1f': '#f2b134', '#ff9a4d': '#ffcc66', '#ff8a33': '#f8bd45', '#c2410c': '#d98a14',
    '#d94812': '#e3961c', '#8a2e0a': '#8a560a', '#ff8f6b': '#ffb45a', '#ffc145': '#f39a1f',
    # peach -> cream
    '#ffb071': '#f4e2b5', '#ffd2b0': '#fff0cc', '#ffe1cc': '#fbebc6', '#ffe2c9': '#fdecc4',
    '#e9d7c9': '#efe2c2', '#ffc39e': '#f8d68c', '#ffb08a': '#f6d58e', '#ffd2b8': '#fbe7bf',
    '#ffe6d6': '#fdf0d6', '#ffc4a3': '#f8da95', '#ffc59a': '#fbe0a8', '#ffc08f': '#f4e2b5',
    '#ffdcc2': '#fff0cc', '#e9d5c0': '#e8dcc0',
    '#2a1408': '#2a1d06', '#2a1008': '#2a1d06', '#3a1a08': '#3a2a08',
    # steel greys -> slate blue greys, warm whites
    '#8e939c': '#8b9cb3', '#9aa1ab': '#5b7a9c', '#c9ccd2': '#c8d2e0', '#d5d8de': '#d3dbe6',
    '#dfe2e8': '#e7ecf3', '#e3e5ea': '#e5eaf1', '#eef0f3': '#f3efe4', '#f1f1f2': '#f6f1e4',
    '#e9e1da': '#ece4d2', '#b9bdc5': '#b5c0d0', '#e6e8ec': '#e8edf3', '#c9ccd3': '#c8d2e0',
}
RGB = {
    '242,106,31': '242, 177, 52', '242,96,20': '240, 160, 40', '255,154,77': '255, 204, 102',
    '255,138,51': '248, 189, 69', '16,17,20': '12, 24, 42', '255,210,170': '255, 236, 190',
    '90,30,5': '90, 55, 5', '35,38,45': '30, 46, 72', '255,90,42': '240, 160, 40',
    '9,10,12': '6, 13, 23', '11,12,14': '8, 18, 32', '70,22,4': '70, 42, 4', '60,20,0': '60, 38, 0',
    '223,226,232': '231, 236, 243', '255,176,113': '244, 226, 181', '255,210,176': '255, 240, 204',
}

def parse(css):
    """Leaf rules as (media preludes, selector, body); @keyframes/@font-face skipped."""
    out, n = [], len(css)
    def block(i, prefix):
        while i < n:
            while i < n and (css[i].isspace() or css.startswith('/*', i)):
                i = css.index('*/', i) + 2 if css.startswith('/*', i) else i + 1
            if i >= n: return i
            if css[i] == '}': return i + 1
            j = i
            while j < n and css[j] not in '{;':
                j = css.index('*/', j) + 2 if css.startswith('/*', j) else j + 1
            prelude = css[i:j].strip()
            if j < n and css[j] == ';': i = j + 1; continue
            if prelude.startswith(('@media', '@supports')):
                i = block(j + 1, prefix + [prelude]); continue
            if prelude.startswith('@'):
                d, k = 0, j
                while True:
                    d += css[k] == '{'; d -= css[k] == '}'
                    if d == 0: break
                    k += 1
                i = k + 1; continue
            k = css.index('}', j)
            out.append((prefix, prelude, css[j + 1:k]))
            i = k + 1
        return i
    block(0, [])
    return out

def recolor(body):
    body = re.sub(r'#[0-9a-fA-F]{6}\b', lambda m: HEX.get(m.group(0).lower(), m.group(0)), body)
    body = body.replace('url(#ig-ember)', 'url(#ig-volcano)')
    return re.sub(r'(rgba?\()\s*(\d+),\s*(\d+),\s*(\d+)',
                  lambda m: m.group(1) + RGB.get(f'{m.group(2)},{m.group(3)},{m.group(4)}', f'{m.group(2)}, {m.group(3)}, {m.group(4)}'), body)

def main():
    css = CSS.read_text()
    if START in css:
        a, b = css.index(START), css.index(END) + len(END)
        base, rest = css[:a], css[b:]
    else:
        base, rest = css.rstrip() + '\n\n', '\n'
    lines = [START]
    for prefix, sel, body in parse(base):
        if 'data-skin="ember"' not in sel: continue
        # keep only the Ember parts of a selector list, renamed
        parts = [p.strip() for p in sel.split(',') if 'data-skin="ember"' in p]
        sel2 = ',\n'.join(p.replace('data-skin="ember"', 'data-skin="volcano"') for p in parts)
        rule = f'{sel2} {{{recolor(body)}}}'
        for p in reversed(prefix): rule = f'{p} {{ {rule} }}'
        lines.append(rule)
    lines.append(END)
    CSS.write_text(base + '\n'.join(lines) + rest)
    print(f'{len(lines) - 2} Volcano rules written')

if __name__ == '__main__':
    sys.exit(main())

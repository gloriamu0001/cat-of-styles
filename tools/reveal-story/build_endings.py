"""Writes the storybook reveal (lines.py) into content/secret/endings.json's blocks.
Keeps each kept id's `needs` (fallback lines and the step strip rest on them); confession-only cues of the old
script that are not in lines.py (C7-C13 and their stage directions) go at the end of the last block."""
import json, runpy, sys
L = runpy.run_path('tools/reveal-story/lines.py')
path = 'content/secret/endings.json'
d = json.load(open(path))
old = [c for b in d['blocks'].values() for c in b]
needs = {c['id']: c['needs'] for c in old if c.get('id') and c.get('needs')}
new_ids = {c['id'] for _, _, cs in L['PARTS'] for c in cs}
# the confession tail: from end-C7 to end-C13 in the old order, minus lines.py's own
tail, on = [], False
for c in d['blocks']['reveal.partner'] + d['blocks']['reveal.letter']:
    if c.get('id') == 'end-C7': on = True
    if on and c.get('in') == ['confession'] and c.get('id') not in new_ids: tail.append(c)
    if c.get('id') == 'end-C12': on = False
tail += [c for c in d['blocks']['reveal.letter'] if c.get('id') == 'end-C13']
# a storybook page: S1 is the drawing-room picture with everyone on it (the film lays the people), the rest are secret media
page = lambda p: 'images/film/intro-drawing-room-dusk.png' if p == 'S1' else f'reveal/story-{p}.webp'
blocks = {}
for name, title, cs in L['PARTS']:
    out = []
    for c in cs:
        cue = {'kind': 'speech', 'id': c['id'], 'speaker': c['s'], 'text': c.get('text', ''), 'image': page(c['pic'])}
        if c.get('quote'): cue['quote'] = c['quote']
        base = c['id'][:-1] if c['id'].endswith('b') and c['id'][:-1] in needs else c['id']  # a twin rests on what its pair does
        if base in needs and c['s'] == 'poirot': cue['needs'] = needs[base]
        if c.get('if_'): cue['if'] = c['if_']
        if c.get('in_'): cue['in'] = c['in_']
        out.append(cue)
    blocks[name] = out
last = L['PARTS'][-1][0]
blocks[last] += [{**c, 'image': page('S1')} for c in tail]
d['blocks'] = blocks
d['titles'] = {name: title for name, title, _ in L['PARTS']}
json.dump(d, open(path, 'w'), ensure_ascii=False, indent=2)
open(path, 'a').write('\n')
print({k: len(v) for k, v in blocks.items()}, 'tail', [c.get('id') or c['kind'] for c in tail])

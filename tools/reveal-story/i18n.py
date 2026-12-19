"""content/secret/i18n/<lang>.json for the storybook reveal: English text -> translation. New and reworded lines come
from the native rewrites (reveal-lines-<lang>.json, by id), the part titles from their title-* keys; every other reveal
text keeps its translation."""
import json, sys
SB = '/mnt/project-files/reveal-html/storybook'
TITLES = {'reveal.love': 'title-love', 'reveal.money': 'title-money', 'reveal.plan': 'title-plan', 'reveal.innocents': 'title-innocents'}
e = json.load(open('content/secret/endings.json'))
cues = [c for b in e['blocks'].values() for c in b] + e['fallback'] + list(e.get('right', {}).values())
for lang in ['nl', 'zh']:
    old = json.load(open(f'content/secret/i18n/{lang}.json'))
    new_ = json.load(open(f'{SB}/reveal-lines-{lang}.json'))
    out, miss = {}, []
    # the Verdict rows are kept as they were
    for part in e['verdict'].values():
        for txt in part.values():
            if txt in old: out[txt] = old[txt]
    for c in cues:
        txt = c.get('text')
        if not txt: continue
        if c.get('id') in new_: out[txt] = new_[c['id']]
        elif txt in old: out[txt] = old[txt]
        else: miss.append(c.get('id'))
    for b, k in TITLES.items():
        out[e['titles'][b]] = new_[k]
    json.dump(dict(sorted(out.items())), open(f'content/secret/i18n/{lang}.json', 'w'), ensure_ascii=False, indent=2)
    open(f'content/secret/i18n/{lang}.json', 'a').write('\n')
    print(lang, len(old), '->', len(out), 'missing', miss, 'unused new', sorted(set(new_) - {c.get('id') for c in cues} - set(TITLES.values())))

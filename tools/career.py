"""Two helpers for build.py:
add_recent()  adds hand-entered scorecards (data/extra/*.json) until Cricsheet publishes the same match
totals()      full career totals: Wikipedia's official figure up to its date + our matches after that date
"""
import collections, datetime, json, pathlib, re, unicodedata

ROOT = pathlib.Path(__file__).resolve().parent.parent
REF = {'WTest': 'Test', 'Test': 'Test', 'WODI': 'ODI', 'ODI': 'ODI', 'WT20I': 'T20I', 'T20I': 'T20I',
       'WLA': 'LA', 'LA': 'LA', 'List A': 'LA', 'WT20': 'T20', 'T20': 'T20', 'Twenty20': 'T20'}


def key(s): return re.sub(r'[^a-z]', '', unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower())


def balls(o): a, _, b = o.partition('.'); return int(a) * 6 + int(b or 0)


def add_recent(rows, bios, full):
    have = {m['id'] for m, _, _ in rows}; who = {}; new = set(); added = 0
    for m, pl, _ in rows:
        if m['f'] not in ('ODI', 'T20I', 'Test'):   # domestic-only players can still make a debut
            for p, r in pl.items(): who.setdefault(('', key(r['n'])), (p, r['n'])); who.setdefault(('', key(bios.get(p, {}).get('w', ''))), (p, r['n']))
            continue
        for p, r in pl.items():
            for n in (r['n'], full.get(r['t'] + '|' + r['n'], ''), re.sub(r' \(.*\)$', '', bios.get(p, {}).get('w', ''))):
                if n: who[r['t'], key(n)] = (p, r['n'])
    for f in sorted((ROOT / 'data' / 'extra').glob('*.json')):
        for x in json.load(open(f, encoding='utf-8')):
            if x['id'] in have: continue
            pl = {}; added += 1
            def pid(n, t):
                p = who.get((t, key(n))) or who.get(('', key(n)))
                if not p: new.add(n + ' (' + t + ')'); p = who[t, key(n)] = ('new-' + key(n), n)
                pl.setdefault(p[0], {'t': t, 'bat': [], 'bowl': [], 'ct': 0, 'st': 0, 'n': p[1]}); return p[0]
            cards = []
            for c in x['inn']:
                bt = c['t']; ft = [t for t in x['teams'] if t != bt][0]; k = dict(c, b=balls(c['o']), dec=0, target=c.get('target')); k.pop('o')
                k['bowl'] = [[pid(n, ft), balls(o), md, r, w] for n, o, md, r, w in c['bowl']]
                for q in k['bowl']: pl[q[0]]['bowl'].append(q[1:])
                k['bat'] = [[pid(b[0], bt)] + b[1:] for b in c['bat']]
                for q in k['bat']: pl[q[0]]['bat'].append(q[2:] + [0 if q[1] == 'not out' else 1])
                k['dnb'] = [pid(n, bt) for n in c['dnb']]
                k['fow'] = [[s, pid(n, bt), o + ' ov'] for s, n, o in c['fow']]
                for b in c['bat']:
                    h = b[1]; g = re.match(r'(c|st) (?!&)(.+?) b ', h)
                    if g and '(sub)' not in h: pl[pid(g[2], ft)]['ct' if g[1] == 'c' else 'st'] += 1
                    if h.startswith('c & b '):
                        s = key(h[6:]); cand = [p for p in {q[0] for q in k['bowl']} if key(pl[p]['n']).endswith(s) or key(bios.get(p, {}).get('w', '')).endswith(s)]
                        assert len(cand) == 1, (h, cand); pl[cand[0]]['ct'] += 1
                cards.append(k)
            m = {a: x[a] for a in ('id', 'f', 'd', 'teams', 'ev', 'lb', 'v', 'c', 'res', 'win', 'toss')}
            m.update(d2=x['d'], pom=[pid(n, x['win']) for n in x['pom']], inn=cards)
            by = re.search(r'by (\d+) (run|wicket)', x['res'])
            rows.append((m, pl, {'by': {by[2] + 's': int(by[1])}, 'winner': x['win'], 'method': None}))
    rows.sort(key=lambda r: (r[0]['d'], r[0]['id']))
    print('recent scorecards added by hand:', added, '| players new to the data:', sorted(new))
    return rows


def ref_date(s):
    m = re.search(r'(\d{1,2})\s*([A-Za-z]{3})[a-z]*\s*(\d{4})', s or '')
    if not m: return None
    try: return datetime.datetime.strptime(' '.join(m.groups()), '%d %b %Y').strftime('%Y-%m-%d')
    except ValueError: return None


def figures(bio):
    num = lambda s: int(s) if s.isdigit() else 0
    return {REF[c]: ([num(x) for x in v], bio.get('asof', {}).get(c)) for c, v in bio.get('ref', {}).items() if c in REF and v[0].isdigit()}


def tally(games, fs, upto='9'):
    g = [x for x in games if x[0] in fs and x[1] <= upto]
    return [len(g), sum(x[2] for x in g), sum(x[3] for x in g)]


def complete(games, f, fig):
    """True when our own records reach exactly the published figure at some point: then nothing is missing"""
    return fig[0] == 0 or any(tally(games, [f], d) == fig for d in {x[1] for x in games if x[0] == f})


def unsure(games, bio):
    own = ref_date(bio.get('ref_date')) or '0'
    return any(f in ('ODI', 'T20I', 'Test') and not complete(games, f, fig) and any(x[0] == f and x[1] > own for x in games)
               for f, (fig, d) in figures(bio).items())


def totals(games, bio, official=None):
    """games: [format, date, runs, wickets]; returns {format: [matches, runs, wickets, 1 if a published figure was used]}
    gap = published figure - our matches up to the day it was entered. Career = our matches + gap.
    When that day is not known, all our matches are taken off, so nothing is ever counted twice."""
    ref = figures(bio); own = ref_date(bio.get('ref_date')); out, gap = {}, {}
    sub = lambda a, b: [x - y for x, y in zip(a, b)]; add = lambda a, b: [x + y for x, y in zip(a, b)]
    def day(fs, d): return d or (own if own and not any(x[0] in fs and x[1] > own for x in games) else '9')
    def put(f, g):
        o = (official or {}).get(f)
        if o:   # Cricinfo's figure plus our matches after the day it was read
            g = sub([o['m'], o['r'], o.get('w', 0)], tally(games, [f], official['d'])); gap[f] = [max(0, x) for x in g]
            out[f] = add(tally(games, [f]), g) + [1]; return
        gap[f] = g if g and min(g) >= 0 and any(g) else [0, 0, 0]
        r = add(tally(games, [f]), gap[f])
        if r[0]: out[f] = r + [1 if any(gap[f]) else 0]
    for f in ('ODI', 'T20I', 'Test'):
        put(f, sub(ref[f][0], tally(games, [f], day([f], ref[f][1]))) if f in ref and not complete(games, f, ref[f][0]) else None)
    for f in ('WPL', 'WBBL', 'Hundred', 'Leagues'): put(f, None)
    # published List A / T20 totals include internationals and leagues: what is left over is domestic cricket
    for f, k, inter, leagues in (('Dom50', 'LA', 'ODI', []), ('DomT20', 'T20', 'T20I', ['WPL', 'WBBL', 'Hundred', 'Leagues'])):
        fs = [inter, f] + leagues
        put(f, sub(sub(ref[k][0], tally(games, fs, day(fs, ref[k][1]))), [sum(v) for v in zip(*(gap[x] for x in [inter] + leagues))]) if k in ref else None)
    return out

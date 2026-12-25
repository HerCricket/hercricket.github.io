"""Top-ten records per competition, written to site/data/records.js. Reads the finished site data, so run it after build.py
(build.py calls it itself). Fastest hundreds are counted ball by ball from the match files."""
import collections, json, pathlib, os

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT, RAW = pathlib.Path(os.environ.get('STATS_OUT') or ROOT / 'site' / 'data'), ROOT / 'data' / 'raw'
FMT = ['ODI', 'T20I', 'Test', 'WPL', 'WBBL', 'Hundred']


def read(p):
    t = p.read_text(encoding='utf-8'); return json.loads(t[t.index(',') + 1:-2])


def hundred_balls(path, name):
    """balls each innings of this batter needed to reach 100"""
    found = []
    for inn in json.load(open(path, encoding='utf-8')).get('innings', []):
        if inn.get('super_over'): continue
        r = b = 0
        for x in (x for o in inn.get('overs', []) for x in o['deliveries'] if x['batter'] == name):
            r += x['runs']['batter']; b += 'wides' not in x.get('extras', {})
            if r >= 100: found.append(b); break
    return found


def run():
    where = {p.stem: p for p in RAW.glob('*_female_json/*.json')}
    R = {f: collections.defaultdict(list) for f in FMT}
    for file in (OUT / 'p').glob('*.js'):
        p = read(file); catches = collections.Counter(); six = collections.Counter(); last = {}
        for mid, d, f, team, opp, bat, bowl, ct, st, _ in p['x']:
            if f not in R: continue
            catches[f] += ct; last[f] = team; row = [p['id'], p['name'], team]; tail = ['v ' + opp + ', ' + d[:4], mid]
            for r, b, _, s, out in bat:
                six[f] += s
                R[f]['hs'].append((r + (0 if out else .5), row + [str(r) + ('' if out else '*')] + tail))
            for b, md, r, w in bowl: R[f]['bb'].append((w * 1000 - r, row + ['%d/%d' % (w, r)] + tail))
            if any(i[0] >= 100 for i in bat) and mid in where:
                for n in hundred_balls(where[mid], p['short']) or []: R[f]['fast'].append((-n, row + ['%d balls' % n] + tail))
        for f, c in p['car'].items():
            if f not in R: continue
            row = [p['id'], p['name'], p['nat'] if f in ('ODI', 'T20I', 'Test') else last.get(f, '')]; tail = ['%d matches' % c[0], '']
            R[f]['runs'].append((c[1], row + [c[1]] + tail)); R[f]['wk'].append((c[2], row + [c[2]] + tail))
            R[f]['ct'].append((catches[f], row + [catches[f]] + ['', ''])); R[f]['six'].append((six[f], row + [six[f]] + ['', '']))
    out = {f: {k: [r for _, r in sorted(v, key=lambda t: -t[0])[:10]] for k, v in d.items()} for f, d in R.items()}
    # published record lists (data/extra/official/records.json) go first: they include old matches without ball-by-ball files
    who = {(n, t): p for p, n, _, t, _ in reversed(read(OUT / 'index.js')['players'])}
    for f, d in json.load(open(ROOT / 'data' / 'extra' / 'official' / 'records.json', encoding='utf-8')).items():
        if f == 'ODI_average': out['ODI']['avg'] = d; continue
        for k, o in d.items():
            ours = {r[1]: r for r in out[f][k]}; rows = []
            for n, t, v, tail in o['rows']:
                m = ours.get(n)
                if k in ('runs', 'wk', 'six') and m: v = max(v, m[3])          # she has played since the list was made
                rows.append([who.get((n, t), ''), n, t, v, m[4] if m and m[3] == v and m[5] else tail, m[5] if m and m[3] == v else ''])
            if isinstance(rows[0][3], int): rows.sort(key=lambda r: -r[3])
            out[f][k] = rows; out[f][k + '_d'] = o['asof'] or ''
    (OUT / 'records.js').write_text('CD("records",' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ');', encoding='utf-8')
    return out


if __name__ == '__main__':
    for f, d in run().items():
        print(f, {k: [(r[1], r[3], r[4]) for r in v[:3]] for k, v in d.items() if isinstance(v, list)})

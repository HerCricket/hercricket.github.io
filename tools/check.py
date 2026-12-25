"""Checks the calculated scorecards against results recorded separately in the source files, and famous scorecards."""
import collections, sys
sys.path.insert(0, __file__.rsplit('\\', 1)[0].rsplit('/', 1)[0])
import build

if __name__ == '__main__':
    rows = build.load(); n = collections.Counter(); bad = []
    for m, pl, raw in rows:
        I = m['inn']
        for c in I:
            n['innings'] += 1
            br = sum(x[2] for x in c['bat']); e = sum(c['ex'].values())
            if br + e != c['r']: bad.append((m['id'], 'batting+extras != total', br, e, c['r']))
            bo = sum(x[3] for x in c['bowl']); be = c['ex'].get('byes', 0) + c['ex'].get('legbyes', 0) + c['ex'].get('penalty', 0)
            if bo + be != c['r']: bad.append((m['id'], 'bowling+byes != total', bo, be, c['r']))
        if raw['method'] or not raw['winner']: continue
        if m['f'] != 'Test' and len(I) == 2:
            if I[1]['target']:
                n['targets'] += 1
                if I[1]['target'] != I[0]['r'] + 1: bad.append((m['id'], m['d'], m['teams'], 'target', I[1]['target'], 'first innings', I[0]['r']))
            if 'runs' in raw['by']:
                n['run margins'] += 1
                if I[0]['r'] - I[1]['r'] != raw['by']['runs']: bad.append((m['id'], m['d'], m['teams'], 'margin', raw['by'], I[0]['r'], I[1]['r']))
            if 'wickets' in raw['by']:
                n['wicket margins'] += 1
                if 10 - I[1]['w'] != raw['by']['wickets']: bad.append((m['id'], m['d'], m['teams'], 'wkts', raw['by'], I[1]['w']))
        elif m['f'] == 'Test' and 'runs' in raw['by']:
            n['test margins'] += 1
            t = collections.Counter()
            for c in I: t[c['t']] += c['r']
            a = t[raw['winner']]; b = sum(t.values()) - a
            if a - b != raw['by']['runs']: bad.append((m['id'], 'test margin', a, b, raw['by']))
    print(dict(n)); print('mismatches', len(bad), dict(collections.Counter(next(x for x in b if isinstance(x, str) and x != b[0] and not x[:2] == '20') for b in bad)))
    for b in bad[:25]: print(' ', b)
    # Famous scorecards known independently of this data
    def show(d, t):
        for m, pl, _ in rows:
            if m['d'] == d and t in m['teams']:
                nm = {k: v['n'] for k, v in pl.items()}
                print(m['f'], m['d'], m['teams'], m['res'], m['ev'], m['lb'], m['id'])
                for c in m['inn']:
                    print('   ', c['t'], '%d/%d' % (c['r'], c['w']), '%d.%d' % divmod(c['b'], 6),
                          [(nm[x[0]], x[2], x[3]) for x in sorted(c['bat'], key=lambda x: -x[2])[:2]],
                          [(nm[x[0]], '%d/%d' % (x[4], x[3])) for x in sorted(c['bowl'], key=lambda x: (-x[4], x[3]))[:2]])
    show('2017-07-20', 'India')   # Harmanpreet 171* off 115
    show('2022-04-03', 'England') # Healy 170 off 138, AUS 356/5
    show('2025-11-02', 'India')   # IND 298/7, Shafali 87, Deepti 5/39, SA 246
    show('2017-07-23', 'India')   # ENG 228/7, IND 219, Shrubsole 6/46
    for m, _, _ in rows[-400:]:
        if 'India' in m['teams'] and m['d'] >= '2026-12-01': print(m['f'], m['d'], m['teams'], [(c['t'], c['r'], c['w']) for c in m['inn']], m['res'], m['id'])

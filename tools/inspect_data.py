"""Quick look at the raw data: what values occur, so the stats builder handles all of them."""
import json, collections, pathlib, sys
from concurrent.futures import ProcessPoolExecutor
RAW = pathlib.Path(__file__).resolve().parent.parent / 'data' / 'raw'

def one(p):
    m = json.load(open(p, encoding='utf-8'))
    i = m['info']; c = collections.Counter()
    c['folder/type ' + p.parent.name[:5] + ' ' + str(i.get('match_type')) + ' ' + str(i.get('team_type'))] += 1
    c['gender ' + i['gender']] += 1
    for k in i['outcome']: c['outcome ' + k] += 1
    if 'result' in i['outcome']: c['result ' + i['outcome']['result']] += 1
    if 'method' in i['outcome']: c['method ' + i['outcome']['method']] += 1
    c['bpo %s' % i.get('balls_per_over')] += 1
    for inn in m.get('innings', []):
        for k in inn: c['innkey ' + k] += 1
        for o in inn.get('overs', []):
            for d in o['deliveries']:
                for k in d: c['delkey ' + k] += 1
                for k in d.get('extras', {}): c['extra ' + k] += 1
                for w in d.get('wickets', []): c['wicket ' + w['kind']] += 1
    return c, i['dates'][0], p.stem, i['event']['name'] if 'event' in i else '-', i['teams']

if __name__ == '__main__':
    files = list(RAW.glob('*/*.json'))
    tot = collections.Counter(); dates = []; ids = collections.Counter(); teams = collections.Counter()
    with ProcessPoolExecutor() as ex:
        for c, d, s, e, t in ex.map(one, files, chunksize=60):
            tot += c; dates.append(d); ids[s] += 1
            for x in t: teams[x] += 1
    for k, v in sorted(tot.items()): print(k, v)
    print('dates', min(dates), max(dates), 'dup ids', sum(v > 1 for v in ids.values()))
    print(teams.most_common(30))

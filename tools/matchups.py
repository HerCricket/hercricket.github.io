"""Batter against bowler, counted ball by ball from the match files. Writes site/data/v/v_<batter>.js:
{bowler id: [[match id, balls, runs, dots, fours, sixes, out, powerplay balls, runs, middle balls, runs, death balls, runs], ...]}
Run after build.py (build.py calls it itself). Hand-entered scorecards have no ball-by-ball record, so they are not in here."""
import collections, json, pathlib, shutil, os
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor

ROOT = pathlib.Path(__file__).resolve().parent.parent
RAW, OUT = ROOT / 'data' / 'raw', pathlib.Path(os.environ.get('STATS_OUT') or ROOT / 'site' / 'data') / 'v'
KINDS = {'bowled', 'caught', 'caught and bowled', 'lbw', 'stumped', 'hit wicket'}


def one(path):
    d = json.load(open(path, encoding='utf-8')); i = d['info']; reg = i['registry']['people']; T = {}
    n = i.get('overs')                                             # none for Tests
    cut = (5, 15) if i.get('balls_per_over') == 5 else (6, 15) if n == 20 else (10, 40) if n == 50 else None
    for inn in d.get('innings', []):
        if inn.get('super_over'): continue
        for o in inn.get('overs', []):
            ph = None if not cut else 0 if o['over'] < cut[0] else 1 if o['over'] < cut[1] else 2
            for x in o['deliveries']:
                bat, bowl = reg.get(x['batter']), reg.get(x['bowler'])
                if not bat or not bowl: continue
                r = x['runs']['batter']; faced = 'wides' not in x.get('extras', {}); edge = not x['runs'].get('non_boundary')
                out = sum(k['player_out'] == x['batter'] and k['kind'] in KINDS for k in x.get('wickets', []))
                if not faced and not out: continue
                t = T.setdefault((bat, bowl), [0] * 12)
                t[0] += faced; t[1] += r; t[2] += faced and r == 0; t[3] += r == 4 and edge; t[4] += r == 6 and edge; t[5] += out
                if ph is not None and faced: t[6 + 2 * ph] += 1; t[7 + 2 * ph] += r
    return path.stem, i['dates'][0], [(a, b, [int(v) for v in t]) for (a, b), t in T.items()]


def run():
    import build                                                   # the folders the site uses
    files = [p for s in build.SETS for p in (RAW / s).glob('*.json')]
    with ProcessPoolExecutor() as ex: rows = sorted(ex.map(one, files, chunksize=40), key=lambda r: (r[1], r[0]), reverse=True)
    V = collections.defaultdict(lambda: collections.defaultdict(list))
    for mid, _, l in rows:
        for a, b, t in l: V[a][b].append([mid] + t)
    shutil.rmtree(OUT, ignore_errors=True); OUT.mkdir(parents=True)   # generated folder only
    def w(a): (OUT / ('v_%s.js' % a)).write_text('CD("v_%s",' % a + json.dumps(V[a], separators=(',', ':')) + ');', encoding='utf-8')
    with ThreadPoolExecutor(8) as ex: list(ex.map(w, V))
    return V


if __name__ == '__main__':
    V = run(); print(len(V), 'batters', sum(len(b) for b in V.values()), 'pairs', sum(f.stat().st_size for f in OUT.glob('*.js')) // 1000000, 'MB')

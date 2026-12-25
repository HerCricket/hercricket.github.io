"""Everything about two teams when they meet. Reads the finished match pages in site/data/m and writes site/data/h/h_<n>.js per team:
{other team: {format: {'y': {'year|tournament': {'bat': [runs, balls, outs, fours, sixes, hundreds, fifties, ducks],
                                    'bowl': [balls, runs, wickets, best wickets, best runs, five-wicket hauls, maidens],
                                    'field': [catches, stumpings, run outs],
                                    'p': {player: [runs, matches batted, wickets, matches bowled]}}},
                       'v': {match id: ground}}}}, always for the team in the file against the other one.
site/data/versus.js lists the team names, the place in the list is <n>. Run after build.py (build.py calls it itself)."""
import collections, json, pathlib, shutil, os
from concurrent.futures import ThreadPoolExecutor

ROOT = pathlib.Path(__file__).resolve().parent.parent
D = pathlib.Path(os.environ.get('STATS_OUT') or ROOT / 'site' / 'data'); OUT = D / 'h'
STAY = ('not out', 'retired hurt', 'retired not out', 'absent')


def read(p):
    t = p.read_text(encoding='utf-8'); return json.loads(t[t.index(',') + 1:t.rindex(')')])


def new(): return {'bat': [0] * 8, 'bowl': [0, 0, 0, -1, 0, 0, 0], 'field': [0] * 3, 'p': {}}


def run():
    with ThreadPoolExecutor(8) as ex: games = list(ex.map(read, sorted((D / 'm').glob('*.js'))))
    V = collections.defaultdict(lambda: collections.defaultdict(lambda: collections.defaultdict(lambda: {'y': {}, 'v': {}})))
    for m in games:
        if len(m['teams']) != 2: continue
        y = m['d'][:4] + '|' + (m.get('ev') or ''); seen = set(); where = m['v'] + (', ' + m['c'] if m.get('c') and m['c'] not in m['v'] else '')
        for t, o in (m['teams'], m['teams'][::-1]):
            V[t][o][m['f']]['v'][m['id']] = where; V[t][o][m['f']]['y'].setdefault(y, new())
        for inn in m['inn']:
            t = inn['t']; o = next(x for x in m['teams'] if x != t); A = V[t][o][m['f']]['y'][y]; Z = V[o][t][m['f']]['y'][y]
            def add(team, p, k, n):
                r = team['p'].setdefault(p, [0, 0, 0, 0]); r[k] += n
                if (p, k) not in seen: seen.add((p, k)); r[k + 1] += 1
            for p, how, r, b, f4, f6 in (x[:6] for x in inn['bat']):
                out = not how.startswith(STAY); q = A['bat']
                for i, n in enumerate((r, b or 0, out, f4 or 0, f6 or 0, r >= 100, 50 <= r < 100, out and r == 0)): q[i] += int(n)
                add(A, p, 0, r); k = 0 if how.startswith(('c ', 'c&b', 'c & b')) else 1 if how.startswith('st ') else 2 if how.startswith('run out') else None
                if k is not None: Z['field'][k] += 1
            for p, b, md, r, w in (x[:5] for x in inn['bowl']):
                q = Z['bowl']; q[0] += b; q[1] += r; q[2] += w; q[5] += w >= 5; q[6] += md or 0; add(Z, p, 2, w)
                if (w, -r) > (q[3], -q[4]): q[3], q[4] = w, r
    names = sorted(V); shutil.rmtree(OUT, ignore_errors=True); OUT.mkdir(parents=True)   # generated folder only
    js = lambda p, k, v: p.write_text('CD("%s",' % k + json.dumps(v, separators=(',', ':'), ensure_ascii=False) + ');', encoding='utf-8')
    js(D / 'versus.js', 'versus', names)
    for i, t in enumerate(names): js(OUT / ('h_%d.js' % i), 'h_%d' % i, V[t])
    return names, V


if __name__ == '__main__':
    n, V = run(); z = [f.stat().st_size // 1000 for f in OUT.glob('*.js')]; print(len(n), 'teams', sum(len(v) for v in V.values()) // 2, 'pairs', sum(z), 'KB, largest', max(z))

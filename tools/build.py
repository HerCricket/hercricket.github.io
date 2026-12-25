"""Turns the Cricsheet match files into the data the website reads.

  python tools/build.py            rebuild from the files already in data/raw
  python tools/build.py --update   download the newest files first, then rebuild
"""
import json, pathlib, re, shutil, sys, urllib.request, zipfile, collections, os
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
import email.utils, urllib.error
import bio, career, datetime, photos, records, grounds, matchups, official, versus

ROOT = pathlib.Path(__file__).resolve().parent.parent
RAW, OUT = ROOT / 'data' / 'raw', pathlib.Path(os.environ.get('STATS_OUT') or ROOT / 'site' / 'data')   # daily.py builds in a separate folder first
FILES = {'ODI': ['odis'], 'T20I': ['t20s'], 'Test': ['tests'], 'WPL': ['wpl'], 'WBBL': ['wbb'], 'Hundred': ['hnd'],
         'Leagues': ['wcl', 'wtc', 'frb'],                    # WCPL, Women's T20 Challenge, FairBreak
         'DomT20': ['wsl', 'cec', 'wtb', 'ssm'],              # England and New Zealand domestic T20
         'Dom50': ['rhf', 'wod', 'sft']}                      # England and West Indies domestic one-day
SETS = {s + '_female_json': f for f, l in FILES.items() for s in l}
RENAME = {'Royal Challengers Bangalore': 'Royal Challengers Bengaluru'}
BOWLER_WICKETS = {'bowled', 'caught', 'caught and bowled', 'lbw', 'stumped', 'hit wicket'}
NOT_OUT = {'retired hurt', 'retired not out'}


def team(t): return RENAME.get(t, t)


def how_out(w, bowler):
    k = w['kind']
    f = [x.get('name', 'sub') + (' (sub)' if x.get('substitute') else '') for x in w.get('fielders', [])]
    if k == 'bowled': return 'b ' + bowler
    if k == 'lbw': return 'lbw b ' + bowler
    if k == 'caught and bowled': return 'c & b ' + bowler
    if k == 'caught': return 'c %s b %s' % (f[0] if f else '?', bowler)
    if k == 'stumped': return 'st %s b %s' % (f[0] if f else '?', bowler)
    if k == 'hit wicket': return 'hit wicket b ' + bowler
    if k == 'run out': return 'run out' + (' (%s)' % '/'.join(f) if f else '')
    return k


def result_text(o):
    w = o.get('winner')
    if w:
        by = o.get('by', {})
        if 'innings' in by:
            s = '%s won by an innings and %d runs' % (team(w), by.get('runs', 0))
        elif 'runs' in by: s = '%s won by %d run%s' % (team(w), by['runs'], '' if by['runs'] == 1 else 's')
        elif 'wickets' in by: s = '%s won by %d wicket%s' % (team(w), by['wickets'], '' if by['wickets'] == 1 else 's')
        else: s = team(w) + ' won'
    elif o.get('eliminator'): s = 'Tied, %s won the super over' % team(o['eliminator'])
    elif o.get('bowl_out'): s = 'Tied, %s won the bowl-out' % team(o['bowl_out'])
    else: s = {'tie': 'Match tied', 'draw': 'Match drawn', 'no result': 'No result'}.get(o.get('result'), 'No result')
    if o.get('method'): s += ' (%s)' % {'D/L': 'DLS'}.get(o['method'], o['method'].lower())
    return s


def parse(path):
    fmt = SETS[path.parent.name]
    d = json.load(open(path, encoding='utf-8'))
    i = d['info']; bpo = i.get('balls_per_over', 6); reg = i['registry']['people']; teams = [team(t) for t in i['teams']]
    ev = i.get('event', {})
    label = ', '.join(str(x) for x in (ev.get('stage'), 'Match %s' % ev['match_number'] if 'match_number' in ev else None) if x)
    pl = {}   # player name -> this match's record
    for t, names in i.get('players', {}).items():
        for n in names: pl[n] = {'t': team(t), 'bat': [], 'bowl': [], 'ct': 0, 'st': 0}
    def rec(n, t):
        return pl.setdefault(n, {'t': t, 'bat': [], 'bowl': [], 'ct': 0, 'st': 0})
    cards = []
    for inn in d.get('innings', []):
        if inn.get('super_over'): continue
        bt = team(inn['team']); ft = teams[1] if bt == teams[0] else teams[0]
        bat, bowl = {}, {}
        tot = wk = legal = 0; ex = collections.Counter(); fow = []
        def b(n): return bat.setdefault(n, {'r': 0, 'b': 0, 'f': 0, 's': 0, 'h': ''})
        for o in inn.get('overs', []):
            ov_runs = 0; ov_legal = 0; ov_b = set()
            for x in o['deliveries']:
                e = x.get('extras', {}); r = x['runs']; bw = x['bowler']
                s = b(x['batter']); b(x['non_striker'])
                w = bowl.setdefault(bw, {'b': 0, 'm': 0, 'r': 0, 'w': 0}); ov_b.add(bw)
                tot += r['total']; ex.update(e)
                s['r'] += r['batter']
                if 'wides' not in e: s['b'] += 1
                if not r.get('non_boundary'):
                    s['f'] += r['batter'] == 4; s['s'] += r['batter'] == 6
                conceded = r['batter'] + e.get('wides', 0) + e.get('noballs', 0)
                w['r'] += conceded; ov_runs += conceded
                if 'wides' not in e and 'noballs' not in e: w['b'] += 1; legal += 1; ov_legal += 1
                for k in x.get('wickets', []):
                    b(k['player_out'])['h'] = how_out(k, bw) if k['kind'] not in NOT_OUT else k['kind']
                    if k['kind'] in NOT_OUT: continue
                    wk += 1; fow.append([tot, k['player_out'], '%d.%d ov' % (o['over'], ov_legal) if bpo == 6 else 'ball %d' % legal])
                    if k['kind'] in BOWLER_WICKETS: w['w'] += 1
                    if k['kind'] == 'caught and bowled': rec(bw, ft)['ct'] += 1
                    elif k['kind'] in ('caught', 'stumped'):
                        for q in k.get('fielders', [])[:1]:
                            if 'name' in q and not q.get('substitute'):
                                rec(q['name'], ft)['ct' if k['kind'] == 'caught' else 'st'] += 1
            if ov_runs == 0 and ov_legal >= 6 and len(ov_b) == 1: bowl[ov_b.pop()]['m'] += 1
        pen = inn.get('penalty_runs', {}); extra_pen = pen.get('pre', 0) + pen.get('post', 0)
        tot += extra_pen; ex['penalty'] += extra_pen
        for n, s in bat.items():
            # a batter who retired hurt and came back keeps only the later result
            out = 1 if s['h'] and s['h'] not in NOT_OUT else 0
            rec(n, bt)['bat'].append([s['r'], s['b'], s['f'], s['s'], out])
        for n, w in bowl.items(): rec(n, ft)['bowl'].append([w['b'], w['m'], w['r'], w['w']])
        cards.append({'t': bt, 'r': tot, 'w': wk, 'b': legal, 'dec': 1 if inn.get('declared') else 0,
                      'ex': {k: v for k, v in ex.items() if v},
                      'bat': [[reg[n], s['h'] or 'not out', s['r'], s['b'], s['f'], s['s']] for n, s in bat.items()],
                      'bowl': [[reg[n], w['b'], w['m'], w['r'], w['w']] for n, w in bowl.items()],
                      'dnb': [reg[n] for n, p in pl.items() if p['t'] == bt and n not in bat],
                      'fow': [[a, reg[n], c] for a, n, c in fow],
                      'target': inn.get('target', {}).get('runs')})
    o = i['outcome']
    m = {'id': path.stem, 'f': fmt, 'd': i['dates'][0], 'd2': i['dates'][-1], 'teams': teams,
         'ev': ev.get('name', ''), 'lb': label, 'v': i.get('venue', ''), 'c': i.get('city', ''),
         'res': result_text(o), 'win': team(o.get('winner') or o.get('eliminator') or '') or None,
         'pom': [reg[n] for n in i.get('player_of_match', []) if n in reg],
         'toss': '%s won the toss and chose to %s' % (team(i['toss']['winner']), i['toss']['decision'])
                 if 'winner' in i.get('toss', {}) else '', 'inn': cards}
    raw = {'by': o.get('by', {}), 'winner': team(o['winner']) if 'winner' in o else None, 'method': o.get('method')}
    return m, {reg[n]: dict(p, n=n) for n, p in pl.items() if n in reg}, raw


def js(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text('CD(' + json.dumps(path.stem) + ',' + json.dumps(obj, ensure_ascii=False, separators=(',', ':')) + ');', encoding='utf-8')


def update():
    def get(s):
        z = RAW / (s + '.zip'); tmp = RAW / (s + '.part')
        req = urllib.request.Request('https://cricsheet.org/downloads/%s.zip' % s, headers={'User-Agent': 'cricket-stats-site/1.0'})
        if z.exists(): req.add_header('If-Modified-Since', email.utils.formatdate(z.stat().st_mtime, usegmt=True))   # only when there is something new
        try:
            with urllib.request.urlopen(req, timeout=120) as r, open(tmp, 'wb') as f: shutil.copyfileobj(r, f); when = email.utils.parsedate_to_datetime(r.headers['Last-Modified']).timestamp() if r.headers.get('Last-Modified') else None
        except urllib.error.HTTPError as e:
            if e.code == 304: return s + ' (nothing new)'
            raise
        if not zipfile.is_zipfile(tmp): raise RuntimeError('Cricsheet sent this instead of %s: %s' % (s, ' '.join(re.sub('<[^>]*>', ' ', tmp.read_bytes()[:3000].decode('utf-8', 'replace')).split())[:300]))
        with zipfile.ZipFile(tmp) as q: q.extractall(RAW / s)   # a half download fails here and is fetched again next time
        if when: os.utime(tmp, (when, when))
        tmp.replace(z)
        return s
    RAW.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request('https://cricsheet.org/register/people.csv', headers={'User-Agent': 'cricket-stats-site/1.0'})
    with urllib.request.urlopen(req, timeout=120) as r: (RAW / 'people.csv').write_bytes(r.read())
    with ThreadPoolExecutor(6) as ex:
        for s in ex.map(get, SETS): print('downloaded', s)


def load():
    files = [p for s in SETS for p in (RAW / s).glob('*.json')]
    with ProcessPoolExecutor() as ex: rows = list(ex.map(parse, files, chunksize=40))
    rows.sort(key=lambda r: (r[0]['d'], r[0]['id']))
    B = json.load(open(bio.FILE, encoding='utf-8')) if bio.FILE.exists() else {}
    return career.add_recent(rows, B, json.load(open(ROOT / 'tools' / 'full_names.json', encoding='utf-8')))


def main():
    if '--update' in sys.argv: update()
    rows = load()
    full = json.load(open(ROOT / 'tools' / 'full_names.json', encoding='utf-8')) if (ROOT / 'tools' / 'full_names.json').exists() else {}
    P = {}; lead = {f: {} for f in FILES}; mlist = []
    for m, pl, _ in rows:
        mlist.append([m['id'], m['f'], m['d'], m['teams'], [[c['t'], c['r'], c['w'], c['b'], c['dec']] for c in m['inn']], m['res'], m['ev'], m['lb'], m['win']])
        y = int(m['d'][:4])
        for pid, p in pl.items():
            q = P.setdefault(pid, {'n': p['n'], 'nat': '', 'clubs': [], 'x': []})
            q['n'] = p['n']
            if m['f'] not in ('ODI', 'T20I', 'Test'):
                if p['t'] in q['clubs']: q['clubs'].remove(p['t'])
                q['clubs'].append(p['t'])   # latest club last
            else: q['nat'] = p['t']
            opp = [t for t in m['teams'] if t != p['t']][0]
            q['x'].append([m['id'], m['d'], m['f'], p['t'], opp, p['bat'], p['bowl'], p['ct'], p['st'], (1 if m['win'] == p['t'] else 0) if m['win'] else None])
            a = lead[m['f']].setdefault((pid, p['t'], y), [0] * 20)
            # M, inns, notouts, runs, balls, hs, hs_no, 4s, 6s, 50s, 100s, bowl inns, balls, maidens, runs, wkts, bestW, bestR, 5w, catches+stumpings
            a[0] += 1; a[19] += p['ct'] + p['st']
            for r, b, f4, s6, out in p['bat']:
                a[1] += 1; a[2] += 1 - out; a[3] += r; a[4] += b; a[7] += f4; a[8] += s6
                if r >= 100: a[10] += 1
                elif r >= 50: a[9] += 1
                if (r, 1 - out) > (a[5], a[6]): a[5], a[6] = r, 1 - out
            for b, md, r, w in p['bowl']:
                first = a[11] == 0
                a[11] += 1; a[12] += b; a[13] += md; a[14] += r; a[15] += w
                if first or (w, -r) > (a[16], -a[17]): a[16], a[17] = w, r
                a[18] += w >= 5
    order = sorted(P, key=lambda k: -len(P[k]['x'])); idx = {p: i for i, p in enumerate(order)}
    games = {p: [[g[2], g[1], sum(b[0] for b in g[5]), sum(b[3] for b in g[6])] for g in P[p]['x']] for p in order}
    try:
        B = photos.run(bio.fetch(order), order, '--quick' not in sys.argv)
        if '--quick' not in sys.argv: B = bio.date_figures(B, games)
    except Exception as e:   # no internet or a source is down: keep the biographies we already have
        print('biographies not refreshed:', e); B = json.load(open(bio.FILE, encoding='utf-8')) if bio.FILE.exists() else {}
    def name(p):   # Wikipedia article name, then our own list, then the scorecard name
        w = re.sub(r' \(.*\)$', '', B.get(p, {}).get('w', ''))
        return w or full.get((P[p]['nat'] or 'WPL') + '|' + P[p]['n'], P[p]['n'])
    names = {p: name(p) for p in order}
    def tidy(p):
        b = {k: v for k, v in B.get(p, {}).items() if not k.startswith('ref') and k != 'asof'}
        if b.get('dob') and int(P[p]['x'][0][1][:4]) - int(b['dob'][:4]) < 9: del b['dob']   # impossible age: wrong at the source
        if 'role' in b: b['role'] = re.sub('Batsman|Batswoman', 'Batter', re.sub('(?i)all-? ?rounder', 'all-rounder', b['role'])); b['role'] = b['role'][0].upper() + b['role'][1:]
        for k in ('bat', 'bowl'):
            if k in b: b[k] = re.sub('(Right|Left) (hand|arm)', r'\1-\2', b[k].replace('offbreak', 'off break').replace('off-break', 'off break').replace('legbreak', 'leg break').replace('Legbreak', 'Leg break'))
        return b
    for sub in ('p', 'm'):   # generated folders only
        shutil.rmtree(OUT / sub, ignore_errors=True)
    jobs = []; OFF = official.load()
    for p in order:
        q = P[p]
        jobs.append((OUT / 'p' / (p + '.js'), {'id': p, 'name': names[p], 'short': q['n'], 'nat': q['nat'], 'clubs': q['clubs'][::-1], 'bio': tidy(p), 'car': career.totals(games[p], B.get(p, {}), OFF.get(p)), 'off': OFF.get(p), 'x': q['x']}))
    for m, pl, _ in rows:
        used = {r[0] for c in m['inn'] for r in c['bat'] + c['bowl']} | {x for c in m['inn'] for x in c['dnb']} | set(m['pom'])
        jobs.append((OUT / 'm' / (m['id'] + '.js'), dict(m, names={u: names[u] for u in used if u in names})))
    teams = sorted({k[1] for f in lead.values() for k in f}); ti = {t: i for i, t in enumerate(teams)}
    for f, d in lead.items():
        jobs.append((OUT / ('lead_%s.js' % f), [[idx[p], ti[t], y] + a for (p, t, y), a in d.items()]))
    cnt = collections.Counter(m['f'] for m, _, _ in rows); first = {}
    for m, _, _ in rows: first.setdefault(m['f'], m['d'])
    jobs.append((OUT / 'matches.js', mlist[::-1]))
    jobs.append((OUT / 'index.js', {'players': [[p, names[p], ' '.join(x for x in (P[p]['n'], B.get(p, {}).get('full', '')) if x and x != names[p]), P[p]['nat'] or (P[p]['clubs'] or [''])[-1], len(P[p]['x'])] for p in order],
                 'teams': teams, 'count': cnt, 'first': first, 'last': rows[-1][0]['d'], 'asof': datetime.date.today().isoformat()}))
    with ThreadPoolExecutor(8) as ex: list(ex.map(lambda j: js(*j), jobs))
    records.run(); grounds.run(); matchups.run(); versus.run()
    keys = {(P[p]['nat'] or 'WPL') + '|' + P[p]['n'] for p in order}
    print(len(rows), 'matches', len(P), 'players; full names used', sum(k in full for k in keys), 'unmatched:', [k for k in full if k not in keys])
    if '--names' in sys.argv:
        for t in ['India', 'Australia', 'England', 'South Africa', 'New Zealand', 'West Indies', 'Sri Lanka', 'Pakistan', 'Bangladesh', '']:
            print(t or 'WPL only', [P[p]['n'] for p in order if P[p]['nat'] == t][:60 if t == 'India' else 24])


if __name__ == '__main__': main()

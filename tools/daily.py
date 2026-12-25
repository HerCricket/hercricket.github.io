"""The daily update. Windows runs this by itself every day (task "HerCricket daily update"); "Update stats.bat" runs it by hand.

1. downloads the match files that changed at Cricsheet
2. builds the numbers in data/new_site_data, so the website keeps working meanwhile
3. checks the new numbers, and only then puts them in site/data
If anything goes wrong the website keeps the numbers it had. What happened is written in data/update_log.txt.

data/baseline.json remembers the size of the last good update; new numbers are compared with it.
GitHub runs the same file every day for the website online (.github/workflows/daily.yml).

  python tools/daily.py           up to 3 tries, 15 minutes apart
  python tools/daily.py --once    one try
"""
import datetime, json, os, pathlib, shutil, subprocess, sys, time

ROOT = pathlib.Path(__file__).resolve().parent.parent
LIVE, NEW, OLD = ROOT / 'site' / 'data', ROOT / 'data' / 'new_site_data', ROOT / 'data' / 'previous_site_data'
BASE = ROOT / 'data' / 'baseline.json'
LOG, LOCK = ROOT / 'data' / 'update_log.txt', ROOT / 'data' / 'update.lock'


def log(*a):
    line = datetime.datetime.now().strftime('%d %b %Y %H:%M:%S  ') + ' '.join(str(x) for x in a)
    old = LOG.read_text(encoding='utf-8').splitlines()[-1500:] if LOG.exists() else []
    LOG.write_text('\n'.join(old + [line]) + '\n', encoding='utf-8')
    if sys.stdout: print(line, flush=True)


def read(p):
    t = p.read_text(encoding='utf-8'); return json.loads(t[t.index(',') + 1:-2])


def run(*args):
    r = subprocess.run([sys.executable.replace('pythonw', 'python'), *map(str, args)], cwd=ROOT, env=dict(os.environ, STATS_OUT=str(NEW), PYTHONIOENCODING='utf-8'),
                       stdin=subprocess.DEVNULL, capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=3600, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    for l in (r.stdout + r.stderr).splitlines()[-25:]: log('   ', l[:400])
    if r.returncode: raise RuntimeError('%s stopped with an error' % args[0])


def size(d):
    i = read(d / 'index.js')
    return {'matches': sum(i['count'].values()), 'players': len(i['players']), 'last': i['last'], 'day': i['asof'], 'count': i['count'],
            'files': {p.name: sum(1 for _ in p.iterdir()) if p.is_dir() else 1 for p in sorted(d.iterdir())}}


def check():
    """Raises when the new numbers look damaged"""
    a = json.loads(BASE.read_text(encoding='utf-8')) if BASE.exists() else size(LIVE); b = size(NEW); mb = read(NEW / 'matches.js')
    # a few matches or players may be merged at the source, a real drop means a broken download
    for k in ('matches', 'players'): assert b[k] >= a[k] - 5, '%s fell from %d to %d' % (k, a[k], b[k])
    assert b['last'] >= a['last'], 'newest match is older than before'
    for f, n in a['count'].items(): assert b['count'].get(f, 0) >= n - 5, '%s fell from %d to %d' % (f, n, b['count'].get(f, 0))
    for n, k in a['files'].items(): assert b['files'].get(n, 0) >= k * .98, '%s: %d files, there were %d' % (n, b['files'].get(n, 0), k)
    for d, ids in (('m', [m[0] for m in mb]), ('p', [p[0] for p in read(NEW / 'index.js')['players']])):
        have = {p.stem for p in (NEW / d).glob('*.js')}; assert set(ids) <= have, 'pages are missing in ' + d
    for p in NEW.glob('*.js'): read(p)
    seen = {m[0] for m in read(LIVE / 'matches.js')} if LIVE.exists() else {m[0] for m in mb}
    return [m for m in mb if m[0] not in seen], b


def move(a, b):
    for n in range(40):   # a file that is being read at this moment blocks the move for an instant
        try: a.rename(b); return
        except PermissionError:
            if n == 39: raise
            time.sleep(.5)


def swap():
    shutil.rmtree(OLD, ignore_errors=True)   # yesterday's copy, made by this script
    had = LIVE.exists()
    if had: move(LIVE, OLD)
    try: move(NEW, LIVE)
    except Exception:
        if had: move(OLD, LIVE)
        raise


def once():
    shutil.rmtree(NEW, ignore_errors=True); NEW.mkdir(parents=True)
    log('Update started'); run('tools/build.py', '--update')
    new, b = check(); swap(); BASE.write_text(json.dumps(b, indent=1), encoding='utf-8')
    log('Update finished: %d matches, %d players, %d new' % (b['matches'], b['players'], len(new)))
    for m in new[:30]: log('    new:', m[2], m[1], ' v '.join(m[3]) + ',', m[5])


def main():
    if not LIVE.exists() and OLD.exists(): move(OLD, LIVE)   # the computer went off in the middle of a swap
    if LOCK.exists() and time.time() - LOCK.stat().st_mtime < 3 * 3600: log('Another update is already running'); return 0
    LOCK.write_text(str(os.getpid())); tries = 1 if '--once' in sys.argv else 3
    try:
        for n in range(1, tries + 1):
            try: once(); return 0
            except Exception as e: log('Not updated, the website keeps its earlier numbers:', e)
            if n < tries: time.sleep(900)
        return 1
    finally:
        LOCK.unlink(missing_ok=True); shutil.rmtree(NEW, ignore_errors=True)


if __name__ == '__main__': sys.exit(main())

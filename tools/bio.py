"""Collects basic biographies (facts only) from Wikidata and Wikipedia into data/bio.json.
Players are matched by their ESPNcricinfo number from Cricsheet's register, never by name alone.

Run through tools/build.py.
"""
import csv, json, pathlib, re, threading, time, urllib.error, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

DATA = pathlib.Path(__file__).resolve().parent.parent / 'data'
FILE = DATA / 'bio.json'
UA = {'User-Agent': 'cricket-stats-site/1.0'}
MONTHS = 'January February March April May June July August September October November December'.split()


LOCK, NEXT = threading.Lock(), [0.0]


def post(url, **data):
    body = urllib.parse.urlencode(data).encode()
    for n in range(8):
        with LOCK:   # one polite request at a time
            time.sleep(max(0, NEXT[0] - time.time())); NEXT[0] = time.time() + 1
        try:
            with urllib.request.urlopen(urllib.request.Request(url, body, UA), timeout=60) as r: return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503, 504) or n == 7: raise
            NEXT[0] = time.time() + (int(e.headers.get('Retry-After') or 0) or 2 ** n) + 1


def wikidata(ids):
    q = '''SELECT ?id ?dob ?prec ?placeLabel ?article WHERE { VALUES ?id { %s } ?p wdt:P2697 ?id.
      OPTIONAL { ?p p:P569/psv:P569 ?t. ?t wikibase:timeValue ?dob; wikibase:timePrecision ?prec }
      OPTIONAL { ?p wdt:P19 ?place } OPTIONAL { ?article schema:about ?p; schema:isPartOf <https://en.wikipedia.org/> }
      SERVICE wikibase:label { bd:serviceParam wikibase:language "en" } }''' % ' '.join('"%s"' % i for i in ids)
    out = {}
    for b in post('https://query.wikidata.org/sparql', query=q, format='json')['results']['bindings']:
        r = out.setdefault(b['id']['value'], {})
        if 'dob' in b:
            p = int(b['prec']['value']); d = b['dob']['value'][:10]
            if p >= 11: r['dob'] = d
            elif p == 9: r.setdefault('year', d[:4])
        pl = b.get('placeLabel', {}).get('value', '')
        if pl and not re.fullmatch(r'Q\d+', pl) and 'http' not in pl: r.setdefault('place', pl)
        if 'article' in b: r['w'] = urllib.parse.unquote(b['article']['value'].rsplit('/wiki/', 1)[1]).replace('_', ' ')
    return out


def wikipedia(titles):
    d = post('https://en.wikipedia.org/w/api.php', action='query', prop='revisions', rvprop='content', rvslots='main', rvsection='0',
             redirects='1', format='json', formatversion='2', titles='|'.join(titles))['query']
    fwd = {r['from']: r['to'] for k in ('normalized', 'redirects') for r in d.get(k, [])}
    pages = {p['title']: p['revisions'][0]['slots']['main']['content'] for p in d['pages'] if 'revisions' in p}
    out = {}
    for t in titles:
        u = t
        for _ in range(3): u = fwd.get(u, u)
        if u in pages: out[t] = pages[u]
    return out


def infobox(text):
    text = re.sub(r'<!--.*?-->', '', text, flags=re.S)
    text = re.sub(r'<ref[^>]*/>|<ref.*?</ref>', '', text, flags=re.S)
    m = re.search(r'\{\{\s*Infobox cricketer', text, re.I)
    if not m: return {}
    parts, depth, cur, i = [], 0, '', m.end()
    while i < len(text):
        two = text[i:i + 2]
        if two in ('{{', '[['): depth += 1; cur += two; i += 2; continue
        if two in ('}}', ']]'):
            if depth == 0: break
            depth -= 1; cur += two; i += 2; continue
        if text[i] == '|' and depth == 0: parts.append(cur); cur = ''
        else: cur += text[i]
        i += 1
    parts.append(cur)
    return {k.strip().lower().replace(' ', '_'): v.strip() for k, v in (p.split('=', 1) for p in parts if '=' in p) if v.strip()}


def clean(s):
    s = re.sub(r'<br\s*/?>', ', ', s or ''); s = re.sub(r'<[^>]+>', '', s)
    s = re.sub(r'\[\[(?:File|Image):[^\]]*\]\]', '', s)
    s = re.sub(r'\[\[(?:[^\]|]*\|)?([^\]]*)\]\]', r'\1', s)
    for _ in range(3):
        s = re.sub(r'\{\{\s*(?:nowrap|small|nobr|lang\|\w+)\s*\|([^{}]*)\}\}', r'\1', s, flags=re.I)
    s = re.sub(r'\{\{[^{}]*\}\}', '', s).replace("'''", '').replace("''", '').replace('&nbsp;', ' ')
    s = re.sub(r'\s+', ' ', s).strip(' ,;')
    return '' if re.search(r'[{}\[\]|]', s) else s


def date(s):
    m = re.search(r'\{\{([^{}]*(?:birth|death|dob|bda)[^{}]*)\}\}', s or '', re.I)
    if m:
        n = [int(x) for x in m[1].split('|')[1:] if x.strip().isdigit()]
        if len(n) >= 3 and 1900 < n[0] < 2020 + 10 and 1 <= n[1] <= 12 and 1 <= n[2] <= 31: return '%d-%02d-%02d' % tuple(n[:3])
    m = re.search(r'(\d{1,2}) (%s) (\d{4})' % '|'.join(MONTHS), s or '')
    return '%s-%02d-%02d' % (m[3], MONTHS.index(m[2]) + 1, int(m[1])) if m else ''


def facts(text):
    b = infobox(text)
    if not b: return {}
    role = clean(b.get('role'))
    f = {'full': clean(b.get('full_name') or b.get('fullname')), 'nick': clean(b.get('nickname')), 'dob': date(b.get('birth_date')),
         'dod': date(b.get('death_date')), 'place': clean(b.get('birth_place')), 'bat': clean(b.get('batting')), 'bowl': clean(b.get('bowling')),
         'role': role[:1].upper() + role[1:], 'span': clean(b.get('international_span') or b.get('internationalspan')),
         'shirt': clean(b.get('odi_shirt_number') or b.get('odishirt') or b.get('t20i_shirt_number') or b.get('t20ishirt'))}
    deb = {}
    for k, l in (('test', 'Test'), ('odi', 'ODI'), ('t20i', 'T20I')):
        d = clean(b.get(k + '_debut_date') or b.get(k + 'debutdate')); y = clean(b.get(k + '_debut_year') or b.get(k + 'debutyear'))
        a = clean(b.get(k + '_debut_against') or b.get(k + 'debutagainst'))
        if y and re.fullmatch(r'\d{4}', y): deb[l] = [(d + ' ' + y).strip(), a]
    if deb: f['debut'] = deb
    # career columns, used only by check.py to compare with our own totals
    ref = {}
    for n in range(1, 6):
        c = clean(b.get('column%d' % n))
        if c: ref[c] = [clean(b.get(k + str(n))).replace(',', '') for k in ('matches', 'runs', 'wickets')]
    if ref: f['ref'] = ref; f['ref_date'] = clean(b.get('date', '')) + ' ' + clean(b.get('year', ''))
    return {k: v for k, v in f.items() if v}


def fetch(players, everyone=False):
    """players: iterable of Cricsheet ids"""
    old = {} if everyone or not FILE.exists() else json.load(open(FILE, encoding='utf-8'))
    want = [p for p in players if p not in old]
    if not want: return old
    reg = {r['identifier']: r for r in csv.DictReader(open(DATA / 'raw' / 'people.csv', encoding='utf-8'))}
    ci = {}
    for p in want:
        for k in ('key_cricinfo', 'key_cricinfo_2', 'key_cricinfo_3'):
            if reg.get(p, {}).get(k): ci[reg[p][k]] = p
    ids = list(ci); got = {p: {} for p in want}
    with ThreadPoolExecutor(3) as ex:
        for r in ex.map(wikidata, [ids[i:i + 300] for i in range(0, len(ids), 300)]):
            for i, v in r.items(): got[ci[i]].update(v)
        titles = sorted({v['w'] for v in got.values() if 'w' in v}); text = {}
        for r in ex.map(wikipedia, [titles[i:i + 50] for i in range(0, len(titles), 50)]): text.update(r)
    for v in got.values():
        if v.get('w') in text: v.update(facts(text[v['w']]))
        if v.get('dob'): v.pop('year', None)
    old.update(got)
    FILE.write_text(json.dumps(old, ensure_ascii=False, indent=0), encoding='utf-8')
    print('biographies: looked up', len(want), '| with cricinfo id', len(set(ci.values())), '| wikipedia', sum('w' in v for v in got.values()), '| date of birth', sum('dob' in v for v in got.values()), '| full name', sum('full' in v for v in got.values()))
    return old


def entered(title, ref, own=None):
    """When was each career figure really typed in? The date written in the article is often left old,
    so walk back through the edit history to the first edit that has today's figures."""
    # nothing can have been entered before the article's own date, so stop there
    out, left, cont = {c: own for c in ref} if own else {}, dict(ref), {}
    end = {'rvend': own + 'T00:00:00Z'} if own else {}
    seen = set()
    for _ in range(6):
        d = post('https://en.wikipedia.org/w/api.php', action='query', prop='revisions', titles=title, rvprop='timestamp|content', rvslots='main',
                 rvsection='0', rvlimit='12', redirects='1', format='json', formatversion='2', **cont, **end)
        for r in d['query']['pages'][0].get('revisions', []):
            text = r.get('slots', {}).get('main', {}).get('content')
            if text is None: continue
            now = facts(text).get('ref', {})
            if not now: continue   # vandalised or broken edit
            for c in list(left):
                if now.get(c) == left[c]: out[c] = r['timestamp'][:10]; seen.add(c)
                elif c in seen: del left[c]
        if not left or 'continue' not in d: break
        cont = {'rvcontinue': d['continue']['rvcontinue']}
    return out


def date_figures(old, games, limit=None):
    """games: {player id: [format, date, runs, wickets]}. Fills 'asof' where the article's own date may be out of date."""
    from career import unsure
    todo = [p for p, v in old.items() if v.get('ref') and 'asof' not in v and p in games and unsure(games[p], v)]
    todo.sort(key=lambda p: -len(games[p]))
    print('career figures still to date from edit history:', len(todo), flush=True)
    from career import ref_date
    for n, p in enumerate(todo[:limit], 1):
        try: old[p]['asof'] = entered(old[p]['w'], old[p]['ref'], ref_date(old[p].get('ref_date')))
        except Exception as e: print('  stopped at', n, e, flush=True); break
        if n % 25 == 0: FILE.write_text(json.dumps(old, ensure_ascii=False, indent=0), encoding='utf-8'); print('  dated', n, time.strftime('%H:%M:%S'), flush=True)
    FILE.write_text(json.dumps(old, ensure_ascii=False, indent=0), encoding='utf-8')
    return old

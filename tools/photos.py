"""Downloads one freely licensed photo per player from Wikimedia Commons into site/photos, with its credit.
Only Creative Commons BY / BY-SA / CC0, GODL-India and public domain pictures are used. The credit is shown on the player page."""
import html, json, pathlib, re, time, urllib.error, urllib.request
import bio

DIR = pathlib.Path(__file__).resolve().parent.parent / 'site' / 'photos'
FREE = re.compile(r'^(CC[ -]BY(-SA)?[ -]\d|CC0|Public domain|GODL-India)', re.I)


def save(url, path):
    """True = saved, False = no usable picture, None = the server asked us to pause"""
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=bio.UA), timeout=60) as r: data = r.read()
    except urllib.error.HTTPError as e: return None if e.code == 429 or e.code >= 500 else False
    except OSError: return False
    if data[:3] != b'\xff\xd8\xff' and data[:4] != b'\x89PNG': return False
    path.write_bytes(data); return True


def run(B, players, download=True):
    DIR.mkdir(parents=True, exist_ok=True)
    want = [p for p in players if B.get(p, {}).get('w') and 'img' not in B[p]]
    titles = {}
    for p in want: titles.setdefault(B[p]['w'], []).append(p)
    names = list(titles); file = {}
    for i in range(0, len(names), 50):
        q = bio.post('https://en.wikipedia.org/w/api.php', action='query', prop='pageimages', piprop='name', pilicense='free', pilimit='50', redirects='1',
                     titles='|'.join(names[i:i + 50]), format='json', formatversion='2')['query']
        back = {r['to']: r['from'] for k in ('redirects', 'normalized') for r in q.get(k, [])}
        for g in q['pages']:
            if g.get('pageimage') and re.search(r'\.(jpe?g|png)$', g['pageimage'], re.I): file[back.get(g['title'], g['title'])] = g['pageimage'].replace('_', ' ')
    files = sorted(set(file.values())); info = {}
    for i in range(0, len(files), 50):
        q = bio.post('https://commons.wikimedia.org/w/api.php', action='query', prop='imageinfo', iiprop='url|extmetadata', iiurlwidth='330', iiextmetadatafilter='Artist|LicenseShortName|LicenseUrl',
                     titles='|'.join('File:' + f for f in files[i:i + 50]), format='json', formatversion='2')['query']
        for g in q['pages']:
            if 'imageinfo' in g: info[g['title'][5:]] = g['imageinfo'][0]
    jobs = []
    for t, f in file.items():
        x = info.get(f); m = x and x.get('extmetadata', {})
        if not x or not FREE.match(m.get('LicenseShortName', {}).get('value', '')): continue
        by = re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', m.get('Artist', {}).get('value', '')))).strip()[:90] or 'Unknown author'
        for p in titles.get(t, []): jobs.append((p, x.get('thumburl') or x['url'], {'by': by, 'lic': m['LicenseShortName']['value'], 'src': x['descriptionurl']}))
    ok = 0; players_rank = {p: n for n, p in enumerate(players)}
    for p, url, credit in sorted(jobs, key=lambda j: players_rank[j[0]]):   # best-known players first
        path = DIR / (p + '.jpg')
        if not path.exists():
            if not download: continue
            time.sleep(1.2); r = save(url, path)
            if r is None: print('photo server asked for a pause; run again later for the rest', flush=True); break
            if not r: continue
        B[p]['img'] = credit; ok += 1
    bio.FILE.write_text(json.dumps(B, ensure_ascii=False, indent=0), encoding='utf-8')
    print('photos: articles', len(names), '| free photo listed', len(jobs), '| saved', ok, flush=True)
    return B

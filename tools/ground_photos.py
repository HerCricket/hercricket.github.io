"""Finds one freely licensed photo per cricket ground on Wikimedia Commons, through the ground's own Wikipedia article.
Saves site/grounds/<ground>.jpg and the credit in data/ground_photos.json. Run by hand:  python tools/ground_photos.py
Run it again to carry on where it stopped. SKIP lists pictures that turned out not to show the ground."""
import html, json, pathlib, re, time, urllib.error, urllib.parse, urllib.request
import grounds, photos

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIR, FILE = ROOT / 'site' / 'grounds', ROOT / 'data' / 'ground_photos.json'
UA = {'User-Agent': 'cricket-stats-site/1.0'}
SKIP = set()
NOT = {'asian-institute-of-technology-ground~bangkok', 'eden-park-outer-oval~auckland', 'hazelaarweg~rotterdam', 'icc-academy~dubai', 'kowloon-cricket-club~kowloon', 'la-manga-club-bottom-ground~murcia', 'mission-road-ground~mong-kok', 'namibia-cricket-ground~windhoek', 'national-stadium~karachi', 'old-trafford~manchester', 'sheikh-zayed-stadium-nursery-1~abu-dhabi', 'vra-ground~amstelveen', 'woodley-cricket-field~los-angeles'}   # grounds whose article picture shows something else
TITLE = {'The Rose Bowl': 'Rose Bowl (cricket ground)', 'WACA': 'WACA Ground', 'Edgbaston': 'Edgbaston Cricket Ground', 'Headingley': 'Headingley Cricket Ground', 'Old Trafford': 'Old Trafford Cricket Ground',
         'Dr DY Patil Sports Academy': 'DY Patil Stadium', 'New Road': 'New Road, Worcester', 'Sophia Gardens': 'Sophia Gardens (cricket ground)', 'Newlands': 'Newlands Cricket Ground',
         'Bharat Ratna Shri Atal Bihari Vajpayee Ekana Cricket Stadium': 'Ekana Cricket Stadium', 'Barsapara Cricket Stadium': 'Assam Cricket Association Stadium', 'MA Chidambaram Stadium': 'M. A. Chidambaram Stadium',
         'M Chinnaswamy Stadium': 'M. Chinnaswamy Stadium', 'Brisbane Cricket Ground': 'The Gabba', 'Punjab Cricket Association IS Bindra Stadium': 'Inderjit Singh Bindra Stadium',
         'Andhra Cricket Association-Visakhapatnam District Cricket Association Stadium': 'Dr. Y. S. Rajasekhara Reddy ACA–VDCA Cricket Stadium', 'Shere Bangla National Stadium': 'Sher-e-Bangla National Cricket Stadium',
         'University of Tasmania Stadium': 'York Park', 'JB Marks Oval': 'Senwes Park', 'Sky Stadium': 'Wellington Regional Stadium', 'Marvel Stadium': 'Docklands Stadium', 'R Premadasa Stadium': 'R. Premadasa Stadium',
         'P Saravanamuttu Stadium': 'P. Sara Oval', 'National Stadium': 'National Stadium, Karachi', 'Kingsmead': 'Kingsmead Cricket Ground', 'Warner Park': 'Warner Park Sporting Complex'}


def api(host, **k):
    r = urllib.request.Request('https://%s/w/api.php?' % host + urllib.parse.urlencode(dict(k, format='json', formatversion=2)), headers=UA)
    for _ in range(4):
        try: d = json.load(urllib.request.urlopen(r, timeout=40)); time.sleep(1.5); return d
        except urllib.error.HTTPError as e:
            if e.code != 429: raise
            time.sleep(min(int(e.headers.get('Retry-After') or 20), 60))
    raise SystemExit('the server asked for a longer pause; run again later')


def main():
    DIR.mkdir(exist_ok=True); C = json.load(open(FILE, encoding='utf-8')) if FILE.exists() else {}
    rows = [r for r in grounds.read(grounds.OUT / 'grounds.js') if r[0] not in C and r[0] not in NOT]; want = {}   # possible article title -> ground
    for r in rows:
        county = 'County Ground' in r[1]
        for t in ([TITLE[r[1]]] if r[1] in TITLE else [] if county else [r[1]]) + ['%s, %s' % (re.sub('^The ', '', r[1]), r[2])]: want.setdefault(t, r[0])
    names, page = list(want), {}
    for i in range(0, len(names), 50):
        q = api('en.wikipedia.org', action='query', titles='|'.join(names[i:i + 50]), redirects=1, prop='pageimages|description|pageprops', piprop='name', pilicense='free', pilimit=50)['query']
        back = {}
        for a in q.get('normalized', []) + q.get('redirects', []): back.setdefault(a['to'], set()).add(a['from'])
        for p in q['pages']:
            d = p.get('description', '')
            if 'pageimage' not in p or 'disambiguation' in p.get('pageprops', {}) or not re.search('cricket|stadium|ground|oval|sport|venue|arena', d, re.I): continue
            src = {p['title']}
            for _ in range(3): src |= {f for s in src for f in back.get(s, ())}
            for s in src & set(want): page.setdefault(want[s], (p['title'], p['pageimage'].replace('_', ' '), d))
    files = sorted({v[1] for v in page.values()} - SKIP); info = {}
    for i in range(0, len(files), 50):
        q = api('commons.wikimedia.org', action='query', titles='|'.join('File:' + f for f in files[i:i + 50]), prop='imageinfo', iiprop='url|size|extmetadata', iiurlwidth=960)['query']
        for p in q['pages']:
            if 'imageinfo' in p: info[p['title'][5:]] = p['imageinfo'][0]
    print('grounds', len(rows), '| articles with a free picture', len(page), flush=True)
    for k in (r[0] for r in rows if r[0] in page):
        t, f, desc = page[k]; x = info.get(f)
        if not x: continue
        m = x['extmetadata']; lic = m.get('LicenseShortName', {}).get('value', '')
        if not photos.FREE.match(lic) or x['width'] < x['height'] or not re.search(r'\.jpe?g$', f, re.I): continue
        got = photos.save(x.get('thumburl') or x['url'], DIR / (k + '.jpg')); time.sleep(1.5)
        if got is None: print('photo server asked for a pause; run again later', flush=True); break
        if not got: continue
        by = re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', m.get('Artist', {}).get('value', '')))).strip()[:80] or 'Unknown author'
        C[k] = {'by': by, 'lic': lic, 'src': x['descriptionurl']}; print(k, '|', t, '|', desc, '|', f, flush=True)
        FILE.write_text(json.dumps(C, ensure_ascii=False, indent=1), encoding='utf-8')
    print('ground photos saved:', len(C))


if __name__ == '__main__': main()

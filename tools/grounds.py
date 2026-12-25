"""Figures per cricket ground, written to site/data/grounds.js. Reads the finished match pages, so it runs after build.py
(build.py calls it itself). Also writes site/data/gr/g_<ground>.js, one row per match there, newest first:
[match id, [spin, pace, unknown wickets], [[player, team 0/1, runs, balls, out]], [[player, team 0/1, balls, maidens, runs, wickets]]]"""
import collections, json, pathlib, re, shutil, unicodedata, os
from concurrent.futures import ThreadPoolExecutor

ROOT = pathlib.Path(__file__).resolve().parent.parent; OUT = pathlib.Path(os.environ.get('STATS_OUT') or ROOT / 'site' / 'data')
CITY = {'Bangalore': 'Bengaluru', 'Chittagong': 'Chattogram', 'Hove': 'Brighton'}
# the same ground under an older name: old name -> today's name
RENAMED = {'National Stadium': 'National Bank Cricket Arena', 'Feroz Shah Kotla': 'Arun Jaitley Stadium', 'Etihad Stadium': 'Marvel Stadium', 'Westpac Stadium': 'Sky Stadium', 'Senwes Park': 'JB Marks Oval',
           'Beausejour Stadium': 'Darren Sammy National Cricket Stadium', 'Invermay Park': 'University of Tasmania Stadium', 'Simonds Stadium': 'GMHBA Stadium'}
# grounds whose town is written in different ways in the match files
TOWN = {'Dr DY Patil Sports Academy': 'Navi Mumbai', 'Sir Vivian Richards Stadium': 'Antigua', 'Coolidge Cricket Ground': 'Antigua', 'Providence Stadium': 'Guyana', 'Kensington Oval': 'Barbados',
        'Shere Bangla National Stadium': 'Dhaka', 'Brian Lara Stadium': 'Trinidad', 'Darren Sammy National Cricket Stadium': 'St Lucia', 'Bready Cricket Club': 'Bready', 'National Cricket Stadium': 'Grenada',
        'Windsor Park': 'Dominica', 'Punjab Cricket Association IS Bindra Stadium': 'Mohali', 'Chilaw Marians Cricket Club Ground': 'Katunayake', 'Trafalgar Road Ground': 'Southport',
        'GMHBA Stadium': 'Geelong', 'Adelaide Oval No 2': 'Adelaide'}

LAND = {c: k for k, v in {
    'England': 'Southampton,Birmingham,Taunton,London,Chelmsford,Leeds,Manchester,Nottingham,Chester-le-Street,Bristol,Beckenham,Derby,Worcester,Leicester,Loughborough,Northampton,Blackpool,Guildford,Canterbury,Arundel,Scarborough,Southport,Sale,Wormsley,Liverpool,Chesterfield,Cheltenham,Chester,Radlett,Gosforth,Newbury,York,Brighton,Cambridge,Exmouth,Kibworth,Northwood,Newport,Street,Nettleworth,Kidderminster,Solihull,Sedbergh,Farington',
    'Wales': 'Cardiff', 'Scotland': 'Dundee,Edinburgh,Arbroath,Stirling', 'Ireland': 'Dublin,Belfast,Bready',
    'Australia': 'Sydney,Melbourne,Brisbane,Hobart,Perth,Adelaide,Canberra,Launceston,Mackay,Geelong,Ballarat,Gold Coast,Alice Springs,Carrara,Bowral,Burnie,Moe,Coffs Harbour,Albury,Bendigo,Nuriootpa,Latrobe,Wollongong,Cairns',
    'New Zealand': 'Wellington,Christchurch,Hamilton,Mount Maunganui,Dunedin,Auckland,Napier,Nelson,Queenstown,New Plymouth,Alexandra,Palmerston North,Whangarei',
    'India': 'Mumbai,Navi Mumbai,Bengaluru,Delhi,Vadodara,Lucknow,Chennai,Guwahati,Visakhapatnam,Indore,Nagpur,Jaipur,Surat,Pune,Mohali,Ahmedabad,Rajkot,Thiruvananthapuram,Raipur,Dharamsala,New Chandigarh,Kolkata',
    'South Africa': 'Potchefstroom,Pretoria,East London,Cape Town,Paarl,Benoni,Durban,Johannesburg,Kimberley,Gqeberha,Bloemfontein,Centurion,Pietermaritzburg',
    'Sri Lanka': 'Colombo,Dambulla,Galle,Hambantota,Katunayake,Kandy,Kurunegala', 'Pakistan': 'Karachi,Lahore,Multan', 'Bangladesh': 'Sylhet,Dhaka,Chattogram,Rajshahi',
    'West Indies': 'Guyana,Barbados,St Lucia,Basseterre,Trinidad,Grenada,Cave Hill,Dominica,Antigua,Kingstown,Port of Spain', 'Zimbabwe': 'Harare,Bulawayo', 'Namibia': 'Windhoek', 'Botswana': 'Gaborone', 'Rwanda': 'Kigali City', 'Uganda': 'Entebbe,Kampala', 'Kenya': 'Nairobi', 'Nigeria': 'Lagos', 'Ghana': 'Accra', 'Tanzania': 'Dar-es-Salaam',
    'Malaysia': 'Kuala Lumpur,Bangi,Mantin,Johor', 'Thailand': 'Bangkok,Chiang Mai', 'Singapore': 'Singapore', 'Indonesia': 'Bali', 'Hong Kong': 'Kowloon,Mong Kok,Wong Nai Chung Gap', 'China': 'Hangzhou', 'Japan': 'Sano,Nisshin,Osaka', 'South Korea': 'Incheon', 'Cambodia': 'Phnom Penh', 'Nepal': 'Kirtipur,Kathmandu,Pokhara', 'Bhutan': 'Gelephu',
    'United Arab Emirates': 'Dubai,Ajman,Abu Dhabi,Sharjah', 'Oman': 'Al Amarat', 'Qatar': 'Doha', 'Vanuatu': 'Port Vila', 'Papua New Guinea': 'Port Moresby', 'Fiji': 'Suva', 'New Caledonia': 'Noumea',
    'Netherlands': 'Utrecht,Amstelveen,Rotterdam,Deventer,The Hague,Schiedam', 'Germany': 'Krefeld,Karlsruhe,Gelsenkirchen', 'Romania': 'Ilfov County', 'Bulgaria': 'Sofia', 'Serbia': 'Belgrade', 'Greece': 'Corfu', 'Cyprus': 'Episkopi', 'Spain': 'Almeria,Murcia', 'Portugal': 'Albergaria', 'Italy': 'Rome,Spinaceto', 'Czech Republic': 'Prague', 'Austria': 'Lower Austria', 'Belgium': 'Zemst', 'Luxembourg': 'Walferdange', 'Norway': 'Oslo', 'Denmark': 'Koge,Copenhagen,Ishoj', 'Finland': 'Kerava,Vantaa', 'Estonia': 'Tallinn', 'Malta': 'Marsa', 'Gibraltar': 'Gibraltar', 'Jersey': 'St Saviour,St Clement',
    'Argentina': 'Buenos Aires', 'Brazil': 'Minas Gerias', 'Costa Rica': 'Guacima', 'Sweden': 'Kolsva', 'Mexico': 'Naucalpan,Texcoco de Mora,Mexico City', 'United States of America': 'Los Angeles,Dallas,Lauderhill'}.items() for c in v.split(',')}
LAND_OF = {'sheikh-kamal-international-cricket-stadium': 'Bangladesh', 'bert-sutcliffe-oval': 'New Zealand', 'lindum-sports-club-ground': 'England', 'colombo-cricket-club-ground': 'Sri Lanka', 'guanggong-international-cricket-stadium': 'China', 'stellenbosch-university-ground': 'South Africa', 'stellenbosch-university-ground-2': 'South Africa', 'louth-cricket-club': 'England'}


def read(p):
    t = p.read_text(encoding='utf-8'); return json.loads(t[t.index(',') + 1:-2])


def style(b):
    """0 spin, 1 pace, 2 not known (nothing published, or bowls both)"""
    b = (b or '').lower(); spin = re.search('spin|break|orthodox|googly', b); pace = re.search('fast|medium|seam|pace', b)
    return 2 if bool(spin) == bool(pace) else 0 if spin else 1


def slug(s): return re.sub(r'[^a-z0-9]+', '-', unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower()).strip('-')


def run():
    root = ROOT / 'data'; B = json.load(open(root / 'bio.json', encoding='utf-8'))
    pic = json.load(open(root / 'ground_photos.json', encoding='utf-8')) if (root / 'ground_photos.json').exists() else {}
    M = [read(p) for p in (OUT / 'm').glob('*.js')]; M = [m for m in M if m['v']]
    split = lambda m: [x.strip() for x in m['v'].split(',')]
    towns = collections.defaultdict(collections.Counter)      # ground name -> cities seen, to fill in a missing city
    for m in M:
        p = split(m); c = m['c'] or (p[-1] if len(p) > 1 else '')
        if c: towns[slug(p[0])][CITY.get(c, c)] += 1
    G = {}
    for m in sorted(M, key=lambda m: m['d']):
        p = split(m); k = slug(p[0]); c = m['c'] or (p[-1] if len(p) > 1 else '') or (towns[k].most_common(1)[0][0] if len(towns[k]) == 1 else '')
        n = RENAMED.get(p[0], p[0]); k = slug(n); c = TOWN.get(n) or CITY.get(c, c); g = G.setdefault(k + '~' + slug(c), {'c': c, 'f': {}, 'l': [], 'n': n, 'old': set(), 'x': []}); g['old'] |= {p[0]} - {n}
        s = g['f'].setdefault(m['f'], {'m': 0, 'first': [0, 0], 'second': [0, 0], 'wk': [0, 0, 0], 'win': [0, 0], 'hi': None, 'lo': None, 'hs': None, 'bb': None}); s['m'] += 1; g['l'].append([m['d'], m['id']])
        inn = m['inn']; N = m['names']; side = m['teams'].index; wk = [0, 0, 0]
        for i in inn:
            for b in i['bowl']: wk[style(B.get(b[0], {}).get('bowl'))] += b[4]
        g['x'].append([m['id'], wk, [[b[0], side(i['t']), b[2], b[3] or 0, int(not b[1].startswith(('not out', 'retired hurt', 'retired not out', 'absent')))] for i in inn for b in i['bat']],
                       [[b[0], 1 - side(i['t']), b[1], b[2] or 0, b[3], b[4]] for i in inn for b in i['bowl']]])
        if inn and (m['win'] or 'tied' in m['res'].lower() or m['f'] == 'Test'): s['first'][0] += inn[0]['r']; s['first'][1] += 1; s['second'][0] += inn[1]['r'] if len(inn) > 1 else 0; s['second'][1] += len(inn) > 1
        if m['win'] and inn and 'super over' not in m['res'] and 'bowl-out' not in m['res']: s['win'][0 if inn[0]['t'] == m['win'] else 1] += 1
        for i in inn:
            t = [i['r'], i['w'], i['t'], m['id'], m['d'][:4]]
            if not s['hi'] or i['r'] > s['hi'][0]: s['hi'] = t
            if i['w'] >= 10 and (not s['lo'] or i['r'] < s['lo'][0]): s['lo'] = t
            for b in i['bat']:
                if not s['hs'] or (b[2], b[1] == 'not out') > (s['hs'][2], s['hs'][3] == 1): s['hs'] = [b[0], N.get(b[0], ''), b[2], int(b[1] in ('not out', 'retired hurt')), m['id'], m['d'][:4]]
            for b in i['bowl']:
                s['wk'][style(B.get(b[0], {}).get('bowl'))] += b[4]
                if b[4] and (not s['bb'] or (b[4], -b[3]) > (s['bb'][2], -s['bb'][3])): s['bb'] = [b[0], N.get(b[0], ''), b[4], b[3], m['id'], m['d'][:4]]
    rows = sorted(([k, g['n'], g['c'], g['f'], [i for _, i in g['l'][::-1][:6]], ', '.join(sorted(g['old'])), pic.get(k, 0), LAND_OF.get(k.split('~')[0]) or LAND.get(g['c'], '')] for k, g in G.items()), key=lambda r: -sum(f['m'] for f in r[3].values()))
    (OUT / 'grounds.js').write_text('CD("grounds",' + json.dumps(rows, ensure_ascii=False, separators=(',', ':')) + ');', encoding='utf-8')
    out = OUT / 'gr'; shutil.rmtree(out, ignore_errors=True); out.mkdir(parents=True)   # generated folder only
    with ThreadPoolExecutor(8) as ex: list(ex.map(lambda r: (out / ('g_%s.js' % r[0])).write_text('CD("g_%s",' % r[0] + json.dumps(r[1]['x'][::-1], separators=(',', ':')) + ');', encoding='utf-8'), G.items()))
    return rows, len(M)


if __name__ == '__main__':
    R, n = run(); print(len(R), 'grounds', n, 'matches, counted', sum(f['m'] for r in R for f in r[3].values()))
    print('no country:', [r[:3] for r in R if not r[7]])
    for r in R[:25]: print(r[0], '|', r[1], '|', r[2], {f: s['m'] for f, s in r[3].items()})
    by = collections.defaultdict(list)
    for r in R: by[r[0].split('~')[0]].append((r[2], sum(f['m'] for f in r[3].values())))
    print('same name, several cities:', {k: v for k, v in by.items() if len(v) > 1})
    india = 'Mumbai Bengaluru Delhi Vadodara Lucknow Chennai Visakhapatnam Rajkot Indore Guwahati Surat Hyderabad Ahmedabad Kolkata Mohali Nagpur Thiruvananthapuram'.split()
    print([(r[1], r[2], sum(f['m'] for f in r[3].values())) for r in R if r[2] in india])

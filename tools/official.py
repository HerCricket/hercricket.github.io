"""Official career figures read by hand from Cricinfo profile pages: data/extra/official/players.json
{player id: {'d': date read, 'ODI': {m,i,no,r,b,hs,hn,f,s,h,c,ct,st,bi,bb,br,w,bw,bx,fw}, ...}}
A figure Cricinfo does not give is null. Matches after 'd' are added on top from our own match files."""
import json, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
FILE = ROOT / 'data' / 'extra' / 'official' / 'players.json'
NAMES = {'WTests': 'Test', 'WODIs': 'ODI', 'WT20Is': 'T20I', 'WPL': 'WPL', 'WBBL': 'WBBL', 'The Hundred': 'Hundred'}


def load(): return json.load(open(FILE, encoding='utf-8')) if FILE.exists() else {}


def parse(text):
    """CIDATA~cricinfo id~table~table... with rows split by ; and cells by , (columns are found by their heading)"""
    _, cid, *tabs = text.split('~'); out = {}
    num = lambda v: int(v) if v and v.isdigit() else None
    for t in tabs:
        rows, name = t.split(';'), None; head = rows[0].split(',')
        if head[0] not in ('Format', 'Tournament') or 'Mat' not in head: continue   # list of recent matches
        keys = head[head.index('Mat'):]
        for r in rows[1:]:
            c = r.split(',')
            if len(c) == 1: name = c[0]; continue                       # league name stands on its own line
            f = NAMES.get(name or c[0])
            if not f: continue
            v = dict(zip(keys, c[1:])); assert len(c) - 1 == len(keys), r
            n = lambda k: num(v.get(k)) or 0
            o = out.setdefault(f, {}); o['m'] = int(v['Mat'])
            if 'HS' in keys:
                none = 0 if not n('Inns') else None                     # not published for some older careers
                h = v['HS']; o.update(i=n('Inns'), no=n('NO'), r=n('Runs'), hs=int(h.strip('*')) if h != '-' else -1, hn=int('*' in h), c=n('100s'), h=n('50s'), ct=n('Ct'), st=n('St'))
                for k, q in (('b', 'BF'), ('f', '4s'), ('s', '6s')): o[k] = num(v.get(q)) if num(v.get(q)) is not None else none
            else:
                b = v['BBI']; bw, bx = map(int, b.split('/')) if '/' in b else (0 if n('Inns') else -1, n('Runs'))
                o.update(bi=n('Inns'), bb=n('Balls'), br=n('Runs'), w=n('Wkts'), bw=bw, bx=bx, fw=n('5w'))
    return cid, out

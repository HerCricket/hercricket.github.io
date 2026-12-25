'use strict';
/* Data files call CD(name, data). Loading them as scripts lets the site open by double-click, without a server. */
const store = {}, waiting = {};
function CD(name, data) { store[name] = data; }
function load(path) {
  const name = path.split('/').pop();
  if (store[name]) return Promise.resolve(store[name]);
  return waiting[name] ??= new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = 'data/' + path + '.js?' + new Date().toISOString().slice(0, 13); // asks again every hour, so the daily update shows
    s.onload = () => { delete waiting[name]; store[name] ? ok(store[name]) : no(new Error(name)); };
    s.onerror = () => { delete waiting[name]; no(new Error(name)); };
    document.head.append(s);
  });
}
const $ = (q, r = document) => r.querySelector(q), main = $('#main');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const L = { ODI: 'ODI', T20I: 'T20I', Test: 'Test', WPL: 'WPL', WBBL: 'WBBL', Hundred: 'The Hundred', Leagues: 'Other leagues', DomT20: 'Domestic T20', Dom50: 'Domestic one-day' };
const FORMATS = Object.keys(L), FOPT = Object.entries(L);
const age = d => { const [y, m, n] = d.split('-').map(Number), t = new Date(); return t.getFullYear() - y - (t.getMonth() + 1 < m || (t.getMonth() + 1 === m && t.getDate() < n) ? 1 : 0); };
const day = d => new Date(d + 'T12:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const overs = b => Math.floor(b / 6) + (b % 6 ? '.' + b % 6 : '');
const dec = (n, d, k = 2) => d ? (n / d).toFixed(k) : '-';
const total = (r, w, d) => r + (w >= 10 ? ' all out' : '/' + w) + (d ? ' dec' : '');
const table = (head, rows, cls = '') => `<div class="scroll"><table class="${cls}"><thead><tr>${head.map(h => `<th scope="col" class="${h[1] || ''}">${h[0]}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td class="${head[i][1] || ''}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const options = (list, cur) => list.map(o => { const [v, t] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}"${String(v) === String(cur) ? ' selected' : ''}>${esc(t)}</option>`; }).join('');
const plink = (id, name) => `<a href="#/player/${esc(id)}">${esc(name)}</a>`;

/* ---- adding up innings ---- */
function sum(x, base) {
  const s = base ? { md: 0, bi: 0, bb: 0, br: 0, w: 0, bw: -1, bx: 0, fw: 0, i: 0, no: 0, r: 0, b: 0, hs: -1, hn: 0, f: 0, s: 0, h: 0, c: 0, ct: 0, st: 0, ...base } : { m: 0, i: 0, no: 0, r: 0, b: 0, hs: -1, hn: 0, f: 0, s: 0, h: 0, c: 0, bi: 0, bb: 0, md: 0, br: 0, w: 0, bw: -1, bx: 0, fw: 0, ct: 0, st: 0 };
  for (const g of x) {
    s.m++; s.ct += g[7]; s.st += g[8];
    for (const [r, b, f, six, out] of g[5]) {
      s.i++; s.no += 1 - out; s.r += r; s.b += b; s.f += f; s.s += six;
      if (r >= 100) s.c++; else if (r >= 50) s.h++;
      if (r > s.hs || (r === s.hs && !out)) { s.hs = r; s.hn = 1 - out; }
    }
    for (const [b, md, r, w] of g[6]) {
      s.bi++; s.bb += b; s.md += md; s.br += r; s.w += w; if (w >= 5) s.fw++;
      if (w > s.bw || (w === s.bw && r < s.bx)) { s.bw = w; s.bx = r; }
    }
  }
  if (base) for (const k of ['b', 'f', 's']) if (base[k] === null) s[k] = null;   // not published
  return s;
}
// whole career in one format: the official Cricinfo figures plus later matches where we have them, otherwise our match files
const whole = (p, f) => { const x = p.x.filter(g => g[2] === f), o = p.off?.[f], own = sum(x); if (!o) return own; const s = sum(x.filter(g => g[1] > p.off.d), o); if (own.m >= s.m) for (const k of ['b', 'f', 's']) s[k] ??= own[k]; return s; };
const hs = s => s.hs < 0 ? '-' : s.hs + (s.hn ? '*' : '');
const best = s => s.bw < 0 ? '-' : s.bw + '/' + s.bx;
const STATS = { // label, value shown, number to compare, higher is better
  bat: [['Matches', s => s.m], ['Innings', s => s.i], ['Runs', s => s.r, s => s.r, 1], ['Average', s => dec(s.r, s.i - s.no), s => s.i - s.no ? s.r / (s.i - s.no) : NaN, 1],
    ['Strike rate', s => dec(s.r * 100, s.b, 1), s => s.b ? s.r / s.b : NaN, 1], ['Highest', hs, s => s.hs, 1], ['Hundreds', s => s.c, s => s.c, 1], ['Fifties', s => s.h, s => s.h, 1], ['Fours', s => s.f ?? '-', s => s.f ?? NaN, 1], ['Sixes', s => s.s ?? '-', s => s.s ?? NaN, 1]],
  bowl: [['Wickets', s => s.w, s => s.w, 1], ['Bowling average', s => dec(s.br, s.w), s => s.w ? s.br / s.w : NaN, 0], ['Economy', s => dec(s.br * 6, s.bb), s => s.bb ? s.br / s.bb : NaN, 0],
    ['Bowling strike rate', s => dec(s.bb, s.w, 1), s => s.w ? s.bb / s.w : NaN, 0], ['Best bowling', best, s => s.bw < 0 ? NaN : s.bw * 1000 - s.bx, 1], ['Five-wicket hauls', s => s.fw, s => s.fw, 1]],
  field: [['Catches', s => s.ct, s => s.ct, 1], ['Stumpings', s => s.st, s => s.st, 1]],
};
const nums = (list, s) => `<dl class="nums">${list.map(([l, f]) => `<div><dt>${l}</dt><dd>${f(s)}</dd></div>`).join('')}</dl>`;

/* ---- player search ---- */
let IX;
const seek = (q, n = 8) => {
  const t = q.toLowerCase().trim().split(/\s+/).filter(Boolean); if (!t.length) return [];
  const hit = [];
  for (const p of IX.players) {
    const w = (p[1] + ' ' + p[2]).toLowerCase().split(/[\s-]+/);
    if (t.every(a => w.some(b => b.startsWith(a)))) { hit.push(p); if (hit.length === n) break; }
  }
  return hit;
};
const find = seek, byName = n => IX.players.find(p => p[1] === n);
function searchBox(el, id, label, pick, value = '', button = false, find = seek, what = 'player', pop = []) {
  el.className = 'search';
  el.innerHTML = `<label for="${id}">${label}</label><input id="${id}" type="search" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="${id}-l" placeholder="${what === 'ground' ? 'Type a ground or city' : what === 'team' ? 'Type a team' : id.startsWith('cmp') ? 'Type a name' : 'Type a player name'}" value="${esc(value)}">${button ? '<button type="button" id="' + id + '-go">Search</button>' : ''}<ul class="sug" id="${id}-l" role="listbox"></ul>`;
  const inp = $('input', el), ul = $('ul', el); let hits = [], on = 0;
  const draw = () => {
    ul.innerHTML = hits.map((p, i) => `<li role="option" id="${id}-${i}" aria-selected="${i === on}"><span class="${i === on ? 'on' : ''}" data-i="${i}">${esc(p[1])}<i>${esc(p[3])}</i></span></li>`).join('')
      || (inp.value.trim() && document.activeElement === inp ? `<li><span>${what === 'ground' ? 'No ground found.' : what === 'team' ? 'No team found.' : 'No player found. Try the surname.'}</span></li>` : '');
    inp.setAttribute('aria-expanded', !!hits.length); hits.length ? inp.setAttribute('aria-activedescendant', `${id}-${on}`) : inp.removeAttribute('aria-activedescendant');
  };
  const close = () => { hits = []; ul.innerHTML = ''; inp.setAttribute('aria-expanded', false); };
  inp.oninput = () => { hits = find(inp.value); on = 0; draw(); };
  inp.onfocus = () => { inp.select(); if (pop.length) { hits = pop; on = -1; draw(); } }; inp.onclick = () => { if (pop.length && !hits.length) inp.onfocus(); };
  inp.onkeydown = e => {
    if (e.key === 'ArrowDown' && hits.length) { on = (on + 1) % hits.length; draw(); e.preventDefault(); }
    else if (e.key === 'ArrowUp' && hits.length) { on = (on + hits.length - 1) % hits.length; draw(); e.preventDefault(); }
    else if (e.key === 'Enter' && hits[on]) { const p = hits[on]; close(); pick(p); }
    else if (e.key === 'Escape') close();
  };
  ul.onmousedown = e => { const s = e.target.closest('[data-i]'); e.preventDefault(); if (s) { const p = hits[s.dataset.i]; close(); pick(p); } };
  inp.onblur = close;
  if (button) $('button', el).onclick = () => { const p = find(inp.value, 1)[0]; if (p) pick(p); else { inp.focus(); draw(); } };
}
const go = h => { location.hash = h; };

/* ---- shared pieces ---- */
const score = (m, t) => m[4].filter(i => i[0] === t).map(i => total(i[1], i[2], i[4])).join(' & ') || '-';
const game = m => `<a class="game" href="#/match/${esc(m[0])}"><small><b>${esc(L[m[1]])}</b><span>${day(m[2])}</span></small><div class="vs" aria-hidden="true">${crest(m[3][0])}<i>VS</i>${crest(m[3][1])}</div>${m[3].map(t => `<div class="${m[8] === t ? 'win' : ''}"><span>${esc(t)}</span><span>${score(m, t)}</span></div>`).join('')}<p>${esc(m[5])}</p></a>`;
const watch = v => `<a class="watch" href="${esc(v.url)}" target="_blank" rel="noopener"><svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="22" fill="#ffc72c"/><path d="M17 13l15 9-15 9z" fill="#131a3a"/></svg><span><small>Watch my review</small>${esc(v.title)}</span></a>`;
const TEAM = { // short code, shirt colour, trim colour, number colour
  India: ['IND', '#1c6fd6', '#ff9933', '#fff'], Australia: ['AUS', '#ffd21f', '#0b6b3a', '#0b6b3a'], England: ['ENG', '#17408f', '#e4002b', '#fff'], 'South Africa': ['SA', '#0a7a4a', '#ffcc29', '#ffcc29'], 'New Zealand': ['NZ', '#17181c', '#d9dde3', '#fff'],
  'West Indies': ['WI', '#7f1230', '#f6c445', '#f6c445'], 'Sri Lanka': ['SL', '#1535a0', '#ffc72c', '#ffc72c'], Pakistan: ['PAK', '#0c6b3d', '#d9f2e3', '#fff'], Bangladesh: ['BAN', '#0a7d4f', '#e2363d', '#fff'], Ireland: ['IRE', '#1d9a52', '#0a2f6b', '#fff'], Zimbabwe: ['ZIM', '#d8232a', '#ffd100', '#ffd100'],
  Thailand: ['THA', '#24358f', '#e4002b', '#fff'], Scotland: ['SCO', '#3b2a80', '#c9b8ff', '#fff'], Netherlands: ['NED', '#f26a1b', '#17408f', '#fff'],
  'Mumbai Indians': ['MI', '#0b4ea2', '#d9b24c', '#fff'], 'Royal Challengers Bengaluru': ['RCB', '#c8102e', '#17181c', '#fff'], 'Delhi Capitals': ['DC', '#1d4fa8', '#e4002b', '#fff'], 'UP Warriorz': ['UPW', '#5b2a86', '#ffd100', '#ffd100'], 'Gujarat Giants': ['GG', '#e2602b', '#f6c445', '#fff'],
  'Sydney Sixers': ['SIX', '#e5127d', '#17181c', '#fff'], 'Sydney Thunder': ['THU', '#8cc21a', '#17181c', '#17181c'], 'Melbourne Stars': ['STA', '#00914f', '#17181c', '#fff'], 'Melbourne Renegades': ['REN', '#e4002b', '#17181c', '#fff'], 'Perth Scorchers': ['SCO', '#f07a1a', '#17181c', '#fff'], 'Brisbane Heat': ['HEA', '#0d9db0', '#17181c', '#fff'], 'Hobart Hurricanes': ['HUR', '#6a35a8', '#17181c', '#fff'], 'Adelaide Strikers': ['STR', '#0084d5', '#17181c', '#fff'],
  'Southern Brave': ['BRV', '#0f8f4d', '#17181c', '#fff'], 'London Spirit': ['LDN', '#2b50c8', '#17181c', '#fff'], 'Trent Rockets': ['ROC', '#e0b400', '#17181c', '#17181c'], 'Welsh Fire': ['FIR', '#d92332', '#17181c', '#fff'], 'Birmingham Phoenix': ['PHX', '#f0642a', '#17181c', '#fff'], 'Northern Superchargers': ['SUP', '#7a3fd0', '#17181c', '#fff'],
  'Sunrisers Leeds': ['SRL', '#f07a1a', '#17181c', '#fff'], 'Manchester Originals': ['ORI', '#3a3f4b', '#d9dde3', '#fff'], 'Oval Invincibles': ['INV', '#13a38c', '#17181c', '#fff'], 'MI London': ['MIL', '#0b4ea2', '#d9b24c', '#fff'], 'Manchester Super Giants': ['MSG', '#1f3f9c', '#7fd0ff', '#fff'],
};
const kit = t => TEAM[t] || [t.split(' ').length > 1 ? t.split(' ').map(w => w[0]).join('').slice(0, 3).toUpperCase() : t.slice(0, 3).toUpperCase(), '#6d3fd1', '#c9b0ff', '#fff'];
// country flags: flag-icons (MIT licence). League badges are our own drawings, not the clubs' official logos.
const FLAG = {"New Zealand":"nz","Bangladesh":"bd","South Africa":"za","India":"in","Pakistan":"pk","Australia":"au","Sri Lanka":"lk","Malaysia":"my","Indonesia":"id","China":"cn","Ireland":"ie","Netherlands":"nl","Scotland":"gb-sct","Zimbabwe":"zw","Thailand":"th","United Arab Emirates":"ae","Papua New Guinea":"pg","Uganda":"ug","Rwanda":"rw","United States of America":"us","Namibia":"na","Argentina":"ar","Mexico":"mx","Romania":"ro","Bulgaria":"bg","Sweden":"se","Austria":"at","Chile":"cl","Costa Rica":"cr","Japan":"jp","Hong Kong":"hk","Czech Republic":"cz","Portugal":"pt","Belgium":"be","Serbia":"rs","Croatia":"hr","England":"gb-eng","Isle of Man":"im","Turkey":"tr","Norway":"no","Germany":"de","Denmark":"dk","Guernsey":"gg","Greece":"gr","Luxembourg":"lu","Canada":"ca","Tanzania":"tz","Estonia":"ee","Finland":"fi","Switzerland":"ch","Cyprus":"cy","Malta":"mt","Brazil":"br","Nigeria":"ng","Malawi":"mw","Jersey":"je","Oman":"om","Nepal":"np","Saudi Arabia":"sa","Philippines":"ph","Myanmar":"mm","Mongolia":"mn","Bahrain":"bh","Singapore":"sg","Kuwait":"kw","Qatar":"qa","Bhutan":"bt","Italy":"it","Vanuatu":"vu","Botswana":"bw","Mozambique":"mz","Lesotho":"ls","Zambia":"zm","Ghana":"gh","Cook Islands":"ck","Samoa":"ws","Fiji":"fj","Kenya":"ke","Sierra Leone":"sl","Cambodia":"kh","Cameroon":"cm","Eswatini":"sz","Gibraltar":"gi","Spain":"es","France":"fr","South Korea":"kr","Maldives":"mv","Barbados":"bb","Mali":"ml","Jamaica":"jm","Guyana":"gy","Trinidad and Tobago":"tt"};
const SYM = {"wave":"<path d=\"M12 19q4-6 8 0t8 0 8 0M12 26q4-6 8 0t8 0 8 0M14 33q4-6 7 0t7 0 6-1\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"3\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>","crown":"<path d=\"M12 16l7 7 5-10 5 10 7-7-3 15H15zM15 33h18v3H15z\" fill=\"currentColor\"/>","gate":"<path d=\"M13 12h22v5h-2v18h-5V26a4 4 0 0 0-8 0v9h-5V17h-2z\" fill=\"currentColor\"/>","sword":"<path d=\"M15 12l17 17M33 12L16 29M13 27l7 7M35 27l-7 7\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"3\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>","peak":"<path d=\"M10 34l10-19 5 8 3-5 10 16z\" fill=\"currentColor\"/>","ball":"<circle cx=\"27\" cy=\"21\" r=\"9\" fill=\"currentColor\"/><path d=\"M11 34l6-5M10 27l4-3M18 37l4-4\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"3\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>","storm":"<path d=\"M15 25a6 6 0 0 1 1-12 8 8 0 0 1 15 1 5.500 5.500 0 0 1 2 11h-5l2-4h-6l-4 4z\" fill=\"currentColor\"/><path d=\"M25 23l-6 9h5l-2 7 8-10h-5l3-6z\" fill=\"currentColor\"/>","star":"<path d=\"M24 11l3.700 8.300 9 .9-6.800 6 2 8.800-7.900-4.600L16.100 35l2-8.800-6.800-6 9-.9z\" fill=\"currentColor\"/>","bats":"<path d=\"M14 11l4 4-1 1 13 13 1 5-5-1-13-13-1 1-4-4zM34 11l-4 4 1 1-13 13-1 5 5-1 13-13 1 1 4-4z\" fill=\"currentColor\"/>","flame":"<path d=\"M25 10c1 6 8 9 8 17a9 9 0 0 1-18 0c0-4 2-6 4-9 1 2 1 3 3 4 1-4 0-8 3-12z\" fill=\"currentColor\"/>","sun":"<circle cx=\"24\" cy=\"23\" r=\"6\" fill=\"currentColor\"/><path d=\"M24 10v3M24 33v3M11 23h3M34 23h3M15 14l2 2M31 30l2 2M33 14l-2 2M17 30l-2 2\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"3\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>","spiral":"<path d=\"M24 23a2 2 0 1 1 3 2c-3 3-9 0-8-5s8-7 13-3 4 14-3 17-15 0-17-5\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"3\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>","target":"<circle cx=\"24\" cy=\"23\" r=\"11\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"3\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"24\" cy=\"23\" r=\"4.500\" fill=\"currentColor\"/>","arrow":"<path d=\"M24 10l11 13h-6v12H19V23h-6z\" fill=\"currentColor\"/>","tower":"<path d=\"M24 8l5 7v21H19V15z\" fill=\"currentColor\"/><circle cx=\"24\" cy=\"20\" r=\"3\" fill=\"#0005\"/><path d=\"M16 36h16\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"3\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>","rocket":"<path d=\"M24 8q7 6 7 15l4 6v4l-7-3h-8l-7 3v-4l4-6q0-9 7-15z\" fill=\"currentColor\"/><circle cx=\"24\" cy=\"19\" r=\"2.500\" fill=\"#0006\"/><path d=\"M24 33v5\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"3\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>","bird":"<path d=\"M24 14q2-5 6-4-1 2-2 4 5 0 10-4-1 11-10 14l5 9-9-5-9 5 5-9Q11 21 10 10q5 5 10 4 2 0 4 0z\" fill=\"currentColor\"/>","bolt":"<path d=\"M27 9L14 26h8l-3 12 14-18h-8z\" fill=\"currentColor\"/>","rise":"<path d=\"M14 29a10 10 0 0 1 20 0zM11 32h26v3H11z\" fill=\"currentColor\"/><path d=\"M24 11v4M13 16l3 3M35 16l-3 3\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"3\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>","hex":"<path d=\"M24 10l6 3.500v7L24 24l-6-3.500v-7zM17 23l6 3.500v7L17 37l-6-3.500v-7zM31 23l6 3.500v7L31 37l-6-3.500v-7z\" fill=\"currentColor\" transform=\"translate(2.400 1) scale(.9)\"/>","loop":"<path d=\"M24 23c-4-6-12-6-12 0s8 6 12 0 12-6 12 0-8 6-12 0z\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"3\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>","bridge":"<path d=\"M11 30h26M17 34V13M31 34V13M11 25q5-1 6-9 7 10 14 0 1 8 6 9\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"3\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>","tall":"<path d=\"M14 36V22h6V12h8v6h6v18z\" fill=\"currentColor\"/><path d=\"M11 36h26\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"3\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>","palm":"<path d=\"M23 21q3 8 1 16h4q1-9-2-16z\" fill=\"currentColor\"/><path d=\"M25 20q-7-5-13 2 7-2 13-2zM25 20q-5-8-11-7 7 2 11 7zM25 20q0-9 7-10-4 4-7 10zM25 20q7-5 12 2-6-3-12-2z\" fill=\"currentColor\" stroke=\"currentColor\" stroke-width=\"1.500\"/>","burst":"<path d=\"M24 9l2.500 9 8-5-5 8 9 2.500-9 2.500 5 8-8-5-2.500 9-2.500-9-8 5 5-8-9-2.500 9-2.500-5-8 8 5z\" fill=\"currentColor\"/>","fast":"<path d=\"M12 13l10 10-10 10M22 13l10 10-10 10\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"3\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>"};
const BADGE = {"West Indies":"palm","Mumbai Indians":"wave","Royal Challengers Bengaluru":"crown","Delhi Capitals":"gate","UP Warriorz":"sword","Gujarat Giants":"peak","Sydney Sixers":"ball","Sydney Thunder":"storm","Melbourne Stars":"star","Melbourne Renegades":"bats","Perth Scorchers":"flame","Brisbane Heat":"sun","Hobart Hurricanes":"spiral","Adelaide Strikers":"target","Southern Brave":"arrow","London Spirit":"tower","Trent Rockets":"rocket","Welsh Fire":"flame","Birmingham Phoenix":"bird","Northern Superchargers":"bolt","Sunrisers Leeds":"rise","Manchester Originals":"hex","Oval Invincibles":"loop","MI London":"bridge","Manchester Super Giants":"tall","Supernovas":"burst","Trailblazers":"arrow","Velocity":"fast"};
const crest = t => {
  if (FLAG[t]) return `<span class="crest flag" aria-hidden="true"><img src="flags/${FLAG[t]}.svg" alt=""></span>`;
  const [c, a, b, n] = kit(t), k = BADGE[t];
  return `<span class="crest badge" aria-hidden="true"><svg viewBox="0 0 48 48" style="color:${n}"><path d="M24 1.500l19 5v17q0 15-19 23-19-8-19-23v-17z" fill="${a}" stroke="${b === '#17181c' ? '#ffffffd9' : b}" stroke-width="2.500" stroke-linejoin="round"/><path d="M24 3v42.500q17.500-7.500 17.500-22V7.600z" fill="#0002"/>${k ? SYM[k] : `<text x="24" y="28" text-anchor="middle" font-family="Sora,Segoe UI,sans-serif" font-weight="700" font-size="${c.length > 2 ? 14 : 17}" fill="currentColor">${esc(c)}</text>`}</svg></span>`;
};
const jersey = (t, name, no) => { // back of a cricket shirt with name and number
  const [, a, b, n] = kit(t), last = String(name).split(' ').pop().toUpperCase(), fs = Math.min(25, 190 / Math.max(last.length, 1));
  return `<svg class="jersey" viewBox="0 0 260 270" aria-hidden="true"><path d="M88 14L30 38 4 112l42 18 14-28v168h140V102l14 28 42-18-26-74-58-24q-42 26-84 0z" fill="${a}"/><path d="M200 102l14 28 42-18-26-74-58-24q-8 5-16 8 40 90 26 248h18z" fill="#000" opacity=".16"/><path d="M4 112l42 18 4-9-43-18zM256 112l-42 18-4-9 43-18zM60 252h140v9H60z" fill="${b}"/><path d="M88 14q42 26 84 0l-6-3q-36 18-72 0z" fill="${b}"/><text x="130" y="88" text-anchor="middle" font-size="${fs}" fill="${n}">${esc(last)}</text>${no ? `<text x="130" y="196" text-anchor="middle" font-size="108" fill="${n}">${esc(no)}</text>` : `<path d="M130 112v76M112 128h36" stroke="${n}" stroke-width="0"/><circle cx="130" cy="150" r="34" fill="none" stroke="${n}" stroke-width="6"/><path d="M118 119q18 31 0 62M142 119q-18 31 0 62" fill="none" stroke="${n}" stroke-width="4" stroke-dasharray="5 5"/>`}</svg>`;
};
const pic = (p, t) => p?.bio?.img ? `<img class="jersey photo" src="photos/${esc(p.id)}.jpg" alt="" loading="lazy">` : jersey(t, p.name, shirtNo(p));
const shirtNo = p => (p?.bio?.shirt || '').match(/\d+/)?.[0] || '';

/* ---- leaderboards ---- */
const METRICS = {
  runs: ['Most runs', s => s.r, s => s.r], avg: ['Best batting average', s => dec(s.r, s.i - s.no), s => s.i - s.no ? s.r / (s.i - s.no) : -1, 'i'], sr: ['Best strike rate', s => dec(s.r * 100, s.b, 1), s => s.b ? s.r / s.b : -1, 'i'],
  hs: ['Highest score', hs, s => s.hs + s.hn / 2], hund: ['Most hundreds', s => s.c, s => s.c], six: ['Most sixes', s => s.s, s => s.s],
  wkts: ['Most wickets', s => s.w, s => s.w], bavg: ['Best bowling average', s => dec(s.br, s.w), s => s.w ? -s.br / s.w : -1e9, 'bi'], econ: ['Best economy', s => dec(s.br * 6, s.bb), s => s.bb ? -s.br / s.bb : -1e9, 'bi'], bb: ['Best bowling in an innings', best, s => s.bw * 1000 - s.bx],
};
const BOWL = ['wkts', 'bavg', 'econ', 'bb'];
function leaders(rows, metric, { y = '', t = '' } = {}) {
  const ti = t ? IX.teams.indexOf(t) : -1, by = new Map();
  for (const r of rows) {
    if ((y && r[2] !== +y) || (t && r[1] !== ti)) continue;
    let s = by.get(r[0]); if (!s) by.set(r[0], s = { p: r[0], t: r[1], m: 0, i: 0, no: 0, r: 0, b: 0, hs: -1, hn: 0, f: 0, s: 0, h: 0, c: 0, bi: 0, bb: 0, md: 0, br: 0, w: 0, bw: -1, bx: 0, fw: 0, fld: 0, ly: 0 });
    if (r[2] >= s.ly) { s.ly = r[2]; s.t = r[1]; }
    s.m += r[3]; s.i += r[4]; s.no += r[5]; s.r += r[6]; s.b += r[7]; s.f += r[10]; s.s += r[11]; s.h += r[12]; s.c += r[13]; s.bi += r[14]; s.bb += r[15]; s.md += r[16]; s.br += r[17]; s.w += r[18]; s.fw += r[21]; s.fld += r[22];
    if (r[4] && (r[8] > s.hs || (r[8] === s.hs && r[9]))) { s.hs = r[8]; s.hn = r[9]; }
    if (r[14] && (r[19] > s.bw || (r[19] === s.bw && r[20] < s.bx))) { s.bw = r[19]; s.bx = r[20]; }
  }
  const [, , val, q] = METRICS[metric], min = q ? (y ? 5 : 15) : 1, need = q || (BOWL.includes(metric) ? 'bi' : 'i');
  return [...by.values()].filter(s => s[need] >= min).sort((a, b) => val(b) - val(a) || a.m - b.m);
}
const rank = (list, val) => `<ol class="rank">${list.map(s => { const p = IX.players[s.p]; return `<li><span>${plink(p[0], p[1])} <span class="soft small">${esc(IX.teams[s.t])}</span></span><b>${val(s)}</b><u style="width:${100 * val(s) / val(list[0])}%"></u></li>`; }).join('')}</ol>`;

/* ---- home boxes ---- */
const ICON = {
  ground: 'M12 4c6 0 10 3.500 10 8s-4 8-10 8S2 16.500 2 12 6 4 12 4zm0 2.200c-4.600 0-7.800 2.500-7.800 5.800s3.200 5.800 7.800 5.800 7.800-2.500 7.800-5.800S16.600 6.200 12 6.200zM10.500 8.500h3v7h-3z',
  bars: 'M4 20h4V9H4zM10 20h4V4h-4zM16 20h4v-8h-4z', scales: 'M11 3h2v2l7 2 3 7a4 4 0 0 1-8 0l2.6-5.600L13 7v12h4v2H7v-2h4V7L6.400 8.400 9 14a4 4 0 0 1-8 0l3-7 7-2z', cup: 'M7 3h10v2h4v3a5 5 0 0 1-5 5l-3 2.500V18h4v3H7v-3h4v-2.500L8 13a5 5 0 0 1-5-5V5h4zM5 7v1a3 3 0 0 0 2 2.800V7zm12 0v3.800A3 3 0 0 0 19 8V7z',
  stumps: 'M5 6h3v15H5zM10.500 6h3v15h-3zM16 6h3v15h-3zM5 3h6v2H5zM13 3h6v2h-6z', bolt: 'M14 2L4 14h6l-2 8 11-13h-7z', glove: 'M6 11V6a1.500 1.500 0 0 1 3 0V4a1.500 1.500 0 0 1 3 0v0a1.500 1.500 0 0 1 3 0v2a1.500 1.500 0 0 1 3 0v8a7 7 0 0 1-7 7c-4 0-5.500-2-8-7a1.500 1.500 0 0 1 3-1z', shield: 'M12 2l8 3v7c0 5-4 8.500-8 10-4-1.500-8-5-8-10V5z',
  wrench: 'M21 7a6 6 0 0 1-8 6l-7.500 7.500a2 2 0 0 1-3-3L10 10a6 6 0 0 1 7-8l-3 3 1 4 4 1z', people: 'M8 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm8.500 0a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM1 20c0-5 3-7 7-7s7 2 7 7zm16 0c0-3-1-5-2.500-6.500 4-1 8.500 1 8.500 6.500z', find: 'M10 3a7 7 0 1 1 0 14 7 7 0 0 1 0-14zm0 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm6 8l6 6-2 2-6-6z', quiz: 'M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm-1 14v3h3v-3zM8 9h3c0-2 3-1.800 3 0 0 1.500-3 2-3 5h3c0-2 3-2.500 3-5 0-5-9-5.500-9 0z', ball: 'M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zM8 5q4 7 0 14l2 1q4-8 0-16z',
};
const ico = k => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[k]}"/></svg>`;
const OVAL = '<svg class="oval" viewBox="0 0 300 180" aria-hidden="true"><ellipse cx="150" cy="90" rx="146" ry="86" fill="#0a7a4a"/><ellipse cx="150" cy="90" rx="132" ry="74" fill="none" stroke="#fff" stroke-width="2"/><ellipse cx="150" cy="90" rx="70" ry="42" fill="#0c8c56" stroke="#fff" stroke-dasharray="5 5"/><path d="M142 62h16v56h-16z" fill="#d9b98a"/></svg>';
const DRAW = (() => { // drawn pictures shown before a player is chosen
  const box = x => `<svg viewBox="0 0 200 240">${x}</svg>`;
  const shirt = (c, d, t) => box(`<path d="M68 42L22 66 8 122l32 12 8-22v96h104v-96l8 22 32-12-14-56-46-24q-32 22-64 0z" fill="${c}"/><path d="M152 208V112l8 22 32-12-14-56-46-24q14 60 2 166z" fill="${d}"/><path d="M68 42q32 24 64 0l-8-5q-24 14-48 0z" fill="${t}"/><path d="M48 192h104v8H48zM11 111l33 12-4 11-32-12zM189 111l-33 12 4 11 32-12z" fill="${t}"/><text x="100" y="158" text-anchor="middle" font-family="Sora,Segoe UI,sans-serif" font-weight="700" font-size="76" fill="#fff">?</text>`);
  const ball = (x, y, r) => `<g transform="translate(${x} ${y}) scale(${r / 40})"><circle r="40" fill="#e23b4e"/><path d="M-14-37A40 40 0 1 0 37 14 48 48 0 0 1-14-37z" fill="#b8243a"/><path d="M-24-32Q10 0 24 32M-32-24Q0 10 12 38" fill="none" stroke="#fff" stroke-width="3" stroke-dasharray="5 5"/></g>`;
  const bat = box(`<g transform="rotate(28 100 120)"><path d="M92 14h16v66H92z" fill="#7c4dff"/><path d="M92 24h16v5H92zM92 38h16v5H92zM92 52h16v5H92z" fill="#b98aff"/><path d="M84 78q16-14 32 0l10 14v112q-26 24-52 0V92z" fill="#e9c58a"/><path d="M100 72q9 0 16 6l10 14v112q-12 12-26 12z" fill="#d3a862"/><path d="M80 118h40v26H80z" fill="#7c4dff"/></g>${ball(44, 66, 22)}`);
  const stumps = box(`<g fill="#e9c58a"><path d="M92 96h12v124H92zM122 96h12v124h-12zM152 96h12v124h-12z"/></g><path d="M100 96h4v124h-4zM130 96h4v124h-4zM160 96h4v124h-4z" fill="#d3a862"/><path d="M94 80l34-14 3 8-34 14zM132 72l34 10-3 8-34-10z" fill="#ffc72c"/><path d="M20 214h164v6H20z" fill="#7c4dff"/><path d="M6 60l26 22M4 88l20 14M26 44l22 20" stroke="#b98aff" stroke-width="5" stroke-linecap="round"/>${ball(66, 112, 30)}`);
  return { shirt: [shirt('#7c4dff', '#6236dc', '#ffc72c'), shirt('#e5409a', '#c12b7e', '#fff')], gear: [bat, stumps] };
})();
const gsum = g => Object.values(g[3]).reduce((t, f) => t + f.m, 0);
const TOOLS = [['#/grounds', 'ground', 'Ground stats', 'Scores and results at every ground'], ['#/compare', 'people', 'Player comparison', 'Enter two names, side by side'], ['#/duel', 'stumps', 'Batter vs Bowler', 'Head-to-head, ball by ball'], ['#/teams', 'bars', 'Team stats', 'Wins, losses, totals and top players'], ['#/leaders', 'find', 'Record finder', 'Rank players by format, year and team'], ['#/quiz', 'quiz', 'Stats quiz', 'Ten questions from the real numbers']];
const toolGrid = l => `<div class="tools">${l.map(([h, i, n, t]) => `<a href="${h}">${ico(i)}<b>${n}</b><small>${t}</small></a>`).join('')}</div>`;
const REC = { hs: 'Highest score', runs: 'Most runs', wk: 'Most wickets', bb: 'Best bowling', fast: 'Fastest hundred', six: 'Most sixes', ct: 'Most catches' }, RECF = ['ODI', 'T20I', 'Test', 'WPL', 'WBBL', 'Hundred'];
function standings(ms, f, y) { // [team, played, won, lost], most wins first
  const by = {};
  for (const m of ms) if (m[1] === f && (!y || m[2].startsWith(y))) for (const t of m[3]) { const r = by[t] ??= [t, 0, 0, 0]; r[1]++; if (m[8]) r[m[8] === t ? 2 : 3]++; }
  return Object.values(by).sort((p, q) => q[2] - p[2] || p[3] - q[3]);
}
const teamTable = (l, all) => table([['Team'], ...(all ? [['Played', 'x']] : []), ['Wins'], ['Losses'], ['Win %']], l.map(r => [`<a class="who" href="#/${all ? 'teams?t=' : 'teams?t='}${encodeURIComponent(r[0])}">${crest(r[0])}${esc(r[0])}</a>`, ...(all ? [r[1]] : []), r[2], r[3], dec(r[2] * 100, r[2] + r[3], 1) + (r[2] + r[3] ? '%' : '')]));

/* ---- shared banner of the three "vs" pages ---- */
const STADE = (() => { // drawn floodlit stadium
  const bank = r => `<g transform="rotate(${r})"><circle r="150" fill="url(#gl)"/>${[0, 1, 2, 3].map(j => [0, 1, 2, 3, 4].map(i => `<circle cx="${(i - 2) * 25}" cy="${(j - 1.5) * 23}" r="9" fill="#f3e6ff"/>`).join('')).join('')}</g>`;
  return `<svg class="stade" viewBox="0 0 1400 380" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><radialGradient id="gl"><stop offset="0" stop-color="#c79bff" stop-opacity=".95"/><stop offset="1" stop-color="#7a2df0" stop-opacity="0"/></radialGradient><linearGradient id="sk" x2="0" y2="1"><stop offset="0" stop-color="#1b0750"/><stop offset=".6" stop-color="#3d1296"/><stop offset="1" stop-color="#15063c"/></linearGradient><linearGradient id="bt" x2="0" y2="1"><stop offset="0" stop-color="#a24dff" stop-opacity="0"/><stop offset=".5" stop-color="#e3c4ff"/><stop offset="1" stop-color="#a24dff" stop-opacity="0"/></linearGradient></defs><path fill="url(#sk)" d="M0 0h1400v380H0z"/>${[0, 1, 2, 3, 4, 5, 6].map(i => `<path d="M-50 ${150 + i * 25}Q700 ${290 + i * 17} 1450 ${150 + i * 25}" fill="none" stroke="#a977ff" stroke-opacity="${.34 - i * .035}" stroke-width="${i % 2 ? 2 : 7}" stroke-dasharray="${i % 2 ? '3 9' : '46 7'}"/>`).join('')}<ellipse cx="700" cy="430" rx="800" ry="120" fill="#6a22d8" opacity=".5"/><circle cx="700" cy="215" r="190" fill="url(#gl)" opacity=".5"/><path class="bolt" d="M790 10L692 206l26 4-108 168 72-186-24-4z" fill="url(#bt)"/></svg>` + ['l', 'r'].map(k => `<svg class="bank ${k}" viewBox="-150 -110 300 260" aria-hidden="true">${bank(k === 'l' ? -8 : 8)}</svg>`).join('');
})();
const VSOPT = ms => { const n = {}; for (const m of ms) if (m[6]) n[m[6]] = (n[m[6]] || 0) + 1; return Object.entries(n).sort((x, z) => z[1] - x[1]).map(v => v[0]); };
function banner({ name, title, sub, tags, art, icon, F, E, Y, f, e, y }) {
  const sel = (id, n, all, l, v) => `<label><span>${n}:</span><select id="${id}">${options([...(all ? [['', all]] : []), ...l], v)}</select></label>`, fld = i => `<div class="bd"><span class="tag">${tags[i]}</span><div class="bn"><i aria-hidden="true">${icon[i] || pi(name === 'Team vs Team' ? 'shield' : 'one')}</i><div id="${'ab'[i]}"></div></div></div>`;
  return `<nav class="crumb" aria-label="You are here"><a href="#/">Home</a><span aria-hidden="true">&rsaquo;</span><b>${name}</b></nav><header class="bban">${STADE}<div class="bp" aria-hidden="true">${art[0]}</div><div class="bc"><h1>${title}</h1><p>${sub}</p><div class="bw">${fld(0)}<strong aria-hidden="true">VS</strong>${fld(1)}</div>
  <div class="bfil">${sel('f', 'Format', F[1], F[0].map(k => [k, L[k]]), f)}${sel('e', 'Tournament', 'All tournaments', E, e)}${sel('y', 'Year', 'All years', Y, y)}</div><button id="cmp-go">Compare</button><p id="cmp-msg" role="status"></p></div><div class="bp" aria-hidden="true">${art[1]}</div></header>`;
}
function bindBanner({ sel, names, tags, url, finds = [seek, seek], what = 'player', pop }) {
  const qs = () => Object.fromEntries(['f', 'e', 'y'].map(k => [k, $('#' + k).value]).filter(v => v[1])), to = (x, z) => { const h = url(x, z, new URLSearchParams(qs())); h === location.hash ? route(true) : go(h); };
  ['a', 'b'].forEach((k, i) => searchBox($('#' + k), 'cmp-' + k, tags[i], p => i ? to(sel[0], p[0]) : to(p[0], sel[1]), names[i] || '', false, finds[i], what, pop[i].filter(p => p && p[0] !== sel[i])));
  $('#cmp-go').onclick = () => {
    const r = ['a', 'b'].map((k, i) => { const v = $('#cmp-' + k).value.trim(); return !v ? '' : v === names[i] ? sel[i] : (finds[i](v, 40).find(p => p[1].toLowerCase() === v.toLowerCase()) || finds[i](v, 1)[0])?.[0]; }), w = tags.map(t => t.toLowerCase());
    if (r[0] && r[0] === r[1]) $('#cmp-msg').textContent = 'Please choose two different names.'; else if (r[0] && r[1]) to(r[0], r[1]); else $('#cmp-msg').textContent = `Please enter ${r[0] ? 'the ' + w[1] : r[1] ? 'the ' + w[0] : 'both names'}.`;
  };
  if (sel[0] && sel[1]) for (const k of ['f', 'e', 'y']) $('#' + k).onchange = () => { history.replaceState(null, '', url(sel[0], sel[1], new URLSearchParams(qs()))); route(true); };
  else if (sel[0] || sel[1]) setTimeout(() => $(sel[0] ? '#cmp-b' : '#cmp-a')?.focus({ preventScroll: true }));
}
const credits = l => { const c = l.filter(p => p?.bio?.img); return c.length ? `<p class="soft small">Photos: ${c.map(p => `${esc(p.name)}, <a href="${esc(p.bio.img.src)}" target="_blank" rel="noopener">${esc(p.bio.img.by)}, ${esc(p.bio.img.lic)}</a>`).join('; ')}. Cropped.</p>` : ''; };
// free photos shown before anything is entered
const PRE = { gear: ['pre1', 'pre2'].map(n => `<img src="${n}.jpg" alt="">`), team: '<img src="pret.jpg" alt="">' };
const PREC = { gear: `<p class="soft small">Photos: helmet, gloves and bat. <a href="https://commons.wikimedia.org/wiki/File:Cricket_helmet_and_gloves_at_Buckhurst_Hill_Cricket_Club,_Essex.jpg" target="_blank" rel="noopener">Acabashi, CC BY-SA 4.0</a> and <a href="https://commons.wikimedia.org/wiki/File:High_Beach_CC_v_Woodford_Wells_CC_at_High_Beach,_Essex,_England_49.jpg" target="_blank" rel="noopener">Acabashi, CC BY-SA 4.0</a>. Cropped.</p>`, team: `<p class="soft small">Photo: two league teams shaking hands after a match. <a href="https://commons.wikimedia.org/wiki/File:2017%E2%80%9318_WBBL_HH_v_PS_18-01-21_aftermath_(04).jpg" target="_blank" rel="noopener">Bahnfrend, CC BY-SA 4.0</a>. Cropped.</p>` };
const FAV = { bat: ['Smriti Mandhana', 'Harmanpreet Kaur', 'Jemimah Rodrigues', 'Shafali Verma', 'Ellyse Perry', 'Beth Mooney', 'Laura Wolvaardt', 'Nat Sciver-Brunt'], bowl: ['Sophie Ecclestone', 'Deepti Sharma', 'Megan Schutt', 'Ashleigh Gardner', 'Renuka Singh', 'Marizanne Kapp', 'Shabnim Ismail', 'Alana King'] };
const artP = (p, d) => p ? (p.bio?.img ? `<img src="photos/${esc(p.id)}.jpg" alt="">` : pic(p, p.nat || p.clubs[0] || '')) : d, iconP = p => p ? pic(p, p.nat || p.clubs[0] || '') : '';

/* ---- Player vs Player dashboard ---- */
const PI = { bars: 'M4 20v-7h4v7zM10 20V8h4v12zM16 20V4h4v16z', ball: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM7 5q5 7 0 14M17 5q-5 7 0 14', bulb: 'M9 17a6 6 0 1 1 6 0v2H9zM10 22h4', cup: 'M7 4h10v5a5 5 0 0 1-10 0zM7 6H3q0 5 5 5M17 6h4q0 5-5 5M12 14v5M8 20h8', bolt: 'M13 2L5 14h6l-1 8 8-12h-6z', two: 'M8 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM16 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM2 20q0-7 6-7t6 7M14 14q8-2 8 6', one: 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21q0-8 8-8t8 8', shield: 'M12 2l8 3v7q0 6-8 10-8-4-8-10V5z', ground: 'M2 12a10 6 0 1 0 20 0 10 6 0 1 0-20 0M10 10h4v4h-4z', stumps: 'M7 6v15M12 6v15M17 6v15M5 5h14' };
const pi = k => `<svg class="pi" viewBox="0 0 24 24" aria-hidden="true"><path d="${PI[k]}"/></svg>`;
const trend = (Y, l, names, word) => { // two lines over the years; a year without a match leaves a gap
  const top = Math.max(1, ...l.flat().filter(v => v !== null)), step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find(v => v * 4 >= top) || Math.ceil(top / 4), mx = step * 4;
  const X = i => Y.length > 1 ? 44 + i * 296 / (Y.length - 1) : 192, V = v => 184 - v * 160 / mx;
  const line = (d, k) => { let p = '', pen = 0; d.forEach((v, i) => { if (v === null) pen = 0; else { p += (pen ? 'L' : 'M') + X(i).toFixed(1) + ' ' + V(v).toFixed(1); pen = 1; } }); return `<path class="ln s${k}" d="${p}"/>` + d.map((v, i) => v === null ? '' : `<circle class="pt s${k}" cx="${X(i)}" cy="${V(v)}" r="4.500"><title>${esc(names[k])}, ${Y[i]}: ${v} ${word}</title></circle>`).join(''); };
  return `<p class="lg"><span class="s0">${esc(names[0])}</span><span class="s1">${esc(names[1])}</span></p><svg class="chart" viewBox="0 0 360 214" role="img" aria-label="${esc(names.map((n, k) => n + ': ' + Y.map((y, i) => l[k][i] === null ? '' : y + ' ' + l[k][i]).filter(Boolean).join(', ')).join('. '))}">${[0, 1, 2, 3, 4].map(i => `<path class="gr" d="M34 ${V(i * step)}H350"/><text x="28" y="${V(i * step) + 4}" text-anchor="end">${i * step}</text>`).join('')}${Y.map((y, i) => `<text x="${X(i)}" y="206" text-anchor="middle">${y}</text>`).join('')}${line(l[1], 1)}${line(l[0], 0)}</svg>`;
};
function dashboard(P, f, has, S, C, flt, ban) {
  const nm = P.map(p => p.name), X = P.map(p => p.x.filter(g => g[2] === f && flt(g))), last = nm.map(n => n.split(' ').pop()), sh = last[0] === last[1] ? nm : last;
  const mark = v => v.some(z => z === null || Number.isNaN(z)) || v[0] === v[1] ? -1 : v[0] > v[1] ? 0 : 1, full = S.map((s, i) => C[i][0] > s.m), n0 = n => n.toLocaleString('en-IN');
  const big = k => S.map((s, i) => full[i] ? C[i][k] : [s.m, s.r, s.w][k]), num = (v, d) => v === null || !Number.isFinite(v) ? '-' : v.toFixed(d);
  const avg = S.map(s => s.i - s.no ? s.r / (s.i - s.no) : null), sr = S.map(s => s.b ? s.r * 100 / s.b : null), eco = S.map(s => s.bb ? s.br * 6 / s.bb : null), ba = S.map(s => s.w ? s.br / s.w : null);
  const key = [['two', 'Matches', big(0).map(n0), [0, 0]], ['bars', 'Runs', big(1).map(n0), big(1)], ['bars', 'Batting average', avg.map(v => num(v, 2)), avg], ['bolt', 'Strike rate', sr.map(v => num(v, 2)), sr], ['cup', 'Hundreds', S.map(s => s.c), S.map(s => s.c)], ['shield', 'Fifties', S.map(s => s.h), S.map(s => s.h)], ['cup', 'Highest score', S.map(hs), S.map(s => s.hs + s.hn / 2)], ['ball', 'Wickets', big(2).map(n0), big(2)], ['stumps', 'Best bowling', S.map(best), S.map(s => s.bw < 0 ? null : s.bw * 1000 - s.bx)]];
  const Y = [...new Set(X.flat().map(g => g[1].slice(0, 4)))].sort().slice(-7), by = k => X.map(x => Y.map(y => { const l = x.filter(g => g[1].startsWith(y)); return l.length ? sum(l)[k] : null; })), R = by('r'), K = by('w');
  const M = new Map(X[1].map(g => [g[0], g])), met = X[0].filter(g => M.has(g[0]) && M.get(g[0])[4] !== g[4]), w0 = met.filter(g => g[9] === 1 || g[9] === true).length, w1 = met.filter(g => { const z = M.get(g[0])[9]; return z === 1 || z === true; }).length;
  const tips = [], say = (v, t) => { const i = mark(v); if (i >= 0) tips.push(t(i, 1 - i)); };
  say(avg, (i, j) => `${nm[i]} has the higher batting average (${num(avg[i], 2)} to ${num(avg[j], 2)}).`);
  say(sr, (i, j) => `${nm[i]} scores faster, with a strike rate of ${num(sr[i], 1)} to ${num(sr[j], 1)}.`);
  say(big(2), (i, j) => `${nm[i]} has taken more wickets (${n0(big(2)[i])} to ${n0(big(2)[j])}).`);
  say(S.map(s => s.c), (i, j) => `${nm[i]} has more hundreds (${S[i].c} to ${S[j].c}).`);
  if (tips.length < 4) say(big(1), (i, j) => `${nm[i]} has more runs (${n0(big(1)[i])} to ${n0(big(1)[j])}).`);
  const ring = (k, i) => { const x = P[i].x.filter(g => g[2] === k && g[9] !== null && flt(g)), w = x.filter(g => g[9]).length, p = x.length ? Math.round(w * 100 / x.length) : null; return `<div><svg viewBox="0 0 100 100" role="img" aria-label="${esc(nm[i])} won ${w} of ${x.length} matches"><circle cx="50" cy="50" r="42"/><circle class="s${i}" cx="50" cy="50" r="42" pathLength="100" stroke-dasharray="${p || 0} 100" transform="rotate(-90 50 50)"/><text x="50" y="57" text-anchor="middle">${p === null ? '-' : p + '%'}</text></svg><b>${esc(sh[i])}</b><small>won ${w} of ${x.length}</small></div>`; };
  const who = i => `<div class="pw${i}"><a href="#/player/${esc(P[i].id)}">${pic(P[i], P[i].nat || P[i].clubs[0] || '')}</a><div><h2>${esc(nm[i])}</h2><p class="nat">${crest(P[i].nat || P[i].clubs[0] || '')}${esc(P[i].nat || P[i].clubs[0] || '')}</p>${P[i].bio?.role ? `<p><span class="role">${esc(P[i].bio.role)}</span></p>` : ''}</div></div>`;
  const box = (c, i, t, x) => `<section class="pbox ${c}"><h2>${pi(i)}${t}</h2>${x}</section>`;
  return { ring, html: `<div class="pv"><div class="pmain">${ban}
    <div class="pbox pwho"><div class="tabs" id="pf" role="group" aria-label="Format">${has.map(k => `<button aria-pressed="${k === f}" data-f="${k}">${L[k]}</button>`).join('')}</div>${who(0)}<strong aria-hidden="true">VS</strong>${who(1)}</div>
    <div class="prow">${box('pr', 'bars', 'Runs each year', trend(Y, R, sh, 'runs'))}
    ${box('pk', 'bars', 'Key statistics', `<table><thead class="vh"><tr><th>${esc(nm[0])}</th><th>Figure</th><th>${esc(nm[1])}</th></tr></thead><tbody>${key.map(([i, n, v, c]) => { const w = mark(c); return `<tr><td class="${w === 0 ? 'best' : ''}">${v[0]}</td><th scope="row">${pi(i)}${n}</th><td class="${w === 1 ? 'best' : ''}">${v[1]}</td></tr>`; }).join('')}</tbody></table>`)}
    ${box('pw', 'ball', 'Wickets each year', K.flat().some(v => v) ? trend(Y, K, sh, 'wickets') : `<p>Neither player has taken a wicket in ${L[f]} since ${Y[0]}.</p>`)}</div>
    <div class="prow four">${box('', 'bulb', 'What stands out', tips.length ? `<ul class="tips">${tips.slice(0, 4).map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : '<p>Not enough figures to compare.</p>')}
    ${box('pp', 'bars', 'Win rate by format', `<div class="tabs" id="wf" role="group" aria-label="Win rate format">${has.map(k => `<button aria-pressed="${k === f}" data-w="${k}">${L[k]}</button>`).join('')}</div><div class="rings" id="rg">${ring(f, 0)}${ring(f, 1)}</div>`)}
    ${box('ph', 'cup', 'When they met', met.length ? `<p class="met">${L[f]} matches on opposite sides<b>${met.length}</b></p><dl><div class="s0"><dt>${esc(sh[0])}'s team won</dt><dd>${w0}</dd></div><div class="s1"><dt>${esc(sh[1])}'s team won</dt><dd>${w1}</dd></div><div><dt>${f === 'Test' ? 'Drawn' : 'No result'}</dt><dd>${met.length - w0 - w1}</dd></div></dl>` : `<p>They have not played against each other in ${L[f]}.</p>`)}
    ${box('pq', 'bolt', 'Quick links', `${P.map(p => `<a href="#/player/${esc(p.id)}">${esc(p.name)} profile</a>`).join('')}<a href="#/duel/${esc(P[0].id)}/${esc(P[1].id)}">${esc(sh[0])} batting to ${esc(sh[1])}</a><a href="#/duel/${esc(P[1].id)}/${esc(P[0].id)}">${esc(sh[1])} batting to ${esc(sh[0])}</a><a href="#/compare">New comparison</a>`)}</div>
    <p class="soft small">The better figure is in bold. Yearly charts, win rates and meetings count matches with ball-by-ball records only.</p>` };
}

/* ---- Team vs Team dashboard ---- */
async function teamDash({ T, F, f, Y, y, e, x, x0, h0, side }) {
  const won = (l, t) => l.filter(m => m[8] === t).length, none = l => l.filter(m => !m[8]).length, W = T.map(t => won(x, t)), D = none(x), dec1 = W[0] + W[1], pc = n => dec1 ? n * 100 / dec1 : null, dn = f === 'Test' ? 'Drawn or tied' : 'No result or tied';
  const years = h0.map(h => Object.entries(h.y).filter(([k]) => (!y || k.startsWith(y)) && (!e || k.slice(5) === e)).map(v => v[1])), add = (l, k, n) => l.reduce((t, r) => t.map((v, i) => v + r[k][i]), Array(n).fill(0));
  const bat = years.map(l => add(l, 'bat', 8)), bowl = years.map(l => { const t = add(l, 'bowl', 7), b = l.map(r => r.bowl).filter(r => r[3] >= 0).sort((p, z) => z[3] - p[3] || p[4] - z[4])[0]; t.best = b ? b[3] + '/' + b[4] : '-'; t.bv = b ? b[3] * 1000 - b[4] : null; return t; }), field = years.map(l => add(l, 'field', 3));
  const people = years.map(l => { const o = {}; for (const r of l) for (const [p, v] of Object.entries(r.p)) o[p] = o[p] ? o[p].map((n, i) => n + v[i]) : v; return Object.entries(o); }), top = (i, k) => people[i].filter(r => r[1][k]).sort((p, z) => z[1][k] - p[1][k] || p[1][k + 1] - z[1][k + 1]).slice(0, 5);
  const own = t => x.flatMap(m => m[4].filter(c => c[0] === t).map(c => [c, m])), hi = T.map(t => own(t).reduce((p, c) => !p || c[0][1] > p[0][1] ? c : p, null)), lo = T.map(t => own(t).filter(c => c[0][2] >= 10).reduce((p, c) => !p || c[0][1] < p[0][1] ? c : p, null));
  const mean = l => l.length ? Math.round(l.reduce((n, v) => n + v, 0) / l.length) : null, at = (t, i) => mean(x.filter(m => m[8] && m[4][i]?.[0] === t).map(m => m[4][i][1])), first = T.map(t => x.filter(m => m[8] === t && m[4][0]?.[0] === t).length), chase = W.map((n, i) => n - first[i]);
  const mark = (v, low) => v.some(z => z === null || !Number.isFinite(z)) || v[0] === v[1] ? -1 : (v[0] > v[1]) === !low ? 0 : 1, full = T.map(t => t + side), short = T.map(t => side ? t : kit(t)[0]);
  const box = (c, i, t, h) => `<section class="pbox ${c}"><h2>${pi(i)}${t}</h2>${h}</section>`, name = i => `<span class="who">${crest(T[i])}${esc(T[i])}</span>`;
  const grid = cols => { const w = cols.map(c => mark(c[2] || [0, 0], c[3])); return `<div class="scroll"><table class="tg"><thead><tr><th>Team</th>${cols.map(c => `<th>${c[0]}</th>`).join('')}</tr></thead><tbody>${[0, 1].map(i => `<tr><th scope="row">${name(i)}</th>${cols.map((c, k) => `<td class="${w[k] === i ? 'best' : ''}">${c[1][i]}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`; };
  const n0 = v => v.map(n => n === null ? '-' : n.toLocaleString('en-IN')), q = (l, p, z, m = 1) => l.map(t => t[z] ? t[p] * m / t[z] : null), d2 = v => v.map(n => n === null ? '-' : n.toFixed(2));
  const ba = q(bat, 0, 2), sr = q(bat, 0, 1, 100), wa = q(bowl, 1, 2), ec = q(bowl, 1, 0, 6), c = (l, k) => l.map(t => t[k]);
  const bats = [['Runs', n0(c(bat, 0)), c(bat, 0)], ['Average', d2(ba), ba], ['Strike rate', d2(sr), sr], ['100s', c(bat, 5), c(bat, 5)], ['50s', c(bat, 6), c(bat, 6)]], balls = [['Wickets', n0(c(bowl, 2)), c(bowl, 2)], ['Average', d2(wa), wa, 1], ['Economy', d2(ec), ec, 1], ['Best', bowl.map(t => t.best), bowl.map(t => t.bv)]];
  const avs = [0, 1].map(k => T.map(t => at(t, k))), tot = v => v ? `<a href="#/match/${esc(v[1][0])}">${total(v[0][1], v[0][2], v[0][4])}</a><small>${day(v[1][2])}</small>` : '-', totals = l => l.map((v, i) => `<div class="tl">${name(i)}<b>${tot(v)}</b></div>`).join('');
  const pl = p => IX.players.find(z => z[0] === p)?.[1] || 'Player', best1 = await Promise.all([0, 2].map(k => Promise.all([0, 1].map(async i => { const r = top(i, k)[0]; return r ? [await load('p/' + r[0]), r[1][k], r[1][k + 1]] : null; }))));
  const faces = (l, w) => l.some(Boolean) ? `<div class="faces">${l.map((r, i) => r ? `<a href="#/player/${esc(r[0].id)}">${pic(r[0], T[i])}<b>${esc(r[0].name)}</b><small>${esc(T[i])}</small><span>${r[1].toLocaleString('en-IN')} ${w}</span></a>` : '<p>None yet</p>').join('<i>VS</i>')}</div>` : `<p>No ${w} recorded.</p>`;
  const rank = (i, k, w) => { const l = top(i, k); return `<section><h3 class="who">${crest(T[i])}${esc(T[i])}</h3>${l.length ? `<ol class="rank">${l.map(([p, v]) => `<li><span>${plink(p, pl(p))}<small>${v[k + 1]} ${v[k + 1] === 1 ? 'match' : 'matches'}</small></span><b>${v[k].toLocaleString('en-IN')}</b><u style="width:${100 * v[k] / l[0][1][k]}%"></u></li>`).join('')}</ol>` : `<p>No ${w} recorded.</p>`}</section>`; };
  const ty = [...Y].sort().slice(-8), tr = T.map(t => ty.map(k => mean(x0.filter(m => m[1] === f && m[2].startsWith(k) && (!e || m[6] === e)).flatMap(m => m[4].filter(z => z[0] === t && (f !== 'Test' || z[2] >= 10)).map(z => z[1])))));
  const tips = [], say = (v, t, low) => { const i = mark(v, low); if (i >= 0) tips.push(t(i, 1 - i)); };
  if (dec1) W[0] === W[1] ? tips.push(`They are level, with ${W[0]} ${W[0] === 1 ? 'win' : 'wins'} each.`) : say(W, (i, j) => `${T[i]} lead by ${W[i]} ${W[i] === 1 ? 'win' : 'wins'} to ${W[j]}.`);
  const run = []; for (const m of x) { if (!m[8] || (run[0] && run[0] !== m[8])) break; run.push(m[8]); } if (run.length > 1) tips.push(`${run[0]} won the last ${run.length} matches.`);
  say(avs[0], (i, j) => `Batting first, ${T[i]} average ${avs[0][i]} and ${T[j]} average ${avs[0][j]}.`); say(ec, (i, j) => `${T[i]} concede fewer runs an over (${ec[i].toFixed(2)} to ${ec[j].toFixed(2)}).`, 1);
  const V = {}; for (const m of x) { const g = h0[0].v[m[0]] || 'Ground not recorded'; (V[g] ??= []).push(m); }
  const hd = n => [[n], ['Matches'], [esc(T[0])], [esc(T[1])], [dn, 'x']], tl = l => [l.length, won(l, T[0]), won(l, T[1]), none(l)], bars = [['Batting first', first], ['Batting second', chase]];
  const tabs = [['o', 'bars', 'Overview'], ['b', 'stumps', 'Batting'], ['w', 'ball', 'Bowling'], ['f', 'two', 'Fielding'], ['v', 'ground', 'Grounds'], ['y', 'cup', 'Year by year']];
  return `<div class="pmain tv" style="--p0:#a873ff;--p1:#ffc72c"><!--ban-->
  <div class="prow">${box('', 'two', 'Head to head', `<dl class="h4"><div><dt>Matches</dt><dd>${x.length}</dd></div>${T.map((t, i) => `<div>${crest(t)}<dt>${esc(short[i])} won</dt><dd>${W[i]}</dd></div>`).join('')}<div><dt>${dn}</dt><dd>${D}</dd></div></dl>`)}
  ${box('', 'cup', 'Win percentage', dec1 ? `<div class="wp">${W.map((n, i) => `<div><b>${pc(n).toFixed(1)}%</b><u class="s${i}" style="height:${Math.max(2, pc(n) * 1.1)}px"></u><span>${esc(T[i])}</span></div>`).join('')}</div>` : '<p>No match has had a winner yet.</p>')}
  ${box('', 'bars', 'How they win', `<p class="lg"><span class="s0">${esc(T[0])}</span><span class="s1">${esc(T[1])}</span></p>${bars.map(([n, v]) => { const s = v[0] + v[1]; return `<p class="hw">${n}</p><div class="sb" role="img" aria-label="${n}: ${esc(T[0])} ${v[0]} wins, ${esc(T[1])} ${v[1]} wins">${s ? v.map((k, i) => k ? `<i class="s${i}" style="flex:${k}">${k}</i>` : '').join('') : '<i>No wins</i>'}</div>`; }).join('')}<p class="small soft">Number of wins when batting first and when chasing.</p>`)}</div>
  <div class="vt" id="vt" role="group" aria-label="Choose figures">${tabs.map(([k, i, n], z) => `<button data-v="${k}" aria-pressed="${!z}">${pi(i)}${n}</button>`).join('')}</div>
  <div data-s="o"><div class="prow">${box('', 'stumps', 'Batting comparison', grid(bats))}${box('', 'ball', 'Bowling comparison', grid(balls))}${box('', 'bars', 'Average total each year', ty.length ? trend(ty, tr, T, 'runs') : '')}</div>
    <div class="prow five">${box('', 'cup', 'Highest totals', totals(hi))}${box('', 'shield', 'Lowest totals', totals(lo))}${box('', 'one', 'Top run scorers', faces(best1[0], 'runs'))}${box('', 'ball', 'Top wicket takers', faces(best1[1], 'wickets'))}${box('', 'bulb', 'What stands out', tips.length ? `<ul class="tips">${tips.slice(0, 4).map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : '<p>Not enough results yet.</p>')}</div></div>
  <div data-s="b" hidden class="pbox">${grid([...bats, ['Fours', n0(c(bat, 3)), c(bat, 3)], ['Sixes', n0(c(bat, 4)), c(bat, 4)], ['Ducks', c(bat, 7), c(bat, 7), 1], ['Average batting first', n0(avs[0]), avs[0]], ['Average batting second', n0(avs[1]), avs[1]]])}<h2>Most runs</h2><div class="two">${rank(0, 0, 'runs')}${rank(1, 0, 'runs')}</div></div>
  <div data-s="w" hidden class="pbox">${grid([...balls, ['5 wickets', c(bowl, 5), c(bowl, 5)], ['Maidens', c(bowl, 6), c(bowl, 6)]])}<h2>Most wickets</h2><div class="two">${rank(0, 2, 'wickets')}${rank(1, 2, 'wickets')}</div></div>
  <div data-s="f" hidden class="pbox">${grid([['Catches', c(field, 0), c(field, 0)], ['Stumpings', c(field, 1), c(field, 1)], ['Run outs', c(field, 2), c(field, 2)]])}</div>
  <div data-s="v" hidden class="pbox">${table(hd('Ground'), Object.entries(V).sort((p, z) => z[1].length - p[1].length).map(([g, l]) => [esc(g), ...tl(l)]))}</div>
  <div data-s="y" hidden class="pbox">${table(hd('Year'), (y ? [y] : Y).filter(k => x.some(m => m[2].startsWith(k))).map(k => [k, ...tl(x.filter(m => m[2].startsWith(k)))]))}${F.length > 1 ? `<h2>All formats</h2>${table(hd('Format'), F.map(k => [L[k], ...tl(x0.filter(m => m[1] === k))]))}` : ''}</div>
  <h2 style="margin-top:28px">Latest matches</h2><div class="games">${x.slice(0, 6).map(game).join('')}</div>
  <p class="soft small" style="margin-top:18px">Better figures are in bold. Win percentage leaves out matches without a winner. Counted from matches with ball-by-ball records since ${Y[Y.length - 1]}, so some older matches are missing.</p>${credits(best1.flat().filter(Boolean).map(r => r[0]).filter((p, i, l) => l.findIndex(z => z.id === p.id) === i))}</div>`;
}

/* ---- pages ---- */
const pages = {
  async '' () {
    main.innerHTML = `<section class="hub"><div><h1>Women's Cricket<em>Stats Hub</em></h1><p>Explore player statistics, compare stars, and discover records in women's cricket.</p></div><p class="script" aria-hidden="true">Dream.<br>Compare.<br>Discover.</p><small id="cred"></small></section>
    <div class="boxes">
      <section class="box w4 pstat"><a href="#/stats"><b>Player statistics</b><small>Matches, runs, wickets and averages of any player</small></a><p>Jemimah Rodrigues, WBBL 2021. Photo: <a href="https://commons.wikimedia.org/wiki/File:2021%E2%80%9322_WBBL_AS_v_MR_21-10-31_Rodrigues_(04).jpg" target="_blank" rel="noopener">Bahnfrend, CC BY-SA 4.0</a>, cropped</p></section>
      <section class="box w4 pstat vsbox"><i class="va"></i><i class="vb"></i><strong aria-hidden="true">VS</strong><a href="#/compare"><b>Player vs Player</b><small>Enter two names and compare them side by side</small></a><p>Harmanpreet Kaur and Ellyse Perry. Photos: Bahnfrend, CC BY-SA 4.0 (<a href="https://commons.wikimedia.org/wiki/File:2016%E2%80%9317_WBBL_ST_v_PS_17-01-21_Kaur_(03).jpg" target="_blank" rel="noopener">1</a>, <a href="https://commons.wikimedia.org/wiki/File:2017%E2%80%9318_WBBL_PS_v_SS_17-12-30_Perry_(01).jpg" target="_blank" rel="noopener">2</a>), cropped</p></section>
      <section class="box w4 pstat bvb"><a href="#/duel"><b>Batter vs Bowler</b><small>Enter a batter and a bowler to see their head-to-head</small></a><p>Umesha Thimashini facing Ellyse Perry, 2020. Photo: <a href="https://commons.wikimedia.org/wiki/File:2020_ICC_W_T20_WC_A_v_SL_02-24_Thimashini_(01).jpg" target="_blank" rel="noopener">Bahnfrend, CC BY-SA 4.0</a>, cropped</p></section>
      <section class="box w4 pstat tcard"><a href="#/teams"><b>Team statistics</b><small>Wins, losses, totals and top players of any team</small></a><p>Australia, T20 World Cup winners 2020. Photo: <a href="https://commons.wikimedia.org/wiki/File:2020_ICC_Women%27s_T20_World_Cup_champions.jpg" target="_blank" rel="noopener">Storm machine, CC BY-SA 4.0</a>, cropped</p></section>
      <section class="box w4 pstat tvcard"><div class="tvart" aria-hidden="true"><i style="background-image:url(flags/in.svg)"></i><i style="background-image:url(flags/au.svg)"></i><strong>VS</strong><span>${['Mumbai Indians', 'Royal Challengers Bengaluru', 'Perth Scorchers', 'Sydney Sixers', 'Southern Brave', 'Trent Rockets'].map(crest).join('')}</span></div><a href="#/versus"><b>Team vs Team</b><small>Countries, WPL, WBBL and The Hundred: enter two teams and see who is ahead</small></a></section>
      <section class="box w4 pstat gcard"><a href="#/grounds"><b>Ground stats</b><small>Innings averages, batting first or second, spin and pace wickets at any ground</small></a><p>Kotambi Stadium, Vadodara. Photo: <a href="https://commons.wikimedia.org/wiki/File:Kotambistadium.jpg" target="_blank" rel="noopener">Mainaksinghabarma, CC0</a></p></section>
    </div>`;
    if (window.HERO) $('#cred').innerHTML = `${esc(HERO.who)}. Photo: <a href="${esc(HERO.src)}">${esc(HERO.by)}, ${esc(HERO.lic)}</a>`;

    return "Women's cricket stats";
  },

  async stats([id]) {
    const p = id ? await load('p/' + id) : null, n0 = n => n.toLocaleString('en-IN');
    let body = `<h2 style="margin-top:34px">Popular players</h2><div class="tabs">${['Smriti Mandhana', 'Harmanpreet Kaur', 'Jemimah Rodrigues', 'Deepti Sharma', 'Shafali Verma', 'Richa Ghosh', 'Ellyse Perry', 'Nat Sciver-Brunt'].map(byName).filter(Boolean).map(x => `<a class="btn" href="#/stats/${x[0]}">${esc(x[1])}</a>`).join('')}</div><p><a href="#/leaders">See the rankings of all players</a></p>`;
    if (p) {
      const has = FORMATS.filter(f => p.car[f] || p.x.some(g => g[2] === f)), R = has.map(f => [f, whole(p, f), p.car[f] || [0, 0, 0]]);
      const C = R.map(([f, s, c]) => [f, s, c[0] ? c : [s.m, s.r, s.w]]), all = C.reduce((t, [, , c]) => t.map((v, i) => v + c[i]), [0, 0, 0]), bowl = R.filter(([, s]) => s.bi), bat = R.filter(([, s]) => s.i);
      body = `<div class="pcard">${pic(p, p.nat || p.clubs[0] || '')}<div><h2>${esc(p.name)}</h2><p class="soft">${esc(p.nat || p.clubs[0] || '')}</p><dl class="nums"><div><dt>Matches</dt><dd>${n0(all[0])}</dd></div><div><dt>Runs</dt><dd>${n0(all[1])}</dd></div><div><dt>Wickets</dt><dd>${n0(all[2])}</dd></div></dl><p><a class="btn" href="#/player/${esc(p.id)}">Biography and full details</a> <a class="btn" href="#/compare/${esc(p.id)}">Compare</a></p></div></div>
      <h2>Career</h2>${table([['Format'], ['Matches'], ['Runs'], ['Wickets']], C.map(([f, , c]) => [L[f], n0(c[0]), n0(c[1]), n0(c[2])]))}
      ${bat.length ? `<h2>Batting</h2>${table([['Format'], ['Inns', 'x'], ['Average'], ['Strike rate'], ['Highest'], ['100s'], ['50s'], ['4s', 'x'], ['6s', 'x']], bat.map(([f, s]) => [L[f], s.i, dec(s.r, s.i - s.no), dec(s.r * 100, s.b, 1), hs(s), s.c, s.h, s.f ?? '-', s.s ?? '-']))}` : ''}
      ${bowl.length ? `<h2>Bowling</h2>${table([['Format'], ['Wickets', 'x'], ['Average'], ['Economy'], ['Best'], ['5 wkts']], bowl.map(([f, s]) => [L[f], s.w, dec(s.br, s.w), dec(s.br * 6, s.bb), best(s), s.fw]))}` : ''}
      ${C.some(([, s, c]) => c[0] > s.m) ? '<p class="soft small">Batting and bowling details count only matches with ball-by-ball records, so they can differ a little from her full career.</p>' : ''}${p.off ? `<p class="soft small">Career figures from <a href="https://www.espncricinfo.com" target="_blank" rel="noopener">ESPNcricinfo</a>, read on ${day(p.off.d)}, plus any later matches.</p>` : ''}`;
    }
    main.innerHTML = `<section class="band"><h1>Player stats</h1><p class="soft">Type a player's name to see her statistics.</p><div class="mid" style="max-width:720px;margin:18px 0 28px"><div id="s"></div></div>${body}</section>`;
    searchBox($('#s'), 'st-q', 'Player name', x => go('#/stats/' + x[0]), p?.name, true);
    if (!p) setTimeout(() => $('#st-q')?.focus());
    return p ? p.name + ' stats' : 'Player stats';
  },

  async records(_, q) {
    const f = RECF.includes(q.get('f')) ? q.get('f') : 'ODI', k = REC[q.get('s')] ? q.get('s') : 'hs', D = (await load('records'))[f];
    main.innerHTML = `<section class="band"><h1>Records</h1><div class="tabs" style="margin:20px 0 10px" role="group" aria-label="Format">${RECF.map(x => `<button data-f="${x}" aria-pressed="${x === f}">${L[x]}</button>`).join('')}</div><div class="tabs" role="group" aria-label="Record">${Object.entries(REC).map(([x, n]) => `<button data-s="${x}" aria-pressed="${x === k}">${n}</button>`).join('')}</div>
    <h2>${REC[k]}, ${L[f]}</h2>${(D[k] || []).length ? table([['#'], ['Player', 'l'], [REC[k].replace(/^(Most|Fastest|Highest|Best) /, '').replace(/^./, c => c.toUpperCase())], ['', 'x']], D[k].map((r, i) => [i + 1, `${r[0] ? plink(r[0], r[1]) : esc(r[1])}<small>${esc(r[2])}</small>`, `<b>${typeof r[3] === 'number' ? r[3].toLocaleString('en-IN') : r[3]}</b>`, r[5] ? `<a href="#/match/${esc(r[5])}">${esc(r[4])}</a>` : esc(r[4])])) : '<p>No hundred has been recorded in this competition yet.</p>'}
    <p class="soft small">${D[k + '_d'] !== undefined ? 'Published record list' + (D[k + '_d'] ? ', last checked ' + esc(D[k + '_d']) : '') + '.' + (k === 'ct' ? ' Catches by wicketkeepers are not included.' : '') : 'Counted from matches with ball-by-ball records, so some older records can be missing.' + (k === 'ct' ? ' Catches by wicketkeepers are included.' : '')}</p></section>`;
    main.onclick = e => { const d = e.target.dataset; if (d.f || d.s) if ($('h1', main)?.textContent === 'Records') go(`#/records?f=${d.f || f}&s=${d.s || k}`); };
    return 'Records';
  },

  async teams(_, q) {
    const ms = await load('matches'), cnt = {}; for (const m of ms) for (const t of m[3]) cnt[t] = (cnt[t] || 0) + 1;
    const all = Object.keys(cnt).sort((x, z) => cnt[z] - cnt[x]), t = all.includes(q.get('t')) ? q.get('t') : '';
    const main9 = ['India', 'Australia', 'England', 'South Africa', 'New Zealand', 'West Indies', 'Sri Lanka', 'Pakistan', 'Bangladesh'], league = k => [...new Set(ms.filter(m => m[1] === k).flatMap(m => m[3]))].sort((x, z) => cnt[z] - cnt[x]);
    const pick = l => `<div class="tabs">${l.map(x => `<a class="btn who" href="#/teams?t=${encodeURIComponent(x)}">${crest(x)}${esc(x)}</a>`).join('')}</div>`;
    let body = `<h2 style="margin-top:34px">Countries</h2>${pick(main9.filter(x => cnt[x]))}<h2>WPL teams</h2>${pick(league('WPL'))}<h2>WBBL teams</h2>${pick(league('WBBL'))}<h2>The Hundred teams</h2>${pick(league('Hundred'))}`;
    if (t) {
      const mine = ms.filter(m => m[3].includes(t)), F = FORMATS.filter(k => mine.some(m => m[1] === k)), f = F.includes(q.get('f')) ? q.get('f') : F[0];
      const Y = [...new Set(mine.filter(m => m[1] === f).map(m => m[2].slice(0, 4)))], y = Y.includes(q.get('y')) ? q.get('y') : '', x = mine.filter(m => m[1] === f && (!y || m[2].startsWith(y)));
      const rec = l => { const w = l.filter(m => m[8] === t).length, d = l.filter(m => m[8] && m[8] !== t).length; return [l.length, w, d, l.length - w - d, w + d ? dec(w * 100, w + d, 1) + '%' : '-']; }, R = rec(x);
      const inn = x.flatMap(m => m[4].map(c => [c, m])), own = inn.filter(([c]) => c[0] === t), opp = m => m[3].find(n => n !== t);
      const firsts = x.filter(m => m[4][0]?.[0] === t && m[8]).map(m => m[4][0][1]), seconds = x.filter(m => m[4][1]?.[0] === t && m[8]).map(m => m[4][1][1]), av = l => l.length ? Math.round(l.reduce((n, v) => n + v, 0) / l.length) : '-';
      const hi = own.reduce((b, c) => !b || c[0][1] > b[0][1] ? c : b, null), lo = own.filter(c => c[0][2] >= 10).reduce((b, c) => !b || c[0][1] < b[0][1] ? c : b, null), tot = c => c ? `<a href="#/match/${esc(c[1][0])}">${total(c[0][1], c[0][2], c[0][4])}</a><small>against ${esc(opp(c[1]))}, ${day(c[1][2])}</small>` : '-';
      const nat = ['ODI', 'T20I', 'Test'].includes(f), lead = await load('lead_' + f);
      const top = async (k, c) => {
        let l = leaders(lead, k, { y, t }).slice(0, nat && !y ? 25 : 5).map(s => [IX.players[s.p], c === 1 ? s.r : s.w]);
        if (nat && !y) l = (await Promise.all(l.map(async ([p, v]) => { const d = await load('p/' + p[0]); return [p, d.car[f] ? d.car[f][c] : v]; }))).sort((p, z) => z[1] - p[1]).slice(0, 5);
        return l.filter(r => r[1]);
      };
      const [bat, bowl] = await Promise.all([top('runs', 1), top('wkts', 2)]);
      const list = (l, n) => l.length ? `<ol class="rank">${l.map(([p, v]) => `<li><span>${plink(p[0], p[1])}</span><b>${v.toLocaleString('en-IN')}</b><u style="width:${100 * v / l[0][1]}%"></u></li>`).join('')}</ol>` : `<p>No ${n} recorded.</p>`;
      const vs = {}; for (const m of x) (vs[opp(m)] ??= []).push(m);
      const line = l => { const r = rec(l); return [r[0], r[1], r[2], r[4]]; }, H = n => [[n], ['Matches'], ['Won'], ['Lost'], ['Win %']];
      body = `<div class="thead">${crest(t)}<h2>${esc(t)}</h2></div><div class="tabs" role="group" aria-label="Format">${F.map(k => `<button data-f="${k}" aria-pressed="${k === f}">${L[k]}</button>`).join('')}</div>
      <div class="filters" style="max-width:260px;margin:0 0 18px"><label>Year<select id="y">${options([['', 'All years'], ...Y], y)}</select></label></div>
      <dl class="tiles six">${[['Matches', R[0]], ['Won', R[1]], ['Lost', R[2]], [f === 'Test' ? 'Drawn or tied' : 'Tied or no result', R[3]], ['Win %', R[4]], ['Average batting first', av(firsts)], ['Average batting second', av(seconds)]].map(([n, v]) => `<div><dt>${n}</dt><dd>${v}</dd></div>`).join('')}</dl>
      <div class="two"><section><h2>Most runs</h2>${list(bat, 'runs')}</section><section><h2>Most wickets</h2>${list(bowl, 'wickets')}</section></div>${y ? '' : `<p class="soft small">Players who have played since ${Y[Y.length - 1]}. Earlier players are not in these lists.</p>`}
      <h2>Best and worst totals</h2>${table([['Record'], ['']], [['Highest total', tot(hi)], ['Lowest all-out total', tot(lo)]])}<p class="soft small">Among the ${x.length} matches counted here.</p>
      <h2>Record against each team</h2>${table(H('Against'), Object.entries(vs).sort((p, z) => z[1].length - p[1].length).map(([n, l]) => [`<a class="who" href="#/teams?t=${encodeURIComponent(n)}">${crest(n)}${esc(n)}</a>`, ...line(l)]))}
      ${y ? '' : `<h2>Year by year</h2>${table(H('Year'), Y.map(n => [n, ...line(x.filter(m => m[2].startsWith(n)))]))}`}
      <h2>Latest matches</h2><div class="games">${x.slice(0, 6).map(game).join('')}</div><p style="margin-top:18px"><a href="#/matches?f=${f}&t=${encodeURIComponent(t)}">See all matches</a></p>
      <p class="soft small">Team results are counted from matches with ball-by-ball records, so some older matches are missing. Win % leaves out matches without a winner.${nat && !y ? ' Runs and wickets are career totals.' : ''}</p>`;
    }
    main.innerHTML = `<section class="band"><h1>Team stats</h1><p class="soft">Type a team's name to see its statistics.</p><div class="search" style="margin:18px 0 26px"><label for="tq">Team name</label><input id="tq" type="search" autocomplete="off" placeholder="For example India" value="${esc(t)}"></div><div id="tl"></div>${body}</section>`;
    const inp = $('#tq'); inp.onfocus = () => inp.select();
    const hits = () => { const v = inp.value.toLowerCase().trim(); return v && v !== t.toLowerCase() ? all.filter(n => n.toLowerCase().includes(v)).sort((p, z) => z.toLowerCase().startsWith(v) - p.toLowerCase().startsWith(v)).slice(0, 8) : []; };
    inp.oninput = () => { const h = hits(); $('#tl').innerHTML = h.length ? pick(h) : inp.value.trim() && inp.value !== t ? '<p>No team found with that name.</p>' : ''; };
    inp.onkeydown = e => { const h = hits(); if (e.key === 'Enter' && h[0]) go('#/teams?t=' + encodeURIComponent(h[0])); };
    if (t) {
      const re = v => { history.replaceState(null, '', '#/teams?' + new URLSearchParams(Object.entries({ t, ...v }).filter(z => z[1]))); route(true); };
      $('.tabs[role]').onclick = e => { const k = e.target.dataset.f; if (k) re({ f: k }); };
      $('#y').onchange = e => re({ f: $('[data-f][aria-pressed=true]').dataset.f, y: e.target.value });
    }
    return t ? t + ' stats' : 'Team stats';
  },

  async grounds([id], q) {
    const G = await load('grounds'), g = id && G.find(x => x[0] === id), ms = await load('matches'); if (id && !g) throw new Error('ground');
    const lands = [...new Set(G.map(x => x[7]).filter(Boolean))].sort(), land = g ? g[7] : lands.includes(q.get('c')) ? q.get('c') : '', place = x => [x[2], x[7]].filter((v, k, l) => v && l.indexOf(v) === k).join(', ');
    const seekG = (v, n = 8) => { const w = v.toLowerCase().trim().split(/\s+/).filter(Boolean); return w.length || !land ? w.length ? G.filter(x => w.every(k => (x[1] + ' ' + place(x) + ' ' + x[5]).toLowerCase().includes(k))).slice(0, n).map(x => [x[0], x[1], '', place(x)]) : [] : []; };
    const sel = (k, n, all, l, v) => `<label>${n}<select id="${k}">${options([...(all ? [['', all]] : []), ...l], v)}</select></label>`;
    const head = (F, E, Y, f, e, y) => `<nav class="crumb" aria-label="You are here"><a href="#/">Home</a><span aria-hidden="true">&rsaquo;</span>${g ? `<a href="#/grounds">Ground Stats</a><span aria-hidden="true">&rsaquo;</span><b>${esc(g[1])}</b>` : '<b>Ground Stats</b>'}</nav>
    <header class="gban">${STADE}<svg class="pin" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.500a8 8 0 0 0-8 8c0 6 8 13 8 13s8-7 8-13a8 8 0 0 0-8-8zm0 11a3 3 0 1 1 0-6 3 3 0 0 1 0 6z" fill="#b06bff"/></svg><div><h1>Ground Statistics</h1><p>Explore how players and teams perform at different venues</p></div></header>
    <div class="pbox gbar"><div class="gl"><span aria-hidden="true">Ground</span><div class="bn"><i aria-hidden="true">${pi('ground')}</i><div id="gs"></div></div></div>${sel('c', 'Country', 'All countries', lands, land)}${sel('f', 'Format', F[1], F[0].map(k => [k, L[k]]), f)}${sel('e', 'Tournament', 'All tournaments', E, e)}${sel('y', 'Year', 'All years', Y, y)}<button id="vg">${pi('bars')}View stats</button></div><p id="gm" role="status"></p>`;
    const bind = () => {
      const qs = () => { const v = new URLSearchParams(['f', 'e', 'y'].map(k => [k, $('#' + k).value]).filter(z => z[1])); return v.size ? '?' + v : ''; }, to = k => { const h = `#/grounds/${k}${qs()}`; h === location.hash ? route(true) : go(h); };
      const pop = G.filter(x => !land || x[7] === land).slice(0, 8).map(x => [x[0], x[1], '', place(x)]); searchBox($('#gs'), 'gq', 'Ground', p => to(p[0]), g ? g[1] : '', false, seekG, 'ground', pop);
      $('#vg').onclick = () => { const v = $('#gq').value.trim(), h = g && v === g[1] ? [id] : seekG(v, 1)[0]; h ? to(h[0]) : $('#gm').textContent = 'Please type a ground or city first.'; };
      $('#c').onchange = e => go('#/grounds' + (e.target.value ? '?c=' + encodeURIComponent(e.target.value) : ''));
      if (g) for (const k of ['f', 'e', 'y']) $('#' + k).onchange = () => { history.replaceState(null, '', `#/grounds/${id}${qs()}`); route(true); };
    };
    if (!g) {
      const l = G.filter(x => !land || x[7] === land), card = x => `<a class="gcd" href="#/grounds/${esc(x[0])}"${x[6] ? ` style="background-image:linear-gradient(0deg,#12062eee 12%,#12062e55 60%,#12062e22),url('grounds/${esc(x[0])}.jpg')"` : ''}>${x[6] ? '' : OVAL}<b>${esc(x[1])}</b><small>${esc(place(x))}</small><small>${gsum(x)} ${gsum(x) === 1 ? 'match' : 'matches'}</small></a>`;
      let n = 12; const first = [...l.filter(x => x[6]), ...l.filter(x => !x[6])];
      main.innerHTML = `<div class="pmain tv">${head([FORMATS, 'Any format'], VSOPT(ms).slice(0, 20), [...new Set(ms.map(m => m[2].slice(0, 4)))].sort().reverse(), '', '', '')}<h2 style="margin-top:26px">${land ? 'Grounds in ' + esc(land) : 'Popular grounds'}</h2><div id="glist"></div></div>`; bind();
      const draw = () => { $('#glist').innerHTML = `<div class="gcds">${first.slice(0, n).map(card).join('')}</div>${first.length > n ? '<button id="more" style="margin-top:16px">Show more grounds</button>' : ''}`; const m = $('#more'); if (m) m.onclick = () => { n += 24; draw(); }; }; draw();
      return 'Ground stats';
    }
    const M = new Map(ms.map(m => [m[0], m])), all = (await load('gr/g_' + id)).map(r => [r, M.get(r[0])]).filter(r => r[1]), F = FORMATS.filter(k => all.some(r => r[1][1] === k)), f = F.includes(q.get('f')) ? q.get('f') : F[0], inF = all.filter(r => r[1][1] === f);
    const E = VSOPT(inF.map(r => r[1])), e = E.includes(q.get('e')) ? q.get('e') : '', Y = [...new Set(inF.map(r => r[1][2].slice(0, 4)))], y = Y.includes(q.get('y')) ? q.get('y') : '', X = inF.filter(r => (!e || r[1][6] === e) && (!y || r[1][2].startsWith(y))), x = X.map(r => r[1]);
    const box = (c, i, t, h) => `<section class="pbox ${c}"><h2>${pi(i)}${t}</h2>${h}</section>`, link = (m, t) => `<a href="#/match/${esc(m[0])}">${t}</a>`, mean = l => l.length ? Math.round(l.reduce((n, v) => n + v, 0) / l.length) : null, pct = (n, d) => d ? (n * 100 / d).toFixed(1) + '%' : '-';
    const fair = x.filter(m => m[4].length && (m[8] || /tied/i.test(m[5]) || f === 'Test')), a1 = mean(fair.map(m => m[4][0][1])), a2 = mean(fair.filter(m => m[4][1]).map(m => m[4][1][1])), clean = x.filter(m => m[8] && m[4][0] && !/super over|bowl-out/.test(m[5])), w1 = clean.filter(m => m[4][0][0] === m[8]).length, w2 = clean.length - w1;
    const inn = x.flatMap(m => m[4].map(c => [c, m])), hi = inn.reduce((p, c) => !p || c[0][1] > p[0][1] ? c : p, null), lo = inn.filter(c => c[0][2] >= 10).reduce((p, c) => !p || c[0][1] < p[0][1] ? c : p, null), tot = c => c ? link(c[1], c[0][1] + (c[0][2] >= 10 ? '' : '/' + c[0][2])) : '-';
    const P = {}; let hsx = null, bbx = null; const get = (p, m, t) => { const o = P[p] ??= { p, m: new Set(), r: 0, b: 0, o: 0, w: 0, bb: 0, br: 0, md: 0, t: '' }; o.m.add(m[0]); o.t ||= m[3][t]; return o; };
    const wk = [0, 0, 0]; for (const [r, m] of X) {
      r[1].forEach((n, i) => { wk[i] += n; });
      for (const [p, t, n, b, out] of r[2]) { const o = get(p, m, t); o.r += n; o.b += b; o.o += out; if (!hsx || n > hsx[1] || (n === hsx[1] && !out && hsx[2])) hsx = [p, n, out, m]; }
      for (const [p, t, b, md, n, w] of r[3]) { const o = get(p, m, t); o.bb += b; o.md += md; o.br += n; o.w += w; if (w && (!bbx || w > bbx[1] || (w === bbx[1] && n < bbx[2]))) bbx = [p, w, n, m]; }
    }
    const A = Object.values(P), nmOf = p => IX.players.find(z => z[0] === p)?.[1] || 'Player', max = (l, k) => l.reduce((b, o) => !b || k(o) > k(b) ? o : b, null), run = max(A.filter(o => o.r), o => o.r), wic = max(A.filter(o => o.w), o => o.w + (1 - o.br / 1e5));
    const avg = max(A.filter(o => o.o >= 3), o => o.r / o.o), bav = max(A.filter(o => o.w >= 5), o => -o.br / o.w), eco = max(A.filter(o => o.bb >= 60), o => -o.br / o.bb), mdn = max(A.filter(o => o.md), o => o.md), by = p => `<small>${plink(p, nmOf(p))}</small>`, rec = (t, i, l) => `<div class="rt"><h3>${pi(i)}${t}</h3><dl>${l.map(([n, v]) => `<div><dt>${n}</dt><dd>${v}</dd></div>`).join('')}</dl></div>`;
    const recs = `<div class="rts">${rec('Batting records', 'stumps', [['Highest team total', hi ? tot(hi) + `<small>${esc(hi[0][0])}</small>` : '-'], ['Lowest all-out total', lo ? tot(lo) + `<small>${esc(lo[0][0])}</small>` : '-'], ['Highest individual score', hsx ? link(hsx[3], hsx[1] + (hsx[2] ? '' : '*')) + by(hsx[0]) : '-'], ['Most runs', run ? run.r.toLocaleString('en-IN') + by(run.p) : '-'], ['Best batting average', avg ? (avg.r / avg.o).toFixed(2) + by(avg.p) : '-']])}
      ${rec('Bowling records', 'ball', [['Best bowling figures', bbx ? link(bbx[3], bbx[1] + '/' + bbx[2]) + by(bbx[0]) : '-'], ['Most wickets', wic ? wic.w + by(wic.p) : '-'], ['Best bowling average', bav ? (bav.br / bav.w).toFixed(2) + by(bav.p) : '-'], ['Best economy', eco ? (eco.br * 6 / eco.bb).toFixed(2) + by(eco.p) : '-'], ['Most maidens', mdn ? mdn.md + by(mdn.p) : '-']])}</div><p class="soft small">Averages need at least 3 dismissals or 5 wickets, and economy at least 10 overs, at this ground.</p>`;
    const top = await Promise.all([run, wic].map(o => o ? load('p/' + o.p) : null)), perf = (o, p, n, v) => o ? `<a href="#/player/${esc(o.p)}">${pic(p, o.t)}<span><small>${n}</small><b>${esc(p.name)}</b><small>${esc(p.nat || o.t)}</small><strong>${v}</strong><small>${o.m.size} ${o.m.size === 1 ? 'match' : 'matches'}</small></span></a>` : `<p>${n}: none recorded.</p>`;
    const teams = {}; for (const m of x) for (const t of m[3]) { const o = teams[t] ??= [t, 0, 0, 0]; o[1]++; if (m[8]) o[m[8] === t ? 2 : 3]++; } const TT = Object.values(teams).sort((p, z) => z[1] - p[1] || z[2] - p[2]), rows = l => table([['Team'], ['Matches'], ['Wins'], ['Losses'], ['Win %']], l.map(([t, n, w, d]) => [`<a class="who" href="#/teams?t=${encodeURIComponent(t)}">${crest(t)}${esc(t)}</a>`, n, w, d, pct(w, w + d)]));
    const ty = [...Y].sort().slice(-8), per = k => ty.map(v => mean(inF.map(r => r[1]).filter(m => fair.includes(m) && m[2].startsWith(v) && m[4][k]).map(m => m[4][k][1])));
    const ring = (l, big, word) => { const t = l.reduce((n, v) => n + v[1], 0); let at = 0; return t ? `<div class="donut"><div style="background:conic-gradient(${l.map(([, n, c]) => { const a0 = at; at += n * 100 / t; return `${c} ${a0}% ${at}%`; }).join(',')})" role="img" aria-label="${l.map(v => v[0] + ' ' + v[1]).join(', ')}"><span><b>${big}</b>${word}</span></div><ul>${l.filter(v => v[1]).map(([n, v, c]) => `<li><i style="background:${c}"></i>${n}<b>${pct(v, t)}<small> (${v})</small></b></li>`).join('')}</ul></div>` : '<p>Nothing recorded yet.</p>'; };
    const tips = []; if (w1 !== w2) tips.push(`Teams ${w1 > w2 ? 'batting first' : 'chasing'} have won ${Math.max(w1, w2)} of ${w1 + w2} ${L[f]} matches here.`); else if (w1) tips.push(`Batting first and chasing are level here, with ${w1} ${w1 === 1 ? 'win' : 'wins'} each.`);
    const good = TT.filter(o => o[2] + o[3] >= 3).sort((p, z) => z[2] / (z[2] + z[3]) - p[2] / (p[2] + p[3]) || z[2] - p[2])[0]; if (good && good[2]) tips.push(`${good[0]} ${good[2] === good[2] + good[3] ? 'have won all ' + good[2] : `have won ${good[2]} of ${good[2] + good[3]}`} decided matches at this ground.`);
    if (wk[0] + wk[1] >= 10 && wk[0] !== wk[1]) tips.push(`${wk[0] > wk[1] ? 'Spinners' : 'Pacers'} have taken more wickets (${Math.max(wk[0], wk[1])} to ${Math.min(wk[0], wk[1])}).`);
    const tile = [[L[f] + ' matches', x.length], ['Average 1st innings', a1 ?? '-'], ['Average 2nd innings', a2 ?? '-'], ['Highest total', tot(hi)], ['Lowest total', tot(lo)]];
    main.innerHTML = `<div class="pmain tv" style="--p0:#a873ff;--p1:#ffb340">${head([F, ''], E, Y, f, e, y)}
    <div class="prow grow"><section class="pbox gtop"><div class="gpic">${g[6] ? `<img src="grounds/${esc(g[0])}.jpg" alt="${esc(g[1])}">` : OVAL}</div><div><h2>${esc(g[1])}</h2><p>${esc(place(g))}${g[5] ? `<br><small>Earlier name: ${esc(g[5])}</small>` : ''}</p><dl class="gt">${tile.map(([n, v]) => `<div><dd>${v}</dd><dt>${n}</dt></div>`).join('')}</dl></div></section>
    ${box('', 'cup', 'Win percentage at this ground', ring([['Batting first', w1, 'var(--p0)'], ['Chasing', w2, 'var(--p1)']], w1 + w2 ? Math.round(w1 * 100 / (w1 + w2)) + '%' : '-', 'batting first'))}
    ${box('', 'ball', 'Who takes the wickets', ring([['Spinners', wk[0], 'var(--p0)'], ['Pacers', wk[1], 'var(--p1)'], ['Not known', wk[2], '#6b6391']], wk[0] + wk[1] + wk[2], 'wickets'))}</div>
    <div class="prow g2">${box('', 'bars', 'Batting and bowling records', recs)}${box('', 'one', 'Top performers here', `<div class="perf">${perf(run, top[0], 'Most runs', run ? run.r.toLocaleString('en-IN') : '')}${perf(wic, top[1], 'Most wickets', wic?.w)}</div>`)}</div>
    <div class="prow g2">${box('', 'bars', 'Average total each year', ty.length ? trend(ty, [per(0), per(1)], ['1st innings', '2nd innings'], 'runs') : '')}${box('gteam', 'two', 'Team performance at this ground', `<div id="tt">${rows(TT.slice(0, 6))}</div>${TT.length > 6 ? `<button id="at">Show all ${TT.length} teams</button>` : ''}`)}</div>
    ${tips.length ? `<section class="pbox gtip">${pi('bulb')}<div><h2>Key insights</h2><p>${esc(tips.join(' '))}</p></div></section>` : ''}
    <h2 style="margin-top:26px">Latest matches at this ground</h2><div class="games">${x.slice(0, 6).map(game).join('')}</div>
    <p class="soft small" style="margin-top:18px">Women's matches with records only. Run outs are not counted as bowlers' wickets. "Not known" means the bowler's style is not published, or the bowler bowls both.</p>
    ${g[6] ? `<p class="soft small">Ground photo: <a href="${esc(g[6].src)}" target="_blank" rel="noopener">${esc(g[6].by)}, ${esc(g[6].lic)}</a>.</p>` : ''}${credits(top.filter((p, i) => p && top.findIndex(z => z?.id === p.id) === i))}</div>`;
    bind(); const at = $('#at'); if (at) at.onclick = () => { $('#tt').innerHTML = rows(TT); at.remove(); };
    return g[1];
  },

  async tools() {
    main.innerHTML = `<section class="band"><h1>Statistics tools</h1><div style="margin-top:22px">${toolGrid(TOOLS)}</div></section>`;
    return 'Tools';
  },

  async quiz() {
    const [odi, t20, wpl] = await Promise.all([load('lead_ODI'), load('lead_T20I'), load('lead_WPL')]), Y = +IX.last.slice(0, 4), any = a => a[Math.floor(Math.random() * a.length)], mix = a => a.map(v => [Math.random(), v]).sort((p, q) => p[0] - q[0]).map(v => v[1]);
    const big = ['India', 'Australia', 'England', 'South Africa', 'New Zealand', 'West Indies', 'Sri Lanka', 'Pakistan', 'Bangladesh'], pool = [[wpl, 'WPL', ''], [odi, 'ODI', Y], [odi, 'ODI', Y - 1], [t20, 'T20I', Y], [t20, 'T20I', Y - 1]].flatMap(([d, f, y]) => [['runs', 'runs'], ['wkts', 'wickets']].map(([k, n]) => ({ f, k, n, y, l: leaders(d, k, { y }).filter(s => f === 'WPL' || big.includes(IX.teams[s.t])).slice(0, 25) })));
    const make = i => {
      if (i % 3 === 2) { const p = any(IX.players.slice(0, 80).filter(p => TEAM[p[3]] && IX.teams.includes(p[3]))), o = mix(['India', 'Australia', 'England', 'South Africa', 'New Zealand', 'West Indies', 'Sri Lanka', 'Pakistan'].filter(t => t !== p[3])).slice(0, 3); return { q: `Which team has ${p[1]} played for?`, a: p[3], o: mix([p[3], ...o]), why: `${p[1]} has played for ${p[3]}.` }; }
      const g = any(pool), M = METRICS[g.k][2]; let c; do c = mix(g.l).slice(0, 4).sort((p, q) => M(q) - M(p)); while (M(c[0]) === M(c[1]));
      const n = s => IX.players[s.p][1]; return { q: `Who has the most ${L[g.f]} ${g.n}${g.y ? ' in ' + g.y : ''} among these four?`, a: n(c[0]), o: mix(c.map(n)), why: c.map(s => `${n(s)} ${M(s).toLocaleString('en-IN')}`).join(', ') + '.' };
    };
    let i = 0, right = 0;
    const ask = () => {
      if (i === 10) { main.innerHTML = `<section class="band quiz"><h1>You scored ${right} out of 10</h1><button id="again" style="margin-top:22px">Play again</button></section>`; $('#again').onclick = () => { i = right = 0; ask(); }; return; }
      const k = make(i++);
      main.innerHTML = `<section class="band quiz"><p class="soft">Question ${i} of 10. Score ${right}</p><h1>${esc(k.q)}</h1><div class="opts">${k.o.map(o => `<button>${esc(o)}</button>`).join('')}</div><p id="why" role="status"></p></section>`;
      $('.opts').onclick = e => { const b = e.target.closest('button'); if (!b || b.disabled) return; const ok = b.textContent === k.a; right += ok; for (const x of main.querySelectorAll('.opts button')) { x.disabled = true; if (x.textContent === k.a) x.className = 'yes'; else if (x === b) x.className = 'no'; } $('#why').innerHTML = `<strong>${ok ? 'Correct.' : 'Not this time. The answer is ' + esc(k.a) + '.'}</strong> ${esc(k.why)}<br><button id="nx" style="margin-top:14px">${i === 10 ? 'See my score' : 'Next question'}</button>`; $('#nx').onclick = ask; $('#nx').focus(); };
    };
    ask(); return 'Stats quiz';
  },

  async explore() {
    const [ms, odi] = await Promise.all([load('matches'), load('lead_ODI')]), y = IX.last.slice(0, 4);
    const big = ['India', 'Australia', 'England', 'South Africa', 'New Zealand', 'West Indies', 'Sri Lanka', 'Pakistan', 'Bangladesh'];
    const top = ms.filter(m => ['WPL', 'WBBL', 'Hundred'].includes(m[1]) || m[3].every(t => big.includes(t)));
    const hot = ms.find(m => m[3].includes('India') && ['ODI', 'T20I', 'Test'].includes(m[1])) || ms[0], M = await load('m/' + hot[0]);
    const star = t => M.inn.filter(c => c.t === t).flatMap(c => c.bat).sort((p, q) => q[2] - p[2])[0];
    const sides = hot[3].map(t => [t, star(t)]).sort((p, q) => (q[0] === 'India') - (p[0] === 'India')), who = await Promise.all(sides.map(s => s[1] ? load('p/' + s[1][0]) : null));
    const runs = leaders(odi, 'runs', { y }).slice(0, 3), wkts = leaders(odi, 'wkts', { y }).slice(0, 3);
    const bios = Object.fromEntries((await Promise.all([...new Set([...runs, ...wkts].map(s => IX.players[s.p][0]))].map(i => load('p/' + i)))).map(p => [p.id, p]));
    const mini = (s, big, unit, sub) => { const p = IX.players[s.p], b = bios[p[0]].bio || {}, t = IX.teams[s.t]; return `<a class="mini" href="#/player/${p[0]}">${pic(bios[p[0]], t)}<span><b>${esc(p[1])}</b><small>${b.dob ? age(b.dob) + ' years old' : esc(t)}</small></span>${crest(t)}<span class="amt"><b>${big}</b> ${unit}</span><small class="amt">${sub}</small></a>`; };
    const side = (t, s, p) => `<a class="star" href="#/player/${esc(s[0])}">${pic(p, t)}<span><b>${esc(p.name)}</b>${s[2]}${s[1] === 'not out' ? '*' : ''} off ${s[3]} balls</span></a>`;
    main.innerHTML = `<div class="dash">
    <aside class="side" aria-label="Browse"><h2>Competitions</h2><div>${FOPT.map(([k, n], i) => `<a href="#/matches?f=${k}"><i style="background:${['#8b5cf6', '#e5127d', '#d9b24c', '#1c6fd6', '#f07a1a', '#00a86b', '#0d9db0', '#e4002b', '#5f7cff'][i]}"></i>${n}</a>`).join('')}</div><h2>Countries</h2><div>${big.map(t => `<a href="#/players?t=${encodeURIComponent(t)}">${crest(t)}${t}</a>`).join('')}</div></aside>
    <div class="mid"><h1 class="vh">Women's cricket stats</h1><div id="s"></div>
      <section class="feature" aria-label="Featured match">${who[0] ? side(sides[0][0], sides[0][1], who[0]) : ''}<div><small>${esc(L[hot[1]])}, ${day(hot[2])}<br>${esc(hot[6])}</small><h2>${sides.map(s => esc(s[0])).join('<br>')}</h2><p class="nums2">${crest(sides[0][0])}<b>${score(hot, sides[0][0])}</b><i>VS</i><b>${score(hot, sides[1][0])}</b>${crest(sides[1][0])}</p><p>${esc(hot[5])}</p><a class="btn" href="#/match/${esc(hot[0])}">Full scorecard</a></div>${who[1] ? side(sides[1][0], sides[1][1], who[1]) : ''}</section>
      <div class="bar"><h2>Latest matches</h2><div class="tabs" role="group" aria-label="Which matches"><button data-k="all" aria-pressed="true">All</button><button data-k="ind" aria-pressed="false">India</button><button data-k="lg" aria-pressed="false">Leagues</button></div></div><div class="games" id="g"></div></div>
    <aside class="right"><div class="bar"><h2>Most ODI runs, ${y}</h2><a href="#/leaders?f=ODI&s=runs&y=${y}">View all</a></div>${runs.map(s => mini(s, s.r, 'runs', 'average ' + dec(s.r, s.i - s.no))).join('')}
      <div class="bar"><h2>Most ODI wickets, ${y}</h2><a href="#/leaders?f=ODI&s=wkts&y=${y}">View all</a></div>${wkts.map(s => mini(s, s.w, 'wickets', 'best ' + best(s))).join('')}
      ${VIDEOS.length ? `<div class="bar"><h2>My reviews</h2></div>${VIDEOS.slice(0, 3).map(watch).join('')}` : ''}</aside></div>`;
    const draw = k => { $('#g').innerHTML = top.filter(m => m !== hot && (k === 'all' || (k === 'ind' ? m[3].includes('India') : ['WPL', 'WBBL', 'Hundred'].includes(m[1])))).slice(0, 6).map(game).join(''); for (const b of main.querySelectorAll('[data-k]')) b.setAttribute('aria-pressed', b.dataset.k === k); };
    draw('all'); $('.mid .tabs').onclick = e => { if (e.target.dataset.k) draw(e.target.dataset.k); };
    searchBox($('#s'), 'ex-q', 'Player name', p => go('#/player/' + p[0]), '', true);
    return 'Explore';
  },

  async players(_, q) {
    const t = q.get('t') || 'India', list = IX.players.filter(p => p[3] === t);
    main.innerHTML = `<section class="band"><h1>Players</h1><div style="margin:20px 0" id="s"></div><div class="filters"><label style="flex:0 1 300px">Team<select id="team">${options([...new Set(IX.players.map(p => p[3]))].sort(), t)}</select></label></div>
    ${table([['Player'], ['Matches']], list.map(p => [plink(p[0], p[1]), p[4]]))}</section>`;
    searchBox($('#s'), 'pl-q', 'Find a player', p => go('#/player/' + p[0]));
    $('#team').onchange = e => go('#/players?t=' + encodeURIComponent(e.target.value));
    return 'Players';
  },

  async player([id], q) {
    const p = await load('p/' + id), has = FORMATS.filter(f => p.x.some(g => g[2] === f));
    const f = has.includes(q.get('f')) ? q.get('f') : has[0], x = p.x.filter(g => g[2] === f), s = whole(p, f);
    const group = k => { const o = {}; for (const g of x) (o[k(g)] ??= []).push(g); return Object.entries(o).map(([n, v]) => [n, sum(v)]); };
    const split = (title, rows) => `<h3>${title}</h3>${table([[title.replace('By ', '').replace(/^./, c => c.toUpperCase())], ['Mat'], ['Runs'], ['Avg'], ['SR'], ['HS', 'x'], ['Wkts'], ['Econ'], ['Best', 'x']],
      rows.map(([n, v]) => [esc(n), v.m, v.r, dec(v.r, v.i - v.no), dec(v.r * 100, v.b, 1), hs(v), v.w, dec(v.br * 6, v.bb), best(v)]))}`;
    const inns = x.flatMap(g => g[5].map(i => ({ g, i }))).slice(-12), top = Math.max(50, ...inns.map(n => n.i[0]));
    const log = [...x].reverse(), row = g => [`<a href="#/match/${esc(g[0])}">${esc(g[4])}</a><small>${day(g[1])}</small>`, g[5].map(i => i[0] + (i[4] ? '' : '*') + ' (' + i[1] + ')').join(' & ') || '-', g[6].map(b => b[3] + '/' + b[2]).join(' & ') || '-', g[7] + g[8], g[9] === null ? '-' : g[9] ? 'Won' : 'Lost'];
    let shown = 12;
    const B = p.bio || {}, C = p.car, n0 = n => n.toLocaleString('en-IN'), all = Object.values(C).reduce((t, c) => t + c[0], 0);
    const bio = [['Full name', B.full || p.name], ['Known as', B.nick], ['Age', B.dob && !B.dod ? age(B.dob) + ' years' : ''], ['Born', [B.dob ? day(B.dob) : B.year, B.place].filter(Boolean).join(', ')], ['Died', B.dod ? day(B.dod) : ''], ['Plays for', p.nat],
      ['Role', B.role], ['Batting', B.bat], ['Bowling', B.bowl], ['Shirt number', B.shirt], ...['ODI', 'T20I', 'Test'].map(k => [k + ' debut', B.debut?.[k] ? B.debut[k][0] + (B.debut[k][1] ? ' against ' + B.debut[k][1] : '') : '']), ['Club and domestic teams', p.clubs.join(', ')]].filter(r => r[1]);
    const add = (u, v) => u && v ? u.map((n, i) => n + v[i]) : u || v, dom = add(C.Dom50, C.DomT20);
    const seam = [['ODI', C.ODI], ['T20 internationals', C.T20I], ['Tests', C.Test], ['WPL', C.WPL], ['WBBL', C.WBBL], ['The Hundred', C.Hundred], ...(C.Leagues ? [['Other leagues', C.Leagues]] : []), ['Domestic cricket', dom]];
    const off = Object.values(C).some(c => c[3]), miss = C[f] && C[f][0] > s.m;
    main.innerHTML = `<section class="band phead pl">${pic(p, p.nat || p.clubs[0] || '')}<div><h1>${esc(p.name)}</h1><p class="big">${n0(all)} matches played${p.nat ? ' <span>for ' + esc(p.nat) + ' and her clubs</span>' : ''}</p></div></section>
    <section class="band"><h2>Biography</h2><dl class="bio">${bio.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>${B.w ? `<p class="small soft" style="margin-top:18px">Biography facts from <a href="https://en.wikipedia.org/wiki/${encodeURIComponent(B.w.replace(/ /g, '_'))}" target="_blank" rel="noopener">Wikipedia</a>.${B.img ? ` Photo: <a href="${esc(B.img.src)}" target="_blank" rel="noopener">${esc(B.img.by)}, ${esc(B.img.lic)}</a>.` : ''}</p>` : `<p class="small soft" style="margin-top:18px">${B.dob ? 'Date of birth from Wikidata. ' : ''}No full biography has been published for this player yet.</p>`}</section>
    <section class="career band"><h2>Career runs and wickets</h2><table><thead><tr><th scope="col">Runs</th><th scope="col"><span class="vh">Competition</span></th><th scope="col">Wickets</th></tr></thead><tbody>${seam.map(([l, c]) => `<tr class="${c ? '' : 'none'}"><td>${c ? n0(c[1]) : '-'}</td><th scope="row">${l}<small>${c ? n0(c[0]) + (c[0] === 1 ? ' match' : ' matches') : l === 'Domestic cricket' ? 'no figures' : 'not played'}</small></th><td>${c ? n0(c[2]) : '-'}</td></tr>`).join('')}</tbody></table>
    <p class="small">${p.off ? `International and league figures from ESPNcricinfo, read on ${day(p.off.d)}. ` : off ? 'Totals use the published career figures plus every match since. ' : ''}${dom ? `Domestic cricket is ${[C.Dom50 && n0(C.Dom50[0]) + ' one-day', C.DomT20 && n0(C.DomT20[0]) + ' T20'].filter(Boolean).join(' and ')} matches${p.nat === 'India' ? '. Some Indian state matches may be missing' : ''}.` : p.nat === 'India' ? 'Indian state matches are not published as open data, so domestic figures are missing here.' : 'No open domestic records were found for this player.'}</p></section>
    <section class="band"><h2>In detail</h2><div class="tabs" role="group" aria-label="Format">${has.map(k => `<button aria-pressed="${k === f}" data-f="${k}">${L[k]}</button>`).join('')}<a class="btn" href="#/compare/${esc(id)}">Compare</a></div>
    ${miss ? `<p class="soft">Detailed figures below cover the ${n0(s.m)} of ${n0(C[f][0])} matches that have ball-by-ball records.</p>` : ''}<h2>${L[f]} batting</h2>${nums(STATS.bat, s)}${s.bi ? `<h2>${L[f]} bowling</h2>${nums(STATS.bowl, s)}` : ''}<h2>Fielding</h2>${nums(STATS.field, s)}</section>
    ${inns.length ? `<section class="band tint"><h2>Runs in the last ${inns.length} ${L[f]} innings</h2><div class="form">${inns.map(({ g, i }) => `<a href="#/match/${esc(g[0])}" title="${esc(i[0] + (i[4] ? '' : '*') + ' off ' + i[1] + ' against ' + g[4] + ', ' + day(g[1]))}">${i[0]}${i[4] ? '' : '*'}<u style="height:${76 * i[0] / top}%"></u></a>`).join('')}</div><p class="soft small">Oldest on the left, newest on the right. * means not out.</p></section>` : ''}
    <section class="band">${s.m > x.length ? `<p class="soft">The tables below cover the ${x.length} of ${s.m} matches that have ball-by-ball records.</p>` : ''}${split('By opponent', group(g => g[4]).sort((a, b) => b[1].m - a[1].m))}${split('By year', group(g => g[1].slice(0, 4)).reverse())}
    <h3>Match by match</h3><div id="log"></div></section>`;
    const draw = () => { $('#log').innerHTML = table([['Against'], ['Runs (balls)'], ['Bowling'], ['Catches', 'x'], ['Result', 'x']], log.slice(0, shown).map(row)) + (shown < log.length ? '<button id="more">Show more matches</button>' : ''); const m = $('#more'); if (m) m.onclick = () => { shown += 40; draw(); }; };
    draw();
    $('.tabs').onclick = e => { const k = e.target.dataset.f; if (k) { history.replaceState(null, '', `#/player/${id}?f=${k}`); route(true); } };
    return p.name;
  },

  async compare([a, b], q) {
    a = a === '-' ? '' : a; b = b === '-' ? '' : b;
    const P = await Promise.all([a, b].map(i => i ? load('p/' + i) : null)), both = P[0] && P[1];
    const has = FORMATS.filter(f => P.every(p => !p || p.x.some(g => g[2] === f))), f = has.includes(q.get('f')) ? q.get('f') : both ? has[0] : '';
    const ms = await load('matches'), M = new Map(ms.map(m => [m[0], m])), seen = both ? P.flatMap(p => p.x.filter(g => g[2] === f)) : [], E = both ? VSOPT([...new Set(seen.map(g => g[0]))].map(k => M.get(k)).filter(Boolean)) : VSOPT(ms).slice(0, 20), Y = [...new Set(both ? seen.map(g => g[1].slice(0, 4)) : ms.map(m => m[2].slice(0, 4)))].sort().reverse();
    const e = E.includes(q.get('e')) ? q.get('e') : '', y = Y.includes(q.get('y')) ? q.get('y') : '', flt = g => (!e || M.get(g[0])?.[6] === e) && (!y || g[1].startsWith(y));
    const ban = banner({ name: 'Player vs Player', title: 'Player <em>vs</em> Player Comparison', sub: 'Compare your favourite women cricketers and explore their stats in detail', tags: ['First player', 'Second player'], art: P.map((p, i) => artP(p, PRE.gear[i])), icon: P.map(iconP), F: [both ? has : FORMATS, both ? '' : 'Any format'], E, Y, f, e, y });
    const pairs = [['Smriti Mandhana', 'Ellyse Perry'], ['Harmanpreet Kaur', 'Nat Sciver-Brunt'], ['Jemimah Rodrigues', 'Beth Mooney'], ['Deepti Sharma', 'Ashleigh Gardner']].map(n => n.map(byName)).filter(n => n[0] && n[1]);
    let dash = null, body = `<h2 style="margin-top:34px">Popular match-ups</h2><div class="tabs">${pairs.map(([x, z]) => `<a class="btn" href="#/compare/${x[0]}/${z[0]}">${esc(x[1])} vs ${esc(z[1])}</a>`).join('')}</div>`;
    if (both && !f) body = `<p>${esc(P[0].name)} and ${esc(P[1].name)} have not played the same format in this data.</p>`;
    else if (both) {
      const S = P.map(p => e || y ? sum(p.x.filter(g => g[2] === f && flt(g))) : whole(p, f)), C = P.map((p, i) => (!e && !y && p.car[f]) || [S[i].m, S[i].r, S[i].w]);
      const rows = l => l.map(([n, show, val, up]) => { const v = val ? S.map(val) : [0, 0], w = v[0] === v[1] || v.some(Number.isNaN) ? -1 : (v[0] > v[1]) === !!up ? 0 : 1; return [n, ...S.map((s, i) => `<span class="${val && w === i ? 'best' : ''}">${show(s)}</span>`)]; });
      const head = n => [[n], ...P.map(p => [plink(p.id, p.name)])], more = S.some((s, i) => C[i][0] > s.m);
      const car = ['Matches', 'Runs', 'Wickets'].map((n, k) => [n, ...C.map((c, i) => `<span class="${k && c[k] > C[1 - i][k] ? 'best' : ''}">${c[k].toLocaleString('en-IN')}</span>`)]);
      dash = dashboard(P, f, has, S, C, flt, ban); body = `<h2 style="margin-top:26px">Full comparison, ${L[f]}</h2>${more ? table(head('Whole career'), car, 'cmp') + '<p class="soft small">The tables below count only matches with ball-by-ball records.</p>' : ''}${table(head('Batting'), rows(STATS.bat), 'cmp')}${S.some(s => s.bi) ? table(head('Bowling'), rows(STATS.bowl), 'cmp') : ''}${table(head('Fielding'), rows(STATS.field), 'cmp')}<p class="soft small">The better figure is in bold purple.</p>`;
    }
    main.innerHTML = dash ? dash.html + body + credits(P) + '</div></div>' : `<div class="tv">${ban}</div><section class="band vsmore">${body}${P[0] && P[1] ? '' : PREC.gear + credits(P)}</section>`;
    bindBanner({ sel: [a, b], names: P.map(p => p?.name), tags: ['First player', 'Second player'], pop: [FAV.bat.map(byName), FAV.bat.map(byName)], url: (x, z, v) => `#/compare/${x || '-'}${z ? '/' + z : ''}${v.size ? '?' + v : ''}` });
    if (dash) { $('#pf').onclick = e => { const k = e.target.dataset.f; if (k) { history.replaceState(null, '', `#/compare/${a}/${b}?f=${k}`); route(true); } }; $('#wf').onclick = e => { const k = e.target.dataset.w; if (k) { $('#rg').innerHTML = dash.ring(k, 0) + dash.ring(k, 1); for (const z of main.querySelectorAll('[data-w]')) z.setAttribute('aria-pressed', z.dataset.w === k); } }; }
    return both ? `${P[0].name} vs ${P[1].name}` : 'Player vs Player';
  },

  async versus(_, q) {
    const ms = await load('matches'), cnt = {}, comp = {}; for (const m of ms) for (const t of m[3]) { cnt[t] = (cnt[t] || 0) + 1; (comp[t] ??= {})[m[1]] = 1; }
    const all = Object.keys(cnt).sort((x, z) => cnt[z] - cnt[x]), ok = v => all.includes(v) ? v : '', a = ok(q.get('a')), b = ok(q.get('b')) === a ? '' : ok(q.get('b'));
    const url = (x, z, f) => '#/versus?' + new URLSearchParams(Object.entries({ a: x, b: z, f }).filter(v => v[1])), to = (x, z) => go(url(x, z));
    const kind = t => comp[t].ODI || comp[t].T20I || comp[t].Test ? 'Country' : comp[t].WPL ? 'WPL' : comp[t].WBBL ? 'WBBL' : comp[t].Hundred ? 'The Hundred' : comp[t].Leagues ? 'Other leagues' : 'Domestic';
    const met = t => new Set(ms.filter(m => m[3].includes(t)).flatMap(m => m[3]).filter(n => n !== t)), one = a && !b ? a : b && !a ? b : '', can = one ? met(one) : null;
    const seekT = other => { const only = other ? met(other) : null; return (v, n = 8) => { const w = v.toLowerCase().trim().split(/\s+/).filter(Boolean); return true ? all.filter(t => t !== other && (w.length || !only || only.has(t)) && w.every(k => t.toLowerCase().split(/\s+/).some(p => p.startsWith(k)))).sort((x, z) => only ? only.has(z) - only.has(x) : 0).slice(0, n).map(t => [t, t, '', kind(t)]) : []; }; };
    const pill = t => `<a class="btn who" href="${esc(one ? (a ? url(a, t) : url(t, b)) : url(t, ''))}">${crest(t)}${esc(t)}</a>`, main9 = ['India', 'Australia', 'England', 'South Africa', 'New Zealand', 'West Indies', 'Sri Lanka', 'Pakistan', 'Bangladesh'];
    let body = '', dash = null, opt = { F: [FORMATS, 'Any format'], E: VSOPT(ms).slice(0, 20), Y: [...new Set(ms.map(m => m[2].slice(0, 4)))].sort().reverse(), f: '', e: '', y: '' };
    if (!a || !b) {
      const pairs = [['India', 'Australia'], ['India', 'England'], ['Australia', 'England'], ['Mumbai Indians', 'Delhi Capitals'], ['Royal Challengers Bengaluru', 'Mumbai Indians'], ['Sydney Sixers', 'Sydney Thunder'], ['Perth Scorchers', 'Adelaide Strikers'], ['Southern Brave', 'Oval Invincibles'], ['Trent Rockets', 'Welsh Fire']].filter(p => p.every(t => cnt[t]));
      const grp = k => all.filter(t => kind(t) === k && (!can || can.has(t))), sec = (n, l) => l.length ? `<h2>${n}</h2><div class="tabs">${l.map(pill).join('')}</div>` : '';
      const land = grp('Country').sort((x, z) => (main9.indexOf(z) < 0 ? -99 : -main9.indexOf(z)) - (main9.indexOf(x) < 0 ? -99 : -main9.indexOf(x)));
      body = (one ? `<h2 class="vh">Teams that have played ${esc(one)}</h2><p class="soft" style="margin-top:34px">Now choose the other team. These teams have played ${esc(one)}.</p>` : `<h2 style="margin-top:34px">Popular match-ups</h2><div class="tabs">${pairs.map(p => `<a class="btn who" href="${esc(url(...p))}">${crest(p[0])}${esc(p[0])} vs ${esc(p[1])}${crest(p[1])}</a>`).join('')}</div>`)
        + sec('Countries', one ? land : land.filter(t => main9.includes(t))) + sec('WPL teams', grp('WPL')) + sec('WBBL teams', grp('WBBL')) + sec('The Hundred teams', grp('Hundred').concat(grp('The Hundred'))) + (one ? sec('Other leagues', grp('Other leagues')) + sec('Domestic teams', grp('Domestic')) : '');
    } else {
      const x0 = ms.filter(m => m[3].includes(a) && m[3].includes(b)), F = FORMATS.filter(k => x0.some(m => m[1] === k)), f = F.includes(q.get('f')) ? q.get('f') : F[0];
      if (!f) body = `<p style="margin-top:26px">${esc(a)} and ${esc(b)} have not played each other in this data. <a href="${esc(url(a, ''))}">See who ${esc(a)} has played</a></p>`;
      else {
        const T = [a, b], names = await load('versus'), Hs = await Promise.all(T.map(t => load('h/h_' + names.indexOf(t)))), h0 = [Hs[0][b]?.[f], Hs[1][a]?.[f]].map(h => h || { y: {}, v: {} });
        const xf = x0.filter(m => m[1] === f), Y = [...new Set(xf.map(m => m[2].slice(0, 4)))], y = Y.includes(q.get('y')) ? q.get('y') : '', E = VSOPT(xf), e = E.includes(q.get('e')) ? q.get('e') : '', x = xf.filter(m => (!y || m[2].startsWith(y)) && (!e || m[6] === e));
        opt = { F: [F, ''], E, Y, f, e, y };
        dash = await teamDash({ T, F, f, Y, y, e, x, x0, h0, side: kind(a) === 'Country' && kind(b) === 'Country' ? ' Women' : '' });
      }
    }
    const both = a && b, w = both && [a, b].every(t => kind(t) === 'Country') ? ' Women' : '', art = [a, b].map((t, i) => t ? `<span class="sf" style="${FLAG[t] ? `background-image:url(flags/${FLAG[t]}.svg)` : `background:${kit(t)[1]}`}"></span>${crest(t)}` : a || b || !i ? PRE.team : '');
    const ban = banner({ name: 'Team vs Team', title: both ? `${esc(a)}${w} <em>vs</em> ${esc(b)}${w}` : 'Team <em>vs</em> Team Records', sub: both ? 'Team statistics comparison' : 'Countries, WPL, WBBL, The Hundred and more: see who is ahead', tags: ['First team', 'Second team'], art, icon: [a, b].map(t => t && crest(t)), ...opt });
    main.innerHTML = dash ? dash.replace('<!--ban-->', () => ban) : `<div class="tv">${ban}</div><section class="band vsmore">${body}${both ? '' : PREC.team}</section>`;
    const fd = [seekT(b), seekT(a)]; bindBanner({ sel: [a, b], names: [a, b], tags: ['First team', 'Second team'], finds: fd, what: 'team', pop: fd.map(g => g('', 8)), url: (x, z, v) => '#/versus?' + new URLSearchParams([...Object.entries({ a: x, b: z }).filter(r => r[1]), ...v]) });
    if (dash) {
      $('#vt').onclick = e => { const k = e.target.closest('button')?.dataset.v; if (!k) return; for (const z of main.querySelectorAll('[data-v]')) z.setAttribute('aria-pressed', z.dataset.v === k); for (const z of main.querySelectorAll('[data-s]')) z.hidden = z.dataset.s !== k; };
    }
    return a && b ? `${a} vs ${b}` : 'Team vs Team';
  },

  async duel([a, b], q) {
    a = a === '-' ? '' : a; b = b === '-' ? '' : b;
    const P = await Promise.all([a, b].map(i => i ? load('p/' + i) : null)), V = a ? await load('v/v_' + a).catch(() => ({})) : null, nm = Object.fromEntries(IX.players.map(p => [p[0], p]));
    const both = P[0] && P[1], tags = ['Batter', 'Bowler'], art = P.map((p, i) => artP(p, DRAW.gear[i])), ms = await load('matches');
    let opt = { F: [FORMATS, 'All formats'], E: VSOPT(ms).slice(0, 20), Y: [...new Set(ms.map(m => m[2].slice(0, 4)))].sort().reverse(), f: '', e: '', y: '' };
    const more = (l, f) => l.length ? `<div class="tabs">${l.map(f).join('')}</div>` : '';
    let body = '', dash = null, after = null;
    if (!both) {
      const pairs = [['Smriti Mandhana', 'Sophie Ecclestone'], ['Harmanpreet Kaur', 'Ashleigh Gardner'], ['Ellyse Perry', 'Deepti Sharma'], ['Laura Wolvaardt', 'Deepti Sharma'], ['Jemimah Rodrigues', 'Megan Schutt']].map(n => n.map(byName)).filter(n => n[0] && n[1]);
      body = `<h2 style="margin-top:34px">Popular match-ups</h2>${more(pairs, ([x, z]) => `<a class="btn" href="#/duel/${x[0]}/${z[0]}">${esc(x[1])} vs ${esc(z[1])}</a>`)}`;
    } else {
      const M = new Map(ms.map(m => [m[0], m])), all = (V[b] || []).map(r => [r, M.get(r[0])]).filter(x => x[1]), sumv = rows => rows.reduce((t, [r]) => t.map((v, i) => v + r[i + 1]), Array(12).fill(0));
      const F = FORMATS.filter(f => all.some(x => x[1][1] === f)), f = F.includes(q.get('f')) ? q.get('f') : '', Ys = [...new Set(all.map(x => x[1][2].slice(0, 4)))], y = Ys.includes(q.get('y')) ? q.get('y') : '', inF = all.filter(x => !f || x[1][1] === f), E = VSOPT(inF.map(x => x[1])), e = E.includes(q.get('e')) ? q.get('e') : '';
      opt = { F: [F, 'All formats'], E, Y: Ys, f, e, y };
      const rows = inF.filter(x => (!e || x[1][6] === e) && (!y || x[1][2].startsWith(y))), t = sumv(rows), [balls, runs, dots, four, six, out] = t, N = P.map(p => esc(p.name));
      const top = Object.entries(V).map(([i, l]) => [i, l.reduce((n, r) => n + r[1], 0)]).filter(x => x[0] !== b && nm[x[0]]).sort((p, q) => q[1] - p[1]).slice(0, 6);
      const others = `<h2>More bowlers ${N[0]} has faced</h2>${more(top, ([i, n]) => `<a class="btn" href="#/duel/${a}/${i}">${esc(nm[i][1])}, ${n} balls</a>`)}`;
      if (!all.length) body = `<p style="margin-top:26px">${N[0]} has not faced ${N[1]} in any match with ball-by-ball records.</p>${others}`;
      else {
        const wk0 = Math.max(0, dots - out), kinds = [['Dot balls', wk0, '#8d86ad'], ['1s, 2s and 3s', balls - Math.max(dots, out) - four - six, '#8f5cff'], ['Fours', four, '#ff5fb0'], ['Sixes', six, '#ffc72c'], ['Wickets', out, '#ff4d4d']].filter(k => k[1] > 0), tk = kinds.reduce((n, k) => n + k[1], 0); let at = 0;
        const ring = kinds.map(([, n, c]) => { const a0 = at; at += n * 100 / tk; return `${c} ${a0}% ${at}%`; }).join(','), ph = [['Powerplay', t[6], t[7]], ['Middle overs', t[8], t[9]], ['Death overs', t[10], t[11]]], hi = Math.max(1, ...ph.map(h => h[2]));
        const oth = ms1 => ms1.map(n => n.map(byName)).filter(n => n[0] && n[1] && !(n[0][0] === a && n[1][0] === b)).slice(0, 5), opp = m => m[3].join(' v '), box = (c, i, h, z) => `<section class="pbox ${c}"><h2>${pi(i)}${h}</h2>${z}</section>`;
        dash = `<div class="pmain tv" style="--p0:#a873ff;--p1:#ffc72c"><!--ban-->
        <dl class="tiles">${[['Balls faced', balls], ['Runs scored', runs], ['Dismissals', out], ['Batting average', out ? dec(runs, out) : 'Not out'], ['Strike rate', dec(runs * 100, balls)], ['Fours', four], ['Sixes', six], ['Dot ball %', balls ? dec(dots * 100, balls, 1) + '%' : '-']].map(([n, v]) => `<div><dt>${n}</dt><dd>${v}</dd></div>`).join('')}</dl>
        <div class="prow">${box('', 'bars', 'Runs by phase', `${ph.some(h => h[1]) ? `<div class="phase">${ph.map(([n, bl, r]) => `<div><b>${r}</b><small>${bl ? 'SR ' + dec(r * 100, bl, 1) : 'no balls'}</small><u style="height:${110 * r / hi}px"></u><span>${n}</span></div>`).join('')}</div>${t[7] + t[9] + t[11] < runs ? '<p class="small soft">Test matches have no phases, so they are left out here.</p>' : ''}` : '<p>Test matches have no powerplay or death overs.</p>'}`)}
        ${box('', 'bulb', 'Key insights', `<ul class="tips"><li>${N[0]} has scored <b>${runs}</b> runs off <b>${balls}</b> balls from ${N[1]}.</li><li>${N[1]} has dismissed her <b>${out === 1 ? 'once' : out ? out + ' times' : 'never'}</b>${rows.length > 1 ? ` in <b>${rows.length}</b> matches` : ''}.</li><li>${out ? `That is a wicket every <b>${dec(balls, out, 1)}</b> balls.` : 'She has stayed not out against her.'}</li><li>She has hit <b>${four}</b> ${four === 1 ? 'four' : 'fours'} and <b>${six}</b> ${six === 1 ? 'six' : 'sixes'} off her.</li></ul>`)}
        ${box('', 'ball', 'Ball outcomes', `<div class="donut"><div style="background:conic-gradient(${ring})" role="img" aria-label="${kinds.map(k => k[0] + ' ' + k[1]).join(', ')}"><span><b>${balls}</b>balls</span></div><ul>${kinds.map(([n, v, c]) => `<li><i style="background:${c}"></i>${n}<b>${v}<small> (${dec(v * 100, tk, 1)}%)</small></b></li>`).join('')}</ul></div>`)}</div>
        <div class="prow last">${box('', 'bars', 'Match by match', `<div id="mm"></div>`)}
        ${box('', 'ball', `${N[1]} against her`, `<dl class="h4 two2">${[['Overs', Math.floor(balls / 6) + '.' + balls % 6], ['Runs', runs], ['Wickets', out], ['Economy', dec(runs * 6, balls)]].map(([n, v]) => `<div><dt>${n}</dt><dd>${v}</dd></div>`).join('')}</dl><p class="small soft">Runs off the bat only. Wides and no-balls are not added to her overs or runs.</p>`)}
        ${box('pq', 'two', 'Explore more match-ups', oth([['Smriti Mandhana', 'Sophie Ecclestone'], ['Harmanpreet Kaur', 'Ashleigh Gardner'], ['Ellyse Perry', 'Deepti Sharma'], ['Laura Wolvaardt', 'Deepti Sharma'], ['Jemimah Rodrigues', 'Megan Schutt'], ['Beth Mooney', 'Sophie Ecclestone']]).map(([p, z]) => `<a href="#/duel/${p[0]}/${z[0]}">${esc(p[1])} vs ${esc(z[1])}</a>`).join(''))}</div>
        ${others}<p class="soft small">Counted ball by ball. Run outs are not a wicket for the bowler. Matches without a ball-by-ball record are not included.</p>${credits(P)}</div>`;
        after = () => { let n = 8; const draw = () => { $('#mm').innerHTML = table([['Match'], ['Format', 'x'], ['Balls'], ['Runs'], ['Out'], ['SR']], rows.slice(0, n).map(([r, m]) => [`<a href="#/match/${esc(m[0])}">${esc(opp(m))}</a><small>${day(m[2])}</small>`, L[m[1]], r[1], r[2], r[6] ? '<b class="yes">Yes</b>' : 'No', dec(r[2] * 100, r[1], 1)])) + (rows.length > n ? `<button id="more">Show all ${rows.length} matches</button>` : ''); const z = $('#more'); if (z) z.onclick = () => { n = 999; draw(); }; }; draw(); };
      }
    }
    const ban = banner({ name: 'Batter vs Bowler', title: 'Batter <em>vs</em> Bowler Records', sub: 'See how a batter has performed against a specific bowler', tags, art, icon: P.map(iconP), ...opt });
    main.innerHTML = dash ? dash.replace('<!--ban-->', () => ban) : `<div class="tv">${ban}</div><section class="band vsmore">${body}</section>`;
    bindBanner({ sel: [a, b], names: P.map(p => p?.name), tags, pop: [FAV.bat.map(byName), FAV.bowl.map(byName)], url: (x, z, v) => `#/duel/${x || '-'}${z ? '/' + z : ''}${v.size ? '?' + v : ''}` }); after?.();
    return both ? `${P[0].name} vs ${P[1].name}` : 'Batter vs Bowler';
  },

  async leaders(_, q) {
    const f = FORMATS.includes(q.get('f')) ? q.get('f') : 'ODI', k = METRICS[q.get('s')] ? q.get('s') : 'runs', y = q.get('y') || '', t = q.get('t') || '';
    const rows = await load('lead_' + f), years = [...new Set(rows.map(r => r[2]))].sort((a, b) => b - a), teams = [...new Set(rows.map(r => IX.teams[r[1]]))].sort();
    const list = leaders(rows, k, { y, t }).slice(0, 50), M = METRICS[k], bowl = BOWL.includes(k);
    const cols = bowl ? [['Mat', 'x', s => s.m], ['Wkts', '', s => s.w], ['Avg', '', s => dec(s.br, s.w)], ['Econ', '', s => dec(s.br * 6, s.bb)], ['Best', '', best], ['5w', 'x', s => s.fw]]
      : [['Mat', 'x', s => s.m], ['Inns', 'x', s => s.i], ['Runs', '', s => s.r], ['Avg', '', s => dec(s.r, s.i - s.no)], ['SR', '', s => dec(s.r * 100, s.b, 1)], ['HS', '', hs], ['100s', 'x', s => s.c], ['50s', 'x', s => s.h], ['6s', k === 'six' ? '' : 'x', s => s.s]];
    main.innerHTML = `<section class="band"><h1>Leaders</h1><div class="filters" style="margin-top:20px"><label>Ranking<select id="s">${options(Object.entries(METRICS).map(([v, m]) => [v, m[0]]), k)}</select></label><label>Format<select id="f">${options(FOPT, f)}</select></label><label>Year<select id="y">${options([['', 'All years'], ...years], y)}</select></label><label>Team<select id="t">${options([['', 'All teams'], ...teams], t)}</select></label></div>
    <h2>${M[0]}, ${L[f]}${y ? ', ' + esc(y) : ''}${t ? ', ' + esc(t) : ''}</h2><p class="soft">${M[3] ? `Players with at least ${y ? 5 : 15} innings. ` : ''}Counts matches with ball-by-ball records, so older careers can be higher than shown.</p>
    ${list.length ? table([['Player'], ...cols], list.map((s, i) => { const p = IX.players[s.p]; return [`${i + 1}. ${plink(p[0], p[1])}<small>${esc(IX.teams[s.t])}</small>`, ...cols.map(c => c[2](s))]; })) : '<p>No players match these choices. Try all years or all teams.</p>'}</section>`;
    const set = e => { const v = { f, s: k, y, t, [e.target.id]: e.target.value }; if (e.target.id === 'f') { v.t = ''; v.y = ''; } go('#/leaders?' + new URLSearchParams(Object.entries(v).filter(z => z[1]))); };
    for (const s of main.querySelectorAll('select')) s.onchange = set;
    return 'Leaders';
  },

  async matches(_, q) {
    const f = q.get('f') || '', t = q.get('t') || '', o = q.get('o') || '', y = q.get('y') || '', all = await load('matches');
    const list = all.filter(m => (!f || m[1] === f) && (!t || m[3].includes(t)) && (!o || m[3].includes(o)) && (!y || m[2].startsWith(y)));
    let n = 30;
    main.innerHTML = `<section class="band"><h1>Matches</h1><div class="filters" style="margin-top:20px"><label>Format<select id="f">${options([['', 'All formats'], ...FOPT], f)}</select></label><label>Team<select id="t">${options([['', 'All teams'], ...IX.teams], t)}</select></label><label>Against<select id="o">${options([['', 'Anyone'], ...IX.teams], o)}</select></label><label>Year<select id="y">${options([['', 'All years'], ...new Set(all.map(m => m[2].slice(0, 4)))], y)}</select></label></div><p class="soft">${list.length.toLocaleString('en-IN')} match${list.length === 1 ? '' : 'es'}</p><div id="l"></div></section>`;
    const draw = () => { $('#l').innerHTML = `<div class="games">${list.slice(0, n).map(game).join('')}</div>${n < list.length ? '<button id="more">Show more matches</button>' : ''}`; const m = $('#more'); if (m) m.onclick = () => { n += 60; draw(); }; };
    draw();
    const set = e => go('#/matches?' + new URLSearchParams(Object.entries({ f, t, o, y, [e.target.id]: e.target.value }).filter(z => z[1])));
    for (const s of main.querySelectorAll('select')) s.onchange = set;
    return 'Matches';
  },

  async match([id]) {
    const m = await load('m/' + id), N = i => plink(i, m.names[i] || i), vids = VIDEOS.filter(v => v.match === id);
    const exn = { wides: 'wides', noballs: 'no-balls', byes: 'byes', legbyes: 'leg byes', penalty: 'penalty' };
    main.innerHTML = `<section class="band phead"><p class="nums2">${crest(m.teams[0])}<i>VS</i>${crest(m.teams[1])}</p><h1>${esc(m.teams.join(' v '))}</h1><p><strong>${esc(m.res)}</strong></p><p>${esc([L[m.f], m.ev, m.lb].filter(Boolean).join(', '))}<br>${day(m.d)}${m.d2 !== m.d ? ' to ' + day(m.d2) : ''}, ${esc(m.v)}${m.c && !m.v.includes(m.c) ? ', ' + esc(m.c) : ''}</p></section>
    <section class="band">${vids.map(watch).join('')}<p style="margin-top:${vids.length ? 20 : 0}px">${m.pom.length ? `Player of the match: ${m.pom.map(N).join(', ')}<br>` : ''}${esc(m.toss)}</p>
    ${m.inn.map(c => { const e = Object.values(c.ex).reduce((a, b) => a + b, 0); return `<h2 style="margin-top:32px">${esc(c.t)} ${total(c.r, c.w, c.dec)} <span class="soft">(${m.f === 'Hundred' ? c.b + ' balls' : overs(c.b) + ' overs'})</span></h2><div class="cols" style="gap:0 48px"><div>
      ${table([['Batting'], ['R'], ['B'], ['4s'], ['6s'], ['SR', 'x']], c.bat.map(b => [N(b[0]) + `<small>${esc(b[1])}</small>`, `<b>${b[2]}</b>`, b[3], b[4], b[5], dec(b[2] * 100, b[3], 1)]))}
      <p class="small">Extras ${e}${e ? ' (' + Object.entries(c.ex).map(([k, v]) => v + ' ' + exn[k]).join(', ') + ')' : ''}${c.dnb.length ? `<br>Did not bat: ${c.dnb.map(N).join(', ')}` : ''}</p></div><div>
      ${table([['Bowling'], [m.f === 'Hundred' ? 'Balls' : 'O'], ['M'], ['R'], ['W'], ['Econ']], c.bowl.map(b => [N(b[0]), m.f === 'Hundred' ? b[1] : overs(b[1]), b[2], b[3], `<b>${b[4]}</b>`, dec(b[3] * 6, b[1])]))}
      ${c.fow.length ? `<p class="small">Fall of wickets: ${c.fow.map((w, i) => `${w[0]}/${i + 1} (${esc(m.names[w[1]] || '')}, ${w[2]})`).join(', ')}</p>` : ''}</div></div>`; }).join('') || '<p>No play was recorded for this match.</p>'}</section>`;
    return m.teams.join(' v ') + ', ' + day(m.d);
  },

  async about() {
    main.innerHTML = `<section class="band"><h1>About the numbers</h1><div style="margin-top:20px"><p>Most figures here are added up from the ball-by-ball match files published free by <a href="https://cricsheet.org">Cricsheet</a>. Updated ${day(IX.asof)}. The newest match included was played on ${day(IX.last)}.</p><p>When a very recent match is not in those files yet, its scorecard is entered by hand from the published result. Biography facts come from Wikipedia and Wikidata, matched by player number and not by name.</p><p>The ODI, T20I and Test record lists come mostly from Wikipedia's published lists of <a href="https://en.wikipedia.org/wiki/List_of_women%27s_One_Day_International_cricket_records">ODI</a>, <a href="https://en.wikipedia.org/wiki/List_of_women%27s_Twenty20_International_records">T20I</a> and <a href="https://en.wikipedia.org/wiki/List_of_women%27s_Test_cricket_records">Test</a> records, because many older matches have no ball-by-ball file.</p>
    <h2 style="margin-top:28px">What is covered</h2>${table([['Format'], ['Matches']], FORMATS.map(f => [L[f], IX.count[f].toLocaleString('en-IN')]))}
    <p>Older matches are missing where no ball-by-ball record exists. The career runs and wickets at the top of a player page fill that gap with published career figures where they exist. For 41 leading players, the international, WPL, WBBL and Hundred career figures come from ESPNcricinfo. Team stats, Team vs Team, ground stats, Batter vs Bowler, rankings and match tables count only matches with ball-by-ball records. Indian state cricket is not published as open data, so most Indian domestic figures are missing. Domestic totals are sometimes worked out by subtracting internationals and leagues from published career totals, so they can include A-team matches. League team badges are this site's own drawings, not the clubs' official logos. Country flags are from flag-icons (MIT licence). This is not a live score site: new matches appear after the site is updated.</p>
    <h2 style="margin-top:28px">How things are counted</h2><p>Super overs are left out of player figures. Batting average is runs divided by times out. "Retired hurt" counts as not out. T20I means every women's Twenty20 between national teams in the Cricsheet files.</p></div></section>`;
    return 'About the numbers';
  },
};

let turn = 0;
async function route(keep) {
  const me = ++turn, [path, qs] = location.hash.replace(/^#\/?/, '').split('?'), [name, ...rest] = path.split('/');
  main.onclick = null;
  if (location.hash === '#main') { main.focus(); return; }
  for (const a of document.querySelectorAll('nav a')) a.getAttribute('href') === '#/' + name || ((name === 'player' || name === 'players') && a.hash === '#/stats') || (name === 'match' && a.hash === '#/matches') ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  try {
    if (!IX) { IX = await load('index'); $('#cover').insertAdjacentHTML('beforeend', `<br>Updated ${day(IX.asof)}. Newest match: ${day(IX.last)}.`); }
    const page = Object.hasOwn(pages, name) ? pages[name] : null; if (!page) throw new Error('page');
    const t = await page(rest.map(decodeURIComponent), new URLSearchParams(qs));
    if (me !== turn) return route(keep); // a newer page was asked for while this one loaded
    document.title = t + ' | HerCricket';
  } catch (e) {
    if (me !== turn) return;
    console.error(e);
    main.innerHTML = '<section class="band"><h1>Page not found</h1><p style="margin-top:14px">This player or match is not in the data. <a href="#/">Go to the home page</a>.</p></section>';
  }
  if (!keep) { scrollTo(0, 0); }
}
addEventListener('hashchange', () => route());
route();

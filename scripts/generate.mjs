#!/usr/bin/env node
// Draws every card on the profile as SVG (dark + light) and rewrites README.md.
// Run:  GH_TOKEN=xxx node scripts/generate.mjs      (real data)
//       node scripts/generate.mjs --demo            (fake data, no token)
// No dependencies. Needs Node 18+.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as ot from 'opentype.js';
const opentype = ot.parse ? ot : ot.default;

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8'));
const DEMO = process.argv.includes('--demo');
const OUT = path.join(ROOT, 'assets');
fs.mkdirSync(OUT, { recursive: true });

// ───────────────────────── themes ─────────────────────────
const THEMES = {
  dark: {
    card: '#0E131A', tile: '#151B23', border: '#262D36', text: '#E6EDF3', muted: '#8B949E',
    dot: '#FFFFFF', dotOp: 0.05, accent: cfg.accent?.dark ?? '#B8FF3C', strong: cfg.accent?.dark ?? '#B8FF3C', ink: '#0B0F14',
    heat: ['#1A2029', '#2A3913', '#476614', '#7DB31B', cfg.accent?.dark ?? '#B8FF3C'],
    heatText: ['#3B434D', '#9FB37A', '#C9DD9E', '#0B0F14', '#0B0F14'],
  },
  light: {
    card: '#FFFFFF', tile: '#F6F8FA', border: '#D0D7DE', text: '#1F2328', muted: '#59636E',
    dot: '#000000', dotOp: 0.06, accent: cfg.accent?.light ?? '#C5F23D', strong: cfg.accent?.lightStrong ?? '#4D7C0F', ink: '#0B0F14',
    heat: ['#EEF1F4', '#E4F6B4', '#C5EA68', '#8EC32A', cfg.accent?.lightStrong ?? '#4D7C0F'],
    heatText: ['#C2C9D1', '#6B7F3A', '#3F5216', '#0B0F14', '#FFFFFF'],
  },
};

const SANS = `'Helvetica Neue',Helvetica,Arial,sans-serif`;
const MONO = `ui-monospace,SFMono-Regular,Menlo,Consolas,'Liberation Mono',monospace`;
const W = 840, PAD = 28;

// ───────────────────────── text helpers ─────────────────────────
// Helvetica/Arial widths (per 1000 em) so boxes fit the text without a browser.
const REG = 'a556b556c500d556e556f278g556h556i222j222k500l222m833n556o556p556q556r333s500t278u556v500w722x500y500z500A667B667C722D722E667F611G778H722I278J500K667L556M833N722O778P667Q778R722S667T611U722V667W944X667Y667Z611';
const BOLD = 'a556b611c556d611e556f333g611h611i278j278k556l278m889n611o611p611q611r389s556t333u611v556w778x556y556z500A722B722C722D722E667F611G778H722I278J556K722L611M833N722O778P667Q778R722S667T611U722V667W944X667Y667Z611';
const table = (s) => Object.fromEntries([...s.matchAll(/([A-Za-z])(\d+)/g)].map((m) => [m[1], +m[2]]));
const WREG = { ...table(REG), ' ': 278, ',': 278, '.': 278, "'": 191, '-': 333, '+': 584, ':': 278, '·': 278, '!': 278, '/': 278, '(': 333, ')': 333, '&': 667 };
const WBOLD = { ...table(BOLD), ' ': 278, ',': 278, '.': 278, "'": 238, '-': 333, '+': 584, ':': 333, '·': 278, '!': 333, '/': 278, '(': 333, ')': 333, '&': 722 };
const measure = (s, size, bold = false) => [...String(s)].reduce((w, ch) => w + ((bold ? WBOLD : WREG)[ch] ?? (/\d/.test(ch) ? 556 : 580)), 0) * size / 1000;
const mono = (s, size) => [...String(s)].length * size * 0.6;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const num = (n) => Number(n).toLocaleString('en-US');
const wrap = (text, size, maxW) => {
  const lines = []; let line = '';
  for (const word of text.split(' ')) {
    const tryLine = line ? `${line} ${word}` : word;
    if (measure(tryLine, size) > maxW * 0.93 && line) { lines.push(line); line = word; } else line = tryLine;
  }
  return line ? [...lines, line] : lines;
};

// Display font → turned into shapes (paths), so the title looks the same on every device.
const DISPLAY = opentype.parse(fs.readFileSync(path.join(ROOT, 'fonts/unbounded-latin-900-normal.woff')).buffer);
function shape(text, x, y, size) {
  const k = size / DISPLAY.unitsPerEm; let d = '', cx = x, prev = null;
  for (const ch of text) {
    const g = DISPLAY.charToGlyph(ch);
    if (prev) cx += DISPLAY.getKerningValue(prev, g) * k;
    d += g.getPath(cx, y, size).toPathData(1);
    cx += g.advanceWidth * k; prev = g;
  }
  return { d, w: cx - x };
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const ymd = (d) => d.toISOString().slice(0, 10);
const nice = (s) => { const [y, m, d] = s.split('-').map(Number); return `${d} ${MONTHS[m - 1].slice(0, 3)} ${y}`; };

// ───────────────────────── svg frame ─────────────────────────
const css = (t) => `
.s{font-family:${SANS}}.m{font-family:${MONO}}
@keyframes f{from{opacity:0}}
@keyframes u{from{opacity:0;transform:translateY(8px)}}
@keyframes b{50%{opacity:0}}
@keyframes p{0%,100%{opacity:1}50%{opacity:.3}}
@keyframes x{from{transform:scaleX(0)}}
@keyframes dr{from{stroke-dashoffset:1}}
.f{animation:f .6s ease-out backwards}
.u{animation:u .7s cubic-bezier(.2,.8,.2,1) backwards}
.blink{animation:b 1.1s steps(1) infinite}
.pulse{animation:p 1.8s ease-in-out infinite}
.grow{transform-box:fill-box;transform-origin:left center;animation:x 1.2s cubic-bezier(.2,.8,.2,1) .2s backwards}
.draw{stroke-dasharray:1;animation:dr 1.6s ease-out .3s backwards}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}`;

function frame(t, w, h, label, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">
<title>${esc(label)}</title>
<defs><pattern id="g" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="${t.dot}" fill-opacity="${t.dotOp}"/></pattern><style>${css(t)}</style></defs>
<rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="16" fill="${t.card}" stroke="${t.border}"/>
<rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="16" fill="url(#g)"/>
${body}
</svg>`;
}
const delay = (ms) => `style="animation-delay:${ms}ms"`;

// ───────────────────────── data ─────────────────────────
async function fetchReal() {
  const token = process.env.GH_TOKEN;
  if (!token) throw new Error('GH_TOKEN is missing. Use --demo to preview with fake data.');
  const query = `query($login:String!){user(login:$login){
    followers{totalCount}
    contributionsCollection{contributionCalendar{totalContributions weeks{contributionDays{date contributionCount}}}}
    repositories(ownerAffiliations:OWNER,isFork:false,first:100,orderBy:{field:PUSHED_AT,direction:DESC}){
      totalCount nodes{languages(first:10,orderBy:{field:SIZE,direction:DESC}){edges{size node{name color}}}}}}}`;
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'profile-cards' },
    body: JSON.stringify({ query, variables: { login: cfg.username } }),
  });
  const json = await res.json();
  if (json.errors || !json.data?.user) throw new Error(JSON.stringify(json.errors ?? json));
  const u = json.data.user;
  const weeks = u.contributionsCollection.contributionCalendar.weeks.map((w) => w.contributionDays.map((d) => ({ date: d.date, count: d.contributionCount })));
  const langMap = {};
  for (const r of u.repositories.nodes) for (const e of r.languages.edges) {
    const k = e.node.name;
    langMap[k] ??= { name: k, color: e.node.color ?? '#8B949E', size: 0 };
    langMap[k].size += e.size;
  }
  return { weeks, followers: u.followers.totalCount, langs: Object.values(langMap), repoCount: u.repositories.totalCount };
}

function fakeData() {
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const today = new Date(); today.setUTCHours(0, 0, 0, 0);
  const start = new Date(today); start.setUTCDate(start.getUTCDate() - 364 - today.getUTCDay());
  const weeks = []; let wk = [];
  for (let d = new Date(start), i = 0; d <= today; d.setUTCDate(d.getUTCDate() + 1), i++) {
    const ramp = 0.35 + (i / 365) * 1.4; const weekend = [0, 6].includes(d.getUTCDay());
    const count = rnd() < (weekend ? 0.35 : 0.12) ? 0 : Math.round(rnd() * rnd() * 30 * ramp + (weekend ? 0 : 2));
    wk.push({ date: ymd(d), count });
    if (wk.length === 7) { weeks.push(wk); wk = []; }
  }
  if (wk.length) weeks.push(wk);
  const langs = [['TypeScript', '#3178c6', 540], ['Python', '#3572A5', 310], ['JavaScript', '#f1e05a', 120], ['CSS', '#563d7c', 60], ['PLpgSQL', '#336790', 22], ['Dockerfile', '#384d54', 9], ['Shell', '#89e051', 6]]
    .map(([name, color, size]) => ({ name, color, size }));
  return { weeks, followers: 42, langs, repoCount: 23 };
}

function analyse({ weeks }) {
  const days = weeks.flat();
  const today = ymd(new Date());
  const past = days.filter((d) => d.date <= today);
  const total = past.reduce((s, d) => s + d.count, 0);
  const best = past.reduce((a, d) => (d.count > a.count ? d : a), { count: 0, date: today });
  const byMonth = {};
  for (const d of past) byMonth[d.date.slice(0, 7)] = (byMonth[d.date.slice(0, 7)] ?? 0) + d.count;
  const [bmKey, bmVal] = Object.entries(byMonth).sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
  let longest = 0, run = 0;
  for (const d of past) { run = d.count ? run + 1 : 0; longest = Math.max(longest, run); }
  let current = 0; const rev = [...past].reverse();
  if (rev[0] && rev[0].count === 0) rev.shift(); // today not done yet → don't break the streak
  for (const d of rev) { if (!d.count) break; current++; }
  const weekly = weeks.slice(-52).map((w) => w.reduce((s, d) => s + d.count, 0));
  const [by, bm] = bmKey.split('-').map(Number);
  return { total, best, bestMonth: { label: bmKey ? `${MONTHS[bm - 1]} ${by}` : '-', value: bmVal }, longest, current, weekly };
}

// ───────────────────────── cards ─────────────────────────
function hero(t) {
  const x0 = 180, titleY = 100, tagY = 144, size = 15;
  const lines = wrap(cfg.tagline, size, W - x0 - PAD);
  const pillY = tagY + (lines.length - 1) * 22 + 20;
  const H = pillY + 26 + 36;
  const cx = 94, cy = H / 2;
  const pt = (r, i, o = -90) => { const a = (Math.PI / 180) * (60 * i + o); return [+(cx + r * Math.cos(a)).toFixed(1), +(cy + r * Math.sin(a)).toFixed(1)]; };
  const hex = (r) => Array.from({ length: 6 }, (_, i) => pt(r, i).join(',')).join(' ');
  let b = '';
  // mark: AF crest. Lime shield, inner line, A whose right foot meets the F stem.
  const SH = 'M8,6H112V72C112,104 88,122 60,134C32,122 8,104 8,72Z', k = 0.96;
  b += `<g class="u" transform="translate(${(cx - 60 * k).toFixed(1)} ${(cy - 70 * k).toFixed(1)}) scale(${k})">
<path d="${SH}" fill="${t.accent}"/>
<path class="draw" pathLength="1" d="${SH}" fill="none" stroke="${t.ink}" stroke-width="2.5" transform="translate(60 70) scale(.87) translate(-60 -70)"/>
<g transform="translate(29 34) scale(.6)" fill="${t.ink}">
<path fill-rule="evenodd" d="M0,100L22,0H42L64,100H46L42,80H22L18,100Z M25.5,63H38.5L32,31Z"/>
<rect x="60" y="0" width="17" height="100"/><rect x="77" y="44" width="20" height="15"/><rect class="grow" x="77" y="0" width="27" height="16"/>
</g></g>`;
  // title in Unbounded Black, drawn as shapes
  const fs = 44, pre = shape("Hi, I'm ", x0, titleY, fs);
  const nm = shape(cfg.firstName, 0, 0, fs);
  const bx = x0 + pre.w + 2, bw = nm.w + 26, by = titleY - fs * 0.9, bh = fs * 1.16;
  const rot = `rotate(-2.5 ${(bx + bw / 2).toFixed(1)} ${(by + bh / 2).toFixed(1)})`;
  b += `<g class="u" ${delay(80)}><path d="${pre.d}" fill="${t.text}"/>
<g transform="${rot}"><rect x="${bx + 5}" y="${by + 5}" width="${bw}" height="${bh}" rx="10" fill="none" stroke="${t.strong}" stroke-width="2"/>
<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="10" fill="${t.accent}"/>
<path d="${shape(cfg.firstName, bx + 13, titleY, fs).d}" fill="${t.ink}"/></g></g>`;
  // tagline + cursor
  b += `<g class="u" ${delay(160)}>` + lines.map((l, i) => `<text x="${x0}" y="${tagY + i * 22}" class="s" font-size="${size}" fill="${t.muted}">${esc(l)}</text>`).join('');
  const last = lines.at(-1);
  b += `<rect class="blink" x="${x0 + measure(last, size) * 1.04 + 8}" y="${tagY + (lines.length - 1) * 22 - 13}" width="8" height="16" rx="1" fill="${t.strong}"/></g>`;
  // tags
  let px = x0;
  b += `<g class="u" ${delay(240)}>`;
  cfg.tags.forEach((tag, i) => {
    const w = mono(tag, 12) + 24;
    b += `<rect x="${px}" y="${pillY}" width="${w}" height="26" rx="13" fill="${i ? t.tile : 'none'}" stroke="${i ? t.border : t.strong}"/>
<text x="${px + 12}" y="${pillY + 17}" class="m" font-size="12" fill="${i ? t.muted : t.text}">${esc(tag)}</text>`;
    px += w + 8;
  });
  b += '</g>';
  // status
  if (cfg.status) {
    const sw = mono(cfg.status, 12) + 40, sx = W - PAD - sw, sy = 24;
    b += `<g class="f" ${delay(400)}><rect x="${sx}" y="${sy}" width="${sw}" height="28" rx="8" fill="${t.accent}" transform="rotate(2 ${sx + sw / 2} ${sy + 14})"/>
<g transform="rotate(2 ${sx + sw / 2} ${sy + 14})"><circle class="pulse" cx="${sx + 16}" cy="${sy + 14}" r="4" fill="${t.ink}"/>
<text x="${sx + 28}" y="${sy + 18.5}" class="m" font-size="12" font-weight="700" fill="${t.ink}">${esc(cfg.status)}</text></g></g>`;
  }
  return frame(t, W, H, `Hi, I'm ${cfg.firstName}. ${cfg.tagline}`, b);
}

function button(t, link) {
  const lw = mono(link.label, 14), sw = link.sub ? mono(link.sub, 12) + 10 : 0;
  const w = Math.ceil(lw + sw + 36), h = 40;
  const fill = link.primary ? t.accent : t.card;
  const fg = link.primary ? t.ink : t.text;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(link.label)}">
<style>.m{font-family:${MONO}}</style>
<rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="9" fill="${fill}" stroke="${link.primary ? t.accent : t.border}"/>
<text x="18" y="25" class="m" font-size="14" font-weight="700" fill="${fg}">${esc(link.label)}</text>
${link.sub ? `<text x="${18 + lw + 10}" y="25" class="m" font-size="12" fill="${link.primary ? t.ink : t.muted}" fill-opacity="${link.primary ? 0.65 : 1}">${esc(link.sub)}</text>` : ''}
</svg>`;
}

function stats(t, a) {
  const H = 300, tw = (W - PAD * 2 - 32) / 3, ty = 70, th = 120;
  const stamp = DEMO ? 'demo data' : `redrawn every night · ${nice(ymd(new Date()))}`;
  let b = `<text x="${PAD}" y="48" class="s" font-size="21" font-weight="700" fill="${t.text}">On GitHub</text>
<text x="${W - PAD}" y="47" text-anchor="end" class="m" font-size="11" fill="${t.muted}">${esc(stamp)}</text>`;
  const tiles = [
    [num(a.total), 'contributions in', 'the last year', true],
    [num(a.bestMonth.value), 'my most productive month,', a.bestMonth.label],
    [num(a.best.count), 'my record for a single day,', nice(a.best.date)],
  ];
  tiles.forEach(([big, l1, l2, hot], i) => {
    const x = PAD + i * (tw + 16);
    b += `<g class="u" ${delay(i * 90)}><rect x="${x}" y="${ty}" width="${tw}" height="${th}" rx="12" fill="${hot ? t.accent : t.tile}" stroke="${hot ? t.accent : t.border}"/>
<text x="${x + 20}" y="${ty + 60}" class="s" font-size="46" font-weight="700" letter-spacing="-1.5" fill="${hot ? t.ink : t.text}">${big}</text>
<text x="${x + 20}" y="${ty + 86}" class="m" font-size="11" fill="${hot ? t.ink : t.muted}" fill-opacity="${hot ? 0.75 : 1}">${esc(l1)}</text>
<text x="${x + 20}" y="${ty + 101}" class="m" font-size="11" fill="${hot ? t.ink : t.muted}" fill-opacity="${hot ? 0.75 : 1}">${esc(l2)}</text></g>`;
  });
  // streak strip + weekly sparkline
  const sy = 206, sh = 70;
  b += `<g class="u" ${delay(300)}><rect x="${PAD}" y="${sy}" width="${W - PAD * 2}" height="${sh}" rx="12" fill="${t.tile}" stroke="${t.border}"/>`;
  [[a.current, 'current streak'], [a.longest, 'longest streak']].forEach(([v, label], i) => {
    const x = PAD + 20 + i * 150;
    const vw = measure(String(v), 28, true);
    b += `<text x="${x}" y="${sy + 38}" class="s" font-size="28" font-weight="700" fill="${i ? t.text : t.strong}">${v}</text>
<text x="${x + vw + 6}" y="${sy + 38}" class="m" font-size="12" fill="${t.muted}">${v === 1 ? 'day' : 'days'}</text>
<text x="${x}" y="${sy + 56}" class="m" font-size="11" fill="${t.muted}">${label}</text>`;
  });
  const gx = PAD + 330, gw = W - PAD - 20 - gx, gy = sy + 14, gh = sh - 26;
  const max = Math.max(1, ...a.weekly);
  const pts = a.weekly.map((v, i) => [gx + (i / (a.weekly.length - 1)) * gw, gy + gh - (v / max) * gh]);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('');
  b += `<line x1="${gx - 14}" y1="${sy + 14}" x2="${gx - 14}" y2="${sy + sh - 14}" stroke="${t.border}"/>
<defs><linearGradient id="sp" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${t.strong}" stop-opacity=".35"/><stop offset="1" stop-color="${t.strong}" stop-opacity="0"/></linearGradient></defs>
<path class="f" ${delay(700)} d="${line}L${gx + gw},${gy + gh}L${gx},${gy + gh}Z" fill="url(#sp)"/>
<path class="draw" pathLength="1" d="${line}" fill="none" stroke="${t.strong}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
<circle cx="${pts.at(-1)[0]}" cy="${pts.at(-1)[1]}" r="3.5" fill="${t.strong}"/>
<text x="${gx}" y="${sy + sh - 3}" class="m" font-size="9" fill="${t.muted}">contributions per week · last 12 months</text></g>`;
  return frame(t, W, H, `${num(a.total)} contributions in the last year`, b);
}

function heatmap(t, data) {
  const months = cfg.heatmapMonths ?? 3, weeks = data.weeks.slice(-Math.round(months * 4.35));
  const today = ymd(new Date());
  const shown = weeks.flat().filter((d) => d.date <= today);
  const total = shown.reduce((s, d) => s + d.count, 0);
  const nz = shown.map((d) => d.count).filter(Boolean).sort((x, y) => x - y);
  const q = (p) => nz[Math.min(nz.length - 1, Math.floor(p * nz.length))] ?? 1;
  const cut = [q(0.25), q(0.5), q(0.75)];
  const level = (c) => (!c ? 0 : c <= cut[0] ? 1 : c <= cut[1] ? 2 : c <= cut[2] ? 3 : 4);
  const gap = 6, cell = 34, cw = (W - PAD * 2 - gap * (weeks.length - 1)) / weeks.length, gridW = W - PAD * 2, x0 = PAD, y0 = 96;
  const H = y0 + 7 * cell + 6 * gap + 52;
  const big = num(total);
  let b = `<text x="${x0}" y="50" class="s" font-size="22" font-weight="700" fill="${t.strong}">${big}</text>
<text x="${x0 + measure(big, 22, true) + 8}" y="50" class="s" font-size="17" font-weight="700" fill="${t.text}">contributions in the last ${months} months</text>`;
  let lastLabelCol = -9, lastMonth = '';
  weeks.forEach((wk, c) => {
    const m = wk[0].date.slice(5, 7);
    if (m !== lastMonth) {
      if (c - lastLabelCol >= 3) { b += `<text x="${x0 + c * (cw + gap)}" y="${y0 - 12}" class="m" font-size="11" fill="${t.muted}">${MONTHS[+m - 1].slice(0, 3)}</text>`; lastLabelCol = c; }
      lastMonth = m;
    }
    b += `<g class="f" ${delay(c * 60)}>`;
    wk.forEach((d) => {
      if (d.date > today) return;
      const r = new Date(d.date + 'T00:00:00Z').getUTCDay();
      const x = x0 + c * (cw + gap), y = y0 + r * (cell + gap), L = level(d.count);
      b += `<rect x="${x}" y="${y}" width="${cw.toFixed(1)}" height="${cell}" rx="7" fill="${t.heat[L]}"><title>${d.count} on ${nice(d.date)}</title></rect>`;
      if (d.count) {
        const fs = d.count >= 1000 ? 11 : 13;
        b += `<text x="${x + cw / 2}" y="${y + cell / 2 + fs * 0.36}" text-anchor="middle" class="m" font-size="${fs}" font-weight="${L >= 3 ? 700 : 400}" fill="${t.heatText[L]}">${d.count}</text>`;
      }
    });
    b += '</g>';
  });
  const fy = H - 24;
  b += `<text x="${x0}" y="${fy}" class="m" font-size="10" fill="${t.muted}">contributions per day</text>`;
  const lx = x0 + gridW - (5 * 14 + 4 * 4) - 34;
  b += `<text x="${lx - 8}" y="${fy}" text-anchor="end" class="m" font-size="10" fill="${t.muted}">less</text>`;
  t.heat.forEach((c, i) => { b += `<rect x="${lx + i * 18}" y="${fy - 10}" width="13" height="13" rx="3" fill="${c}"/>`; });
  b += `<text x="${lx + 5 * 18 + 4}" y="${fy}" class="m" font-size="10" fill="${t.muted}">more</text>`;
  return frame(t, W, H, `${big} contributions in the last ${months} months`, b);
}

function terminal(t) {
  const T = cfg.terminal, lh = 30, x = PAD + 24;
  const lines = [['cmd', 'whoami'], ...T.whoami.map((l, i) => [i ? 'out' : 'bold', l]), ['gap'], ['cmd', 'cat now.txt'], ...T.now.map((l) => ['item', l]), ['gap'], ['prompt']];
  let y = 86, at = 0.4, b = '';
  const H = 64 + lines.reduce((s, [k]) => s + (k === 'gap' ? 12 : lh), 0) + 18;
  b += `<line x1="0" y1="46" x2="${W}" y2="46" stroke="${t.border}"/>
${['#FF5F57', t.muted, t.accent].map((c, i) => `<circle cx="${PAD + i * 18}" cy="23" r="6" fill="${c}" fill-opacity="${i === 1 ? 0.5 : 1}"/>`).join('')}
<text x="${W / 2}" y="27" text-anchor="middle" class="m" font-size="12" fill="${t.muted}">${esc(T.host)}</text>`;
  lines.forEach(([k, txt], i) => {
    if (k === 'gap') { y += 12; return; }
    if (k === 'prompt') { b += `<text x="${x}" y="${y}" class="m" font-size="16" font-weight="700" fill="${t.strong}">$</text><rect class="blink" x="${x + 18}" y="${y - 14}" width="9" height="18" fill="${t.strong}"/>`; return; }
    const full = (k === 'cmd' ? '$ ' : k === 'item' ? '→ ' : '') + txt;
    const w = mono(full, 16) + 6, dur = k === 'cmd' ? Math.max(0.35, txt.length * 0.06) : 0.25;
    const tot = (at + dur).toFixed(2), kt = (at / (at + dur)).toFixed(3);
    // typing effect: a mask that grows over each line (falls back to fully visible)
    b += `<clipPath id="c${i}"><rect x="${x - 2}" y="${y - 20}" width="${w}" height="28"><animate attributeName="width" values="0;0;${w}" keyTimes="0;${kt};1" dur="${tot}s" fill="freeze"/></rect></clipPath>
<g clip-path="url(#c${i})"><text x="${x}" y="${y}" class="m" font-size="16" xml:space="preserve">`;
    if (k === 'cmd') b += `<tspan fill="${t.strong}" font-weight="700">$ </tspan><tspan fill="${t.text}" font-weight="700">${esc(txt)}</tspan>`;
    else if (k === 'item') b += `<tspan fill="${t.muted}">→ </tspan><tspan fill="${t.text}">${esc(txt)}</tspan>`;
    else b += `<tspan fill="${k === 'bold' ? t.text : t.muted}" font-weight="${k === 'bold' ? 700 : 400}">${esc(txt)}</tspan>`;
    b += `</text></g>`;
    at += dur + (k === 'cmd' ? 0.25 : 0.12); y += lh;
  });
  return frame(t, W, H, `whoami: ${T.whoami.join(' ')}`, b);
}

function role(t) {
  const R = cfg.role, n = R.steps.length;
  const head = shape(R.headline, PAD, 104, 32);
  const lines = wrap(R.text, 16, W - PAD * 2);
  let y = 142;
  let b = `<text x="${PAD}" y="50" class="m" font-size="12" font-weight="700" letter-spacing="1" fill="${t.strong}">${esc(R.eyebrow.toUpperCase())}</text>
<path class="u" d="${head.d}" fill="${t.text}"/>`;
  lines.forEach((l) => { b += `<text x="${PAD}" y="${y}" class="s" font-size="16" fill="${t.muted}">${esc(l)}</text>`; y += 25; });
  y += 14;
  b += `<text x="${PAD}" y="${y}" class="m" font-size="11" fill="${t.muted}">${esc(R.stepsLabel)}</text>`;
  const sy = y + 14, gap = 10, sw = (W - PAD * 2 - gap * (n - 1)) / n, sh = 66;
  R.steps.forEach(([name, sub], i) => {
    const sx = PAD + i * (sw + gap);
    b += `<g class="u" ${delay(i * 70)}><rect x="${sx}" y="${sy}" width="${sw}" height="${sh}" rx="10" fill="${t.tile}" stroke="${t.border}"/>
<text x="${sx + 14}" y="${sy + 26}" class="m" font-size="11" fill="${t.muted}">${String(i + 1).padStart(2, '0')}</text>
<text x="${sx + 36}" y="${sy + 26}" class="m" font-size="14" font-weight="700" fill="${t.text}">${esc(name)}</text>
<text x="${sx + 14}" y="${sy + 49}" class="m" font-size="10" fill="${t.muted}">${esc(sub)}</text></g>`;
  });
  // highlight walks through the steps, like a feature moving down the pipeline
  const xs = R.steps.map((_, i) => (PAD + i * (sw + gap) - 1).toFixed(1));
  b += `<rect x="${xs[3]}" y="${sy - 1}" width="${(sw + 2).toFixed(1)}" height="${sh + 2}" rx="11" fill="none" stroke="${t.strong}" stroke-width="2">
<animate attributeName="x" values="${xs.join(';')}" dur="${n * 1.2}s" calcMode="discrete" repeatCount="indefinite"/></rect>`;
  return frame(t, W, sy + sh + 30, `${R.eyebrow}. ${R.headline}. ${R.text}`, b);
}

function featured(t) {
  const F = cfg.featured;
  const name = shape(F.name, PAD, 108, 44);
  const lines = wrap(F.text, 16, W - PAD * 2);
  let y = 148, b = `<text x="${PAD}" y="50" class="m" font-size="12" font-weight="700" letter-spacing="1" fill="${t.strong}">${esc(F.eyebrow.toUpperCase())}</text>
<path class="u" d="${name.d}" fill="${t.text}"/>
<circle class="pulse" cx="${(PAD + name.w + 16).toFixed(1)}" cy="78" r="6" fill="${t.strong}"/>`;
  lines.forEach((l) => { b += `<text x="${PAD}" y="${y}" class="s" font-size="16" fill="${t.muted}">${esc(l)}</text>`; y += 25; });
  const ty = y + 8, n = F.tiles.length, gap = 14, tw = (W - PAD * 2 - gap * (n - 1)) / n, th = 96;
  F.tiles.forEach(([big, label], i) => {
    const tx = PAD + i * (tw + gap), hot = i === 0;
    const ls = wrap(label, 12.5, tw - 36);
    b += `<g class="u" ${delay(150 + i * 90)}><rect x="${tx}" y="${ty}" width="${tw}" height="${th}" rx="12" fill="${hot ? t.accent : t.tile}" stroke="${hot ? t.accent : t.border}"/>
<text x="${tx + 18}" y="${ty + 44}" class="s" font-size="34" font-weight="700" letter-spacing="-1" fill="${hot ? t.ink : t.text}">${esc(big)}</text>
${ls.map((l, j) => `<text x="${tx + 18}" y="${ty + 68 + j * 15}" class="s" font-size="12.5" fill="${hot ? t.ink : t.muted}" fill-opacity="${hot ? 0.75 : 1}">${esc(l)}</text>`).join('')}</g>`;
  });
  return frame(t, W, ty + th + 28, `${F.eyebrow}: ${F.name}. ${F.text}`, b);
}


function stack(t) {
  const cx0 = PAD + 116, chipH = 26;
  let y = 72, b = `<text x="${PAD}" y="46" class="s" font-size="19" font-weight="700" fill="${t.text}">Toolbox</text>`;
  cfg.stack.forEach((g, gi) => {
    b += `<g class="u" ${delay(gi * 90)}><text x="${PAD}" y="${y + 17}" class="m" font-size="11" letter-spacing=".8" fill="${t.muted}">${esc(g.group.toUpperCase())}</text>`;
    let x = cx0;
    g.items.forEach((it) => {
      const w = mono(it, 12) + 22;
      if (x + w > W - PAD) { x = cx0; y += chipH + 8; }
      b += `<rect x="${x}" y="${y}" width="${w}" height="${chipH}" rx="6" fill="${t.tile}" stroke="${t.border}"/><text x="${x + 11}" y="${y + 17}" class="m" font-size="12" fill="${t.text}">${esc(it)}</text>`;
      x += w + 8;
    });
    b += '</g>';
    y += chipH + 14;
  });
  return frame(t, W, y + 14, 'Tools I use', b);
}

// ───────────────────────── readme ─────────────────────────
const pic = (name, alt, attrs = 'width="100%"') =>
  `<picture><source media="(prefers-color-scheme: dark)" srcset="./assets/${name}-dark.svg"><source media="(prefers-color-scheme: light)" srcset="./assets/${name}-light.svg"><img alt="${esc(alt)}" src="./assets/${name}-dark.svg" ${attrs}></picture>`;
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function readme(links) {
  const btns = links.map((l) => `<a href="${esc(l.url)}">${pic('btn-' + slug(l.label), l.label, 'height="40"')}</a>`).join('\n  ');
  return `<!-- Generated by scripts/generate.mjs — edit config.json, not this file. -->
<div align="center">

${pic('hero', `Hi, I'm ${cfg.firstName}. ${cfg.tagline}`)}

  ${btns}

${pic('terminal', 'whoami')}

${pic('role', cfg.role.headline)}

${pic('featured', 'Featured project: ' + cfg.featured.name)}

${pic('stats', 'My GitHub numbers')}

${pic('heatmap', `Contributions in the last ${cfg.heatmapMonths ?? 3} months`)}

${pic('stack', 'Tools I use')}

<sub>Every card here is drawn by my own script and redrawn every night by a GitHub Action. No third-party stat widgets.</sub>

</div>
`;
}

// ───────────────────────── main ─────────────────────────
const data = DEMO ? fakeData() : await fetchReal();
const a = analyse(data);
const links = cfg.links.filter((l) => l.url);
for (const [name, t] of Object.entries(THEMES)) {
  const write = (f, s) => fs.writeFileSync(path.join(OUT, `${f}-${name}.svg`), s);
  write('hero', hero(t));
  write('stats', stats(t, a));
  write('heatmap', heatmap(t, data));
  write('terminal', terminal(t));
  write('role', role(t));
  write('featured', featured(t));
  write('stack', stack(t));
  for (const l of links) write('btn-' + slug(l.label), button(t, l));
}
fs.writeFileSync(path.join(ROOT, 'README.md'), readme(links));
console.log(`Done. ${num(a.total)} contributions · streak ${a.current} (best ${a.longest}) · ${links.length} buttons${DEMO ? ' · DEMO DATA' : ''}`);

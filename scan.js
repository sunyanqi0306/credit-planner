// 把圖片讀出來的字，整理成課程。純計算，不碰畫面
import { norm, infer, baseOf } from './engine.js';
import { REQUIRED } from './data.js';
import { T, S } from './fold.js';

const MAP = new Map([...T].map((c, i) => [c, [...S][i]]));
// 比對用的寫法：去標點，繁簡和長得像的字統一
export const fold = s => [...norm(String(s ?? '')).replace(/^[0o](?=[^a-z\d]|ai)/, '').replace(/^[通适][識识城域战]?[:：.]/, '').replace(/[^\p{L}\p{N}]/gu, '')].map(c => MAP.get(c) || c).join('');

// 名稱 a 在讀到的字 b 裡有多像。b 後面多出來的手寫字只扣一點分
function like(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) { const n = [i]; for (let j = 1; j <= b.length; j++) n[j] = Math.min(row[j] + 1, n[j - 1] + 1, row[j - 1] + (a[i - 1] !== b[j - 1])); row = n; }
  let best = -1; row.forEach((d, j) => { const s = 1 - d / a.length - 0.35 * (b.length - j) / b.length; if (s > best) best = s; }); return best - Math.max(0, a.length - b.length) * .15; // 辨識很少漏字，課名比較長時多扣分
}
const books = new WeakMap();
function book(courses) {
  if (!books.has(courses)) {
    const m = new Map(), put = (name, cr) => { const k = fold(name); if (!k) return; if (m.has(k)) m.get(k).crs.add(cr); else m.set(k, { name, k, cr, crs: new Set([cr]) }); };
    for (const r of REQUIRED) if (!r.half) put(r.name.replace('（運算程設領域）', ''), r.cr);
    for (const c of courses) put(c.name.replace(/^[0０]\s*/, '').replace(/^通識：/, '').replace(/^[0０]\s*/, ''), c.cr);
    books.set(courses, [...m.values()]);
  }
  return books.get(courses);
}
// 找課表裡最像的課名。score 1 是完全一樣
export function closest(text, courses) {
  const b = fold(text); if (b.length < 2) return null; let best = null;
  for (const x of book(courses)) { if (x.k.length > b.length * 1.7 + 1) continue; const s = x.k === b ? 1 : like(x.k, b) - 0.001; if (!best || s > best.score) best = { ...x, score: s }; }
  return best;
}

/* 位置 */
const prep = boxes => boxes.map(({ text, box: p, mean = 0 }) => {
  const mid = k => p.reduce((a, q) => a + q[k], 0) / 4, w = Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]), h = Math.hypot(p[3][0] - p[0][0], p[3][1] - p[0][1]);
  return { t: String(text).trim(), q: mean, x: mid(0), y: mid(1), w, h, l: (p[0][0] + p[3][0]) / 2, r: (p[1][0] + p[2][0]) / 2, k: (p[1][1] - p[0][1]) / (p[1][0] - p[0][0] || 1) };
}).filter(b => b.t);
const median = l => [...l].sort((a, b) => a - b)[l.length >> 1];
// 往左或往右找同一列的下一格。紙有皺摺時，每走一格就重新對準
function step(all, from, dir, slope) {
  let best = null;
  for (const b of all) { const dx = (b.x - from.x) * dir; if (b === from || dx < 4 || (dir > 0 ? b.l < from.r - b.h * .6 : b.r > from.l + b.h * .6)) continue;
    const off = Math.abs(b.y - from.y - slope(from, b) * (b.x - from.x)); if (off < Math.min(b.h, from.h) * .55 && (!best || dx < best.dx)) best = { b, dx }; }
  return best?.b;
}

/* 抵免學科確認單 */
const KIND = /^[\d]?[\s\-—–一~.]*[小]?[\s.]*(校必|院必|系必|亲必|糸必|組必|通[識识城域战]|[選选退][修])/;
const STAT = /^[抵免兑兌][修俢悠俯脩]/;
const kindOf = s => /校必/.test(s) ? 'school' : /院必/.test(s) ? 'college' : /^\d.{0,2}通/.test(s) ? 'gen' : 'free';
export function sheetRows(boxes) {
  const all = prep(boxes), long = all.filter(b => b.w > b.h * 3), out = [];
  // 用附近比較長的字推估紙張這一帶的斜度
  const slope = (a, b) => { const y = (a.y + b.y) / 2, x = (a.x + b.x) / 2, near = [...long].sort((p, q) => Math.hypot(p.x - x, p.y - y) - Math.hypot(q.x - x, q.y - y)).slice(0, 5); return near.length ? median(near.map(b => b.k)) : 0; };
  const free = all.filter(b => /^[免兑兌]/.test(b.t) && STAT.test(b.t));
  for (const a of all) {
    const m = a.t.match(KIND); if (!m || /別|别/.test(a.t) || (/通/.test(m[0]) && !/^\d/.test(a.t)) || /^[:：]/.test(a.t.slice(m[0].length))) continue;
    let name = a.t.slice(m[0].length).trim(), at = a; if (name.length > 0 && name.length < 3) name = '';
    if (!name) { at = step(all, a, 1, slope); if (!at) continue; name = at.t; }
    if (/抵免|學科|学科/.test(name) || !/\p{L}{2}/u.test(name)) continue;
    let cr = 0, from = '', b = at, mine = true;
    for (let i = 0; i < 5 && (b = step(all, b, 1, slope)); i++) { if (!cr && /^[1-9]$/.test(b.t)) cr = +b.t; else if (/\p{L}{3}/u.test(b.t) && (cr || b.x > a.x + (at.r - a.x) * 1.6)) { from = b.t; break; } }
    let w = a, waive = false, known = false; for (let i = 0; i < 7 && (w = step(all, w, -1, slope)); i++) if (free.includes(w)) known = waive = true;
    out.push({ name, q: at.q, cr, from, waive, known, kind: kindOf(m[0]), y: a.y - slope(a, a) * a.x });
  }
  // 抵修／免修那一欄和課程數量相同時，照上下順序對
  const st = all.filter(b => STAT.test(b.t)).map(b => ({ b, y: b.y })).sort((a, b) => a.y - b.y);
  if (st.length === out.length) out.sort((a, b) => a.y - b.y).forEach((r, i) => { r.waive = free.includes(st[i].b); r.known = true; });
  return out.sort((a, b) => a.y - b.y).map(({ y, ...r }) => r);
}
// 對回正式課名。why 有字的要請使用者核對
export function snapExempt(rows, courses) {
  const seen = new Set();
  return rows.map(r => {
    const m = closest(r.name, courses), ok = m && m.score >= (r.q >= .95 ? .72 : .5), sureName = ok && m.score >= .72, name = ok ? m.name : String(r.name).replace(/^[0O]\s*/, '').slice(0, 60), cr = sureName ? (m.crs.has(r.cr) ? r.cr : r.kind === 'gen' && m.crs.has(2) ? 2 : m.cr) : r.cr >= 1 && r.cr <= 12 ? r.cr : ok ? m.cr : 2;
    const kind = r.kind === 'free' ? undefined : r.kind, go = cat => infer({ name, cr, waive: r.waive === true, from: r.from, cat, dom: r.dom }, courses); let x = go(kind);
    if (r.kind === 'free' && x.cat === 'gen') x = go('outside'); // 單子上寫選修或系必，就不是通識
    const dup = seen.has(fold(name)); seen.add(fold(name));
    return { ...x, dup, why: dup ? '重複，可能是單子上劃掉的那一筆' : !sureName ? '課表裡找不到一樣的課名' : r.known === false && /體育/.test(name) ? '看不清楚是抵修還是免修' : r.cr && r.cr !== cr ? '學分可能不同' : '', read: String(r.name).slice(0, 60) };
  });
}

/* 週課表 */
const DAY = /^(?:星期|禮拜|礼拜|週|周|[(（])?([一二三四五六日天])[)）]?$/, EN = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const dayOf = t => { const m = t.replace(/\s/g, '').match(DAY); if (m) return '日一二三四五六'.indexOf(m[1] === '天' ? '日' : m[1]); return EN.indexOf(t.toLowerCase().replace(/\W/g, '').slice(0, 3)); };
const fit = pts => { const n = pts.length, mx = pts.reduce((a, p) => a + p[0], 0) / n, my = pts.reduce((a, p) => a + p[1], 0) / n, k = pts.reduce((a, p) => a + (p[0] - mx) * (p[1] - my), 0) / (pts.reduce((a, p) => a + (p[0] - mx) ** 2, 0) || 1); return { k, c: my - k * mx, err: Math.max(...pts.map(p => Math.abs(p[1] - my - k * (p[0] - mx)))) }; };
// 讀出表頭的星期、左邊的節次，再把格子裡的字分成一門一門
// min：多像才換成正式課名。別校的課表要調高，才不會硬改成世新的課
export function gridRows(boxes, courses, lines, min = .72) {
  const all = prep(boxes); let head = null;
  for (const a of all) if (dayOf(a.t) >= 0) { const row = all.filter(b => dayOf(b.t) >= 0 && Math.abs(b.y - a.y) < Math.max(a.h, b.h) * 1.6); const uniq = [...new Map(row.map(b => [dayOf(b.t), b])).values()]; if (uniq.length >= 3 && (!head || uniq.length > head.length)) head = uniq; }
  if (!head) return { grid: false, rows: [] };
  const ax = [0, 7].map(s => { const d = b => dayOf(b.t) || s, f = fit(head.map(b => [d(b), b.x])); return { ...f, s }; }).filter(f => f.k > 0).sort((a, b) => a.err - b.err)[0];
  if (!ax || ax.err > ax.k * .4) return { grid: false, rows: [] };
  // 每欄寬度可能不同，所以用表頭實際的位置，沒讀到的再推估
  const known = head.map(b => [dayOf(b.t) || ax.s, b.x]).sort((a, b) => a[0] - b[0]), pos = new Map(known);
  for (let d = ax.s === 7 ? 1 : 0; d <= (ax.s === 7 ? 7 : 6); d++) if (!pos.has(d)) { const p = known.filter(k => k[0] < d).at(-1), q = known.find(k => k[0] > d); if (p && q) pos.set(d, p[1] + (q[1] - p[1]) * (d - p[0]) / (q[0] - p[0])); else if (d <= 5) pos.set(d, ax.c + ax.k * d); }
  const cx = [...pos].sort((a, b) => a[1] - b[1]), gap = i => Math.min(i ? cx[i][1] - cx[i - 1][1] : Infinity, i < cx.length - 1 ? cx[i + 1][1] - cx[i][1] : Infinity);
  const top = Math.max(...head.map(b => b.y)), x0 = Math.min(ax.c + ax.k, ...head.map(b => b.x)) - ax.k * .5; // 表頭漏讀星期一也要算進去
  const per = all.filter(b => b.x < x0 && b.y > top).map(b => ({ b, m: b.t.replace(/\s/g, '').match(/^第?(\d{1,2})(?:節|节)?(?:[(（]?\d{1,2}[:：]\d\d.*)?$/) })).filter(x => x.m && +x.m[1] >= 1 && +x.m[1] <= 15).map(x => [+x.m[1], x.b.y]);
  const seq = [...new Map(per.map(p => [p[0], p])).values()].sort((a, b) => a[1] - b[1]).filter((p, i, l) => !i || p[0] > l[i - 1][0]);
  const py = seq.length >= 3 ? fit(seq) : null;
  const at = y => { if (!py) return 0; const i = seq.reduce((b, p, i) => Math.abs(p[1] - y) < Math.abs(seq[b][1] - y) ? i : b, 0), near = seq[i]; return Math.abs(near[1] - y) < py.k * .6 ? near[0] : Math.round((y - py.c) / py.k); };
  // 有格線時，用格子的上下緣判斷從第幾節到第幾節
  const span = (d, ya, yb) => { if (!lines || !py) return null; const i = cx.findIndex(c => c[0] % 7 === d), m = cx[i][1], l = lines(m - gap(i) * .3, m + gap(i) * .3), t = l.filter(y => y < ya).at(-1), u = l.find(y => y > yb); if (t === undefined || u === undefined) return null; const p = seq.filter(q => q[1] > t && q[1] < u).map(q => q[0]); return p.length ? [Math.min(...p), Math.max(...p)] : null; };
  const cols = new Map();
  for (const b of all) { if (b.y <= top + b.h * .5 || b.x < x0) continue; const i = cx.reduce((m, c, j) => Math.abs(c[1] - b.x) < Math.abs(cx[m][1] - b.x) ? j : m, 0); if (Math.abs(cx[i][1] - b.x) > gap(i) * .75) continue; // 不在任何一天的欄位裡，例如「非同步遠距」
    if (py && (b.y < seq[0][1] - py.k * (seq[0][0] - 1 + .8) || (seq.length >= 6 && b.y > seq.at(-1)[1] + py.k * 1.2))) continue; const k = cx[i][0] % 7; if (!cols.has(k)) cols.set(k, []); cols.get(k).push(b); }
  const rows = [];
  for (const [day, l] of cols) {
    l.sort((a, b) => a.y - b.y); let g = [];
    const flush = () => { if (g.length) { const c = cell(g, day, at, courses, min), p = c.length === 1 && span(day, g[0].y - g[0].h / 2, g.at(-1).y + g.at(-1).h / 2); if (p) { c[0].from = p[0]; c[0].to = p[1]; c[0].exact = true; } rows.push(...c); } g = []; };
    for (const b of l) { const p = g.at(-1); if (p && b.y - p.y > Math.max(p.h, b.h) * 2.1) flush(); g.push(b); }
    flush();
  }
  // 連續幾節都寫同一門課時，合併成一段
  const merged = [];
  for (const r of rows.sort((a, b) => a.day - b.day || a.from - b.from)) { const p = merged.find(p => p.day === r.day && p.key === r.key && r.from <= p.to + 1); if (p && r.from) { p.to = Math.max(p.to, r.to); p.room ||= r.room; } else merged.push(r); }
  return { grid: true, periods: !!py, rows: merged };
}
const ROOM = /^[A-Z]{1,3}\s?-?\d{2,4}[A-Z]?$/i, bare = t => t.replace(/\s*[(（]?\s*[每單双雙]?[週周]?\s*[)）]?$/, ''), WEEK = /^[(（]?[每單双雙]?[週周]?[)）]$|^[(（]?[每單双雙][週周]?$/;
function cell(g, day, at, courses, min) {
  g = g.filter(b => !WEEK.test(b.t)).map(b => ROOM.test(bare(b.t)) ? { ...b, t: bare(b.t) } : b); if (!g.length) return [];
  // 課名可能折成兩三行。找最像正式課名的連續幾行，一格裡可以有好幾門
  const out = [], used = new Set(), cand = [];
  for (let i = 0; i < g.length; i++) for (let n = 1; n <= 3 && i + n <= g.length; n++) { const t = g.slice(i, i + n).map(b => b.t).join(''), m = closest(t, courses); if (m && m.score >= min && m.k.length >= 2) cand.push({ i, n, m, v: m.score + n * .02 + Math.min(m.k.length, 8) * .01 }); }
  for (const c of cand.sort((a, b) => b.v - a.v)) { const ids = Array.from({ length: c.n }, (_, j) => c.i + j); if (ids.some(i => used.has(i))) continue; ids.forEach(i => used.add(i)); out.push({ ...c, name: c.m.name, sure: true }); }
  const rest = g.map((b, i) => ({ b, i })).filter(x => !used.has(x.i));
  if (!out.length) { const f = rest.find(x => /\p{L}{2}/u.test(x.b.t) && !ROOM.test(x.b.t) && !/^\d/.test(x.b.t)); if (!f) return []; let name = f.b.t, n = 1; const nx = g[f.i + 1]; if (nx && f.b.w > 5 * f.b.h && /^\p{L}/u.test(nx.t) && !ROOM.test(nx.t) && nx.t.length > 3) { name += nx.t; n = 2; } used.add(f.i); if (n > 1) used.add(f.i + 1); out.push({ i: f.i, n, name, sure: false }); }
  out.sort((a, b) => a.i - b.i);
  return out.map((o, j) => { const end = out[j + 1]?.i ?? g.length, mine = g.slice(o.i, end), y = out.length === 1 ? (g[0].y + g.at(-1).y) / 2 : g[o.i].y, p = Math.max(0, Math.min(15, at(y)));
    const top = Math.max(0, Math.min(15, at(out.length === 1 ? g[0].y : g[o.i].y))), bot = Math.max(top, Math.min(15, at(mine.at(-1).y)));
    const other = mine.slice(o.n).map(b => b.t); return { name: o.name, key: fold(o.name), day, from: top || p, to: bot || p, room: other.find(t => ROOM.test(t)) || '', teacher: other.find(t => /^\p{Script=Han}{2,4}$/u.test(t)) || '', sure: o.sure }; });
}
// 沒有表格時，從整張圖找課程簡碼或課名
export function listRows(boxes, courses) {
  const all = prep(boxes), byCode = new Map(courses.map(c => [c.code.replace(/-/g, ''), c])), out = [], seen = new Set();
  const line = a => all.filter(b => b !== a && Math.abs(b.y - a.y - a.k * (b.x - a.x)) < a.h * .7).map(b => b.t);
  for (const a of all.sort((p, q) => p.y - q.y)) {
    const m0 = a.t.toUpperCase().match(/([A-Z]{3,4})\W*([A-Z0-9]{3,4})\W*(\d\d)\W*([A-Z]\d)(?![A-Z0-9])/), c = m0 && byCode.get(m0.slice(1).join('')); if (c) { if (!seen.has(c.name)) { seen.add(c.name); out.push({ name: c.name, code: c.code, sure: true }); } continue; }
    const m = closest(a.t, courses); if (m && m.score >= .8 && m.k.length >= 3 && !seen.has(m.name)) { seen.add(m.name); const l = line(a); out.push({ name: m.name, teacher: l.find(t => /^\p{Script=Han}{2,4}$/u.test(t) && courses.some(c => c.t.some(n => fold(n) === fold(t)))) || '', sure: m.score >= .9 }); }
  }
  // 同一門課同時讀到簡碼和課名時，留有簡碼的
  return out.filter(r => r.code || !out.some(o => o.code && fold(o.name) === fold(r.name)));
}
// 讀到的課 → 這學期的哪一班。同名好幾班時，用星期、節次、老師、教室判斷
export function sectionsOf(r, courses) {
  const own = r.code && courses.find(c => c.code === r.code); if (own) return { list: [own], tie: false, p: 9 };
  const m = closest(r.name, courses); if (!m || m.score < .72) return { list: [], tie: false, p: 0 };
  const pts = c => (r.day >= 0 && c.s.some(s => s[0] === r.day) ? 2 : 0) + (r.day >= 0 && r.from && c.s.some(s => s[0] === r.day && s[1] <= r.to && r.from <= s[2]) ? 4 : 0) + (r.teacher && c.t.some(t => like(fold(t), fold(r.teacher)) > .6) ? 3 : 0) + (r.room && c.s.some(s => norm(s[3]) === norm(r.room)) ? 2 : 0);
  const l = courses.filter(c => fold(c.name) === m.k).map(c => ({ c, p: pts(c) })).sort((a, b) => b.p - a.p);
  return { list: l.map(x => x.c), tie: l.length > 1 && l[0].p === l[1].p, p: l[0]?.p ?? 0 };
}

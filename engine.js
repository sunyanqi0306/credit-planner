import { CATS, DOMAINS, REQUIRED, PRODUCTION, ELECTIVES } from './data.js';

export const norm = s => s.normalize('NFKC').replace(/\s/g, '').replace(/^0(?=\D)/, '').replace(/^通識:/, '').replace(/^0(?=\D)/, '').toLowerCase();
export const baseOf = code => code.split('-').slice(0, 2).join('');
const isAI = c => /^校必「AI/.test(c.note);

// 這門課對這位學生算哪一類。sure=false 代表要請系辦確認
export function classify(c) {
  if (isAI(c)) return { cat: 'school', sure: true };
  const b = baseOf(c.code), q = REQUIRED.find(r => r.base === b);
  if (q) return { cat: q.cat, sure: true };
  if (ELECTIVES.has(b)) return { cat: 'elective', sure: true };
  if (c.sel === '通') {
    const m = c.note.match(/(人文素養|社會科學|自然與資訊|運動與健康|特色通識|語文通識)領域/);
    return { cat: 'gen', dom: m?.[1], zh: /中國語文/.test(c.note), sure: !!m };
  }
  return { cat: 'outside', sure: !b.startsWith('RTF') };
}

// 課程 → 學分紀錄。st：done 已抵免、now 修習中、plan 預選
export function toRecord(c, term, st, over = {}) {
  const k = classify(c), base = baseOf(c.code), half = c.full ? (term === 1 ? 'a' : 'b') : '';
  return { id: c.code, name: c.name, cr: c.cr, st, base, half, ...k, req: isAI(c) ? 'A2200' : REQUIRED.find(r => r.id === base + half)?.id, ...over };
}

export function summarize(recs, { pe = false } = {}) {
  const cats = CATS.map(c => {
    const o = { ...c, done: 0, now: 0, plan: 0, waive: 0 };
    for (const r of recs) if (r.cat === c.id) { o[r.st || 'done'] += r.cr; o.waive += r.waive || 0; }
    const sum = o.done + o.now + o.plan + o.waive;
    o.left = Math.max(0, o.need - sum); o.over = Math.max(0, sum - o.need);
    return o;
  });
  const waive = cats.reduce((a, c) => a + c.waive, 0), over = cats.reduce((a, c) => a + c.over, 0);
  const gap = pe ? 0 : Math.max(0, waive - over); // 體育免修若不計學分，先用超出的學分補
  const g = recs.filter(r => r.cat === 'gen');
  return {
    cats, gap, left: cats.reduce((a, c) => a + c.left, 0) + gap,
    gen: { domains: [...new Set(g.map(r => r.dom).filter(Boolean))], zh: g.filter(r => r.zh && r.dom === '語文通識').reduce((a, r) => a + r.cr, 0) },
    production: PRODUCTION.filter(p => recs.some(r => r.base === p.base)).map(p => p.name),
  };
}

export const requiredLeft = recs => REQUIRED.filter(q => !recs.some(r => r.req === q.id));

const weeks = (a, b) => !((a === '單週' && b === '雙週') || (a === '雙週' && b === '單週'));
export const clash = (a, b) => a.s.some(x => b.s.some(y => x[0] === y[0] && x[1] <= y[2] && y[1] <= x[2] && weeks(x[4], y[4])));

// picks：同一學期選的課；base：之前學期的紀錄（抵免、修習中、先排好的）；term：1 上學期、2 下學期
export function warnings(c, { picks, base, term = 2 }) {
  const out = [], b = baseOf(c.code), me = toRecord(c, term, 'plan');
  const had = base.find(r => (me.req && r.req === me.req) || ((r.base || '') === b && (r.half || '') === me.half) || (!me.half && norm(r.name) === norm(c.name)));
  if (had) out.push({ k: 'dup', t: ({ now: '115-1 正在修', plan: '前面的學期已經排了' }[had.st] || '已經抵免') + `「${had.name}」` });
  for (const p of picks) if (p.code !== c.code) {
    if (baseOf(p.code) === b) out.push({ k: 'dup', t: `已選了同一門課的另一班（${p.code}）` });
    if (clash(p, c)) out.push({ k: 'clash', t: `和「${p.name.replace(/^[0０]\s*/, '')}」衝堂` });
  }
  if (c.full && term === 2 && !base.some(r => r.base === b && r.half === 'a')) out.push({ k: 'half', t: '全年課的下學期，前面還沒排上學期' });
  if (['RTF335', 'RTF391', 'RTF392'].includes(b) && !base.some(r => r.req === 'RTF246b')) out.push({ k: 'prereq', t: '擋修：要先修完電影攝製實務（上、下）' });
  if (b === 'RTF430' && !base.some(r => ['RTF335', 'RTF391', 'RTF392'].includes(r.base) && r.half === 'b')) out.push({ k: 'prereq', t: '擋修：要先修完大三製作課（論文或劇本畢業經老師同意除外）' });
  return out;
}

// 依學期順序累加。slots：[{ t, items: [{ c, over }] }]，t 例如 '1161'
export function timeline(start, slots) {
  let recs = [...start]; const per = {};
  for (const { t, items } of slots) {
    const term = +t[3], base = recs, cs = items.map(x => x.c), seen = new Set();
    const rows = items.map(({ c, over }) => {
      const r = toRecord(c, term, t === '1151' ? 'now' : 'plan', over), k = baseOf(c.code);
      const dup = seen.has(k) || warnings(c, { picks: [], base, term }).some(w => w.k === 'dup'); seen.add(k);
      return { c, r: { ...r, t, ...(dup && { cr: 0, dup, req: undefined }) }, w: warnings(c, { picks: cs, base, term }) };
    });
    recs = [...recs, ...rows.map(x => x.r)];
    per[t] = { rows, base, recs, term, cr: cs.reduce((a, c) => a + c.cr, 0), bad: cs.filter(c => cs.some(o => o !== c && clash(o, c))).length };
  }
  return { per, recs };
}

/* 匯入抵免資料 */
const TERM_IDS = ['1151', '1152', '1161', '1162', '1171', '1172'], okCat = c => CATS.some(x => x.id === c), str = (s, n) => String(s ?? '').trim().slice(0, n);
const HINT = [[/校必|校訂/, 'school'], [/院必|院訂/, 'college'], [/通識/, 'gen'], [/專業選修|系選/, 'elective'], [/外系/, 'outside'], [/組必|系必[＋+]組必/, 'major']];

// 依課名推測類別。給了明確類別就照給的
export function infer({ name, cr, waive, from = '', cat, dom }, courses) {
  const n = norm(name), out = { name: str(name, 60), from: str(from, 60), cr: waive ? 0 : cr, ...(waive && { waive: cr || 2 }) };
  const q = REQUIRED.find(r => !r.half && norm(r.name.replace('（運算程設領域）', '')) === n);
  const same = courses.filter(c => norm(c.name) === n), g = same.map(c => classify(c)).find(k => k.cat === 'gen'), el = same.find(c => classify(c).cat === 'elective');
  if (q && (!cat || cat === q.cat)) return { ...out, cat: q.cat, req: q.id };
  const c = cat || (el ? 'elective' : g ? 'gen' : 'outside');
  if (c === 'gen') { const d = dom || g?.dom; return { ...out, cat: c, ...(d && { dom: d }), ...(d === '語文通識' && (g ? g.zh : true) && { zh: true }) }; }
  return { ...out, cat: c, ...(c === 'elective' && el && { base: baseOf(el.code) }) };
}

const cleanItem = x => {
  const name = str(x?.name, 60), cr = Number(x?.cr), waive = Number(x?.waive) || 0;
  if (!name || !okCat(x.cat) || !(cr >= 0 && cr <= 12) || !(waive >= 0 && waive <= 12)) return null;
  return { name, from: str(x.from, 60), cr, cat: x.cat, ...(waive && { waive }), ...(x.cat === 'gen' && DOMAINS.includes(x.dom) && { dom: x.dom }), ...(x.zh === true && { zh: true }), ...(REQUIRED.some(r => r.id === x.req) && { req: x.req }), ...(/^[A-Z0-9]{3,12}$/.test(x.base) && { base: x.base }) };
};
const PAST = ['1131', '1132', '1141', '1142'], int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
// 歷史課表的一門課，只做紀錄，不算學分
export const cleanOld = d => {
  const name = str(d?.name, 60), cr = Number(d?.cr); if (!PAST.includes(d?.term) || !/^[A-Za-z0-9-]{3,24}$/.test(d.code) || !name || !(cr >= 0 && cr <= 12) || !Array.isArray(d.s)) return null;
  const s = d.s.slice(0, 10).filter(x => int(x?.d, 0, 6) && int(x.a, 1, 15) && int(x.b, x.a, 15)).map(x => ({ d: x.d, a: x.a, b: x.b, r: str(x.r, 20) }));
  return { k: 'old', term: d.term, code: d.code, name, cr, t: str(d.t, 40), s };
};
const cleanDoc = d => {
  if (d?.k === 'old') return cleanOld(d);
  if (d?.k === 'set') return { k: 'set', pe: d.pe === true, cap: d.cap >= 1 && d.cap <= 40 ? Math.round(d.cap) : 22, plan: d.plan === 'B' ? 'B' : 'A' };
  if (!['now', 'pick'].includes(d?.k) || !/^[A-Z0-9-]{5,24}$/.test(d.code)) return null;
  const term = d.term || '1152'; if (d.k === 'pick' && (!TERM_IDS.includes(term) || term === '1151' || !['A', 'B'].includes(d.plan))) return null;
  return { k: d.k, code: d.code, name: str(d.name, 60), ...(d.k === 'pick' && { plan: d.plan, term }), ...(okCat(d.cat) && { cat: d.cat, dom: DOMAINS.includes(d.dom) ? d.dom : '' }) };
};

export const docKey = (t, p, code) => t === '1151' ? 'now-' + code : t === '1152' ? `pick-${p}-${code}` : `pick-${p}-${t}-${code}`;
export const exportData = (items, docs) => JSON.stringify({ app: 'credit-planner', v: 1, exempt: items.map(({ id, st, ...x }) => x), docs: docs.filter(d => ['now', 'pick', 'set', 'old'].includes(d.k)) });

// 接受 APP 匯出的資料，或一行一門課的文字：課名，學分，類別，領域
export function parseImport(text, courses) {
  text = String(text).trim(); if (!text) return { error: '還沒有內容。' };
  if (/^[[{]/.test(text)) {
    let j; try { j = JSON.parse(text); } catch { return { error: '這段資料不完整，可能沒有全部複製到。請重新複製一次。' }; }
    const raw = Array.isArray(j) ? j : j.exempt; if (!Array.isArray(raw)) return { error: '這不是這個 APP 的資料。' };
    const items = raw.slice(0, 300).map(cleanItem), ds = Array.isArray(j.docs) ? j.docs.slice(0, 500).map(cleanDoc).filter(Boolean) : null;
    return { items: items.filter(Boolean), bad: items.filter(x => !x).length, docs: ds && ds.map(d => [d.k === 'set' ? 'settings' : d.k === 'old' ? `old-${d.term}-${d.code}` : docKey(d.k === 'now' ? '1151' : d.term, d.plan, d.code), d]) };
  }
  const items = [], wrong = [];
  for (const l of text.split(/\r?\n/).map(x => x.trim()).filter(Boolean).slice(0, 300)) {
    const [name, ...p] = l.split(/[,，\t]/).map(x => x.trim()), i = p.findIndex(x => /^\d+(\.\d)?(\s*學分)?$/.test(x)), cr = parseFloat(p[i]);
    if (!name || i < 0 || cr > 12) { wrong.push(l); continue; }
    const rest = p.filter((_, k) => k !== i), waive = rest.some(x => /免修/.test(x)), dom = DOMAINS.find(d => rest.includes(d)), hint = HINT.find(([r]) => rest.some(x => r.test(x) && !DOMAINS.includes(x)))?.[1];
    const from = rest.find(x => !/免修|抵修/.test(x) && x !== dom && !HINT.some(([r]) => r.test(x)) && !/^\d?-?(選修|系必)$/.test(x)) || '';
    items.push(infer({ name, cr, waive, from, cat: hint || (dom && 'gen'), dom }, courses));
  }
  return { items, bad: wrong.length, wrong, docs: null };
}

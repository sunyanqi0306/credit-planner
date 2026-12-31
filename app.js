import { CATS, DOMAINS, REQUIRED, PRODUCTION } from './data.js';
import { classify, summarize, requiredLeft, warnings, clash, baseOf, norm, timeline, infer, parseImport, exportData, docKey as key, cleanOld } from './engine.js';
import { sheetRows, snapExempt, gridRows, listRows, sectionsOf, fold } from './scan.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const D = '日一二三四五六', cat = Object.fromEntries(CATS.map(c => [c.id, c]));
const TERMS = ['1151', '1152', '1161', '1162', '1171', '1172'];
const PAST = ['1131', '1132', '1141', '1142'], isPast = t => PAST.includes(t);
const isRef = t => t > '1152'; // 還沒公布，用 115 學年同學期的課表參考
const tn = t => `${t.slice(0, 3)}-${t[3]}`;
const time = c => c.s.map(s => `週${D[s[0]]} ${s[1]}${s[2] > s[1] ? '–' + s[2] : ''} 節${s[4] && s[4] !== '每週' ? '（' + s[4] + '）' : ''}`).join('、');
const rooms = c => [...new Set(c.s.map(s => s[3]).filter(Boolean))].join('、');
const clean = n => n.replace(/^[0０]\s*/, '').replace(/^通識：/, '').replace(/^[0０]\s*/, '');
const link = c => c.key ? `<a href="https://ap4.shu.edu.tw/stu1/stu1/SC01021EDT.aspx?course_key=${encodeURIComponent(c.key)}">${esc(clean(c.name))}</a>` : esc(clean(c.name));
const PLUS = '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>', CHECK = '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>', X = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>';

const inClaude = !!window.claude;
let scan = null, scanFor = '', seed = [], all = [], incoming = null, undo = null, undoT;
let L = {}, M = {}, docs = new Map(), store = null, ready = false;
const fresh = () => ({ slot: null, base: '', shown: 20, cat: '', dom: '', day: '', free: false, hide: true });
let ui = { term: '1152', tab: 'find', ...fresh() };
const src = t => isPast(t) ? t : t[3] === '1' ? '1151' : '1152', list = t => L[src(t)] || [], get = (t, code) => M[src(t)].get(code);

/* 儲存：登入時存在帳號的私人區，本機測試時存在瀏覽器 */
const say = t => { $('notice').hidden = !t; $('notice').textContent = t || ''; };
async function connect() {
  const cl = window.claude, wait = setTimeout(() => say('還在讀取你存的資料。讀到之前先不能修改，請檢查網路。'), 10000);
  const db = await cl?.use?.('db'), uid = db && await (await cl.use('user'))?.id();
  if (db && uid) {
    const c = db.collection('data/users/' + uid);
    store = { set: (id, d) => c.doc(id).set(d), del: id => c.doc(id).delete() };
    c.onSnapshot(s => {
      docs = new Map(s.docs.map(d => [d.id, d.data()]));
      if (!s.metadata.fromCache) { clearTimeout(wait); if (!ready) say(''); ready = true; }
      render();
    }, () => { clearTimeout(wait); ready = false; say('讀不到你存的資料，現在不能修改。請重新開啟這一頁。'); render(); });
  } else {
    clearTimeout(wait);
    const K = 'credit-planner'; try { docs = new Map(JSON.parse(localStorage.getItem(K) || '[]')); } catch {}
    const save = () => localStorage.setItem(K, JSON.stringify([...docs]));
    store = { set: async (id, d) => { docs.set(id, d); save(); render(); }, del: async id => { docs.delete(id); save(); render(); } };
    if (inClaude) say('目前只存在這台裝置的瀏覽器，換裝置看不到。'); else navigator.storage?.persist?.().catch(() => {});
    // 手機版登入後，由 cloud.js 換成雲端的資料
    if (!inClaude) { window.planner = {
      // 換新版前後：沒在輸入、讀圖或開著視窗才算有空，並記住看到哪裡
      idle: () => !scan && !incoming && !openCat && !undo && !$('acct')?.innerHTML.includes('data-c="cloud"') && !($('acct') && !$('acct').hidden) && !document.activeElement?.matches('input,select,textarea') && !['imtext', 'aname', 'q'].some(i => $(i).value.trim()),
      keep: () => sessionStorage.setItem('resume', JSON.stringify({ v: 2, ui, q: $('q').value, y: scrollY })),
      docs: () => new Map(docs), say, attach: s => { store = s; }, show: m => { docs = m; ready = true; say(''); render(); }, lock: t => { ready = false; say(t); render(); }, unlock: () => { ready = true; say(''); render(); } }; dispatchEvent(new Event('planner')); }
    ready = inClaude || !localStorage.getItem('credit-planner-uid'); if (!ready) say('讀取雲端資料中'); render();
  }
}
const write = async p => { try { await p(); if (/^沒有存到/.test($('notice').textContent)) say(''); } catch { say('沒有存到。請檢查網路後再試一次。'); } };
const set = (id, d) => ready && write(() => store.set(id, d)), del = id => ready && write(() => store.del(id));

/* 由儲存的資料推出目前狀態。115-1 是修習中，兩套方案共用 */
const cfg = () => ({ pe: false, cap: 22, plan: 'A', ...docs.get('settings') });
const saved = (t, p) => [...docs.values()].filter(d => t === '1151' ? d.k === 'now' : d.k === 'pick' && d.plan === p && (d.term || '1152') === t);
const over = d => d.cat ? { cat: d.cat, sure: true, dom: d.cat === 'gen' ? d.dom : undefined } : {};
// 匯入或改過就用存下來的清單，沒有才用私人網頁附的清單
const exRecs = () => { const d = docs.get('exempt'); return d ? d.items.map((x, i) => ({ ...x, id: 'e' + i })) : seed.map(x => { const o = docs.get('ov-' + x.id); return o ? { ...x, cat: o.cat, dom: o.cat === 'gen' ? o.dom : undefined } : x; }); };
const saveEx = l => set('exempt', { k: 'exempt', items: JSON.parse(JSON.stringify(l.map(({ id, ...x }) => x))) });
// 歷史課表：課程內容直接存在紀錄裡。抵免過的，用抵免後的類別上色
const oldRows = t => { const ex = exRecs(), k = s => fold(s.replace(/-\d$/, '')); return [...docs.entries()].filter(([, d]) => d.k === 'old' && d.term === t).map(([id, d]) => { const e = ex.find(x => x.from && k(x.from) === k(d.name)); return { id, e, w: [], r: { cat: e?.cat || 'none' }, c: { code: d.code, name: d.name, cr: d.cr, t: d.t ? [d.t] : [], s: d.s.map(x => [x.d, x.a, x.b, x.r || '', '']) } }; }); };
const loading = {};
const fetchTerm = async t => { const r = await fetch(`courses-${t}.json`); if (!r.ok) throw 0; const l = await r.json(); L[t] = l; M[t] = new Map(l.map(c => [c.code, c])); };
const ensure = t => L[t] ? Promise.resolve() : loading[t] ||= fetchTerm(t).finally(() => { delete loading[t]; });
const line = p => timeline(exRecs(), TERMS.map(t => ({ t, items: saved(t, p).filter(d => get(t, d.code)).map(d => ({ c: get(t, d.code), over: over(d) })) })));

const tag = (id, dom) => `<span class="tag k-${id}">${cat[id].name}${dom ? '：' + esc(dom) : ''}</span>`;
const dis = () => ready ? '' : ' disabled';
const pills = (kind, id, r) => `<div class="sels"><select class="pill k-${r.cat}" data-ch="${kind}" data-id="${esc(id)}" data-k="c${esc(id)}" aria-label="${esc(r.name)}算在哪一類"${dis()}>${CATS.map(c => `<option value="${c.id}"${c.id === r.cat ? ' selected' : ''}>${c.name}</option>`).join('')}</select>${r.cat === 'gen' ? `<select class="pill k-gen" data-ch="${kind}-dom" data-id="${esc(id)}" data-k="d${esc(id)}" aria-label="${esc(r.name)}的通識領域"${dis()}>${r.dom ? '' : '<option value="">選領域</option>'}${DOMAINS.map(d => `<option${d === r.dom ? ' selected' : ''}>${d}</option>`).join('')}</select>` : ''}</div>`;

function ring(s) {
  const R = 84, C = 2 * Math.PI * R, G = 3; let at = 0, h = '';
  const arc = (from, len, o) => len > 0 ? `<circle cx="100" cy="100" r="${R}" stroke="var(--s)" stroke-width="20" opacity="${o}" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-from}"/>` : '';
  for (const c of s.cats) { const w = c.need / 128 * C - G, u = w / c.need, got = Math.min(c.need, c.done + c.waive), nx = Math.min(c.need - got, c.now + c.plan);
    h += `<g class="k-${c.id}">${arc(at, w, .2)}${arc(at, got * u, 1)}${arc(at + got * u, nx * u, .6)}</g>`; at += w + G; }
  return `<svg viewBox="0 0 200 200" role="img" aria-label="畢業 128 學分，還差 ${s.left}"><g transform="rotate(-90 100 100)">${h}</g></svg>`;
}

// 必修下次能修的學期；全年課的下半要接在上半之後
const when = (r, recs) => { if (r.half === 'b') { const a = recs.find(x => x.t && x.req === r.base + 'a'); return a ? a.t.slice(0, 3) + '2' : 'wait'; } const has = t => L[t].some(c => baseOf(c.code) === r.base); return !r.half && has('1152') ? '1152' : has('1151') ? '1161' : ''; };
// 還沒修也沒在修的必修（已經排好的也算缺，因為還沒修）
const missing = (recs, id) => requiredLeft(recs.filter(r => r.st !== 'plan')).filter(r => r.cat === id);
let openCat = '';
function catBox(tl, s) {
  const d = $('catbox'), c = s.cats.find(x => x.id === openCat); if (!c) { if (d.open) d.close(); return; }
  const { recs } = tl, mine = k => recs.filter(r => r.cat === c.id && !r.dup && (r.st || 'done') === k), need = missing(recs, c.id), li = (n, x) => `<div class="li"><span>${esc(clean(n))}</span>${x}</div>`, mut = t => `<span class="mut">${t}</span>`;
  const row = r => { const p = recs.find(x => x.st === 'plan' && x.req === r.id), t = when(r, recs), hint = r.id === 'RTF430a' ? '要先修完大三製作課' : t === 'wait' ? '要先修上學期' : t ? `${tn(t)}${t === '1152' ? ' 有開' : ' 再修'}` : '115 學年沒有開'; return `<div class="li"><span>${esc(r.name)}<small>${p ? '' : hint}</small></span>${p ? `<span class="tag k-${c.id}">${tn(p.t)} 已排</span>` : t && t !== 'wait' && r.id !== 'RTF430a' ? `<button data-a="find" data-id="${t}|${r.base}" aria-label="找${esc(r.name)}的班次">找班次</button>` : ''}</div>`; };
  const plan = mine('plan').filter(r => !need.some(q => q.id === r.req)), sec = (t, l) => l.length ? `<h3>${t}</h3><div class="list">${l.join('')}</div>` : '';
  const free = { gen: () => { const g = s.gen, no = DOMAINS.filter(x => !g.domains.includes(x)); return `<p>${g.domains.length >= 4 ? '四個不同領域已經湊齊，剩下的學分可以選任何領域。' : `還要 ${4 - g.domains.length} 個不同領域，可以從這些選：${no.join('、')}。`}${g.zh < 2 ? '另外要有中國語文 2 學分。' : ''}</p>`; },
    elective: () => { const made = summarize(recs).production; return `<p>這一類沒有指定課程，但製作課四門至少要選一門。</p><h3>製作課</h3><div class="list">${PRODUCTION.map(p => li(p.name, made.includes(p.name) ? `<span class="tag k-elective">已排</span>` : mut(p.cr + ' 學分'))).join('')}</div>`; },
    outside: () => '<p>這一類沒有指定課程，外系的課都可以算。</p>' }[c.id];
  const doing = c.left ? `還差 <span class="num">${c.left}</span> 學分` : c.done + c.waive >= c.need ? '已經修滿' : '這學期修完就滿';
  d.className = 'k-' + c.id;
  d.innerHTML = `<div class="cb"><div class="ch"><div><h2 id="cbt">${c.name}</h2><p>${doing}</p></div><button data-a="cat" data-id="" class="add" aria-label="關閉"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>${sec(`還缺的必修 ${need.length} 門`, need.map(row))}${free ? `${free()}${c.left ? `<div class="btns"><button class="main" data-a="findcat" data-id="${c.id}">找${c.name}的課</button></div>` : ''}` : need.length ? '' : '<p>必修沒有缺。</p>'}${sec('未來已排', plan.map(r => li(r.name, mut(`${tn(r.t)}，${r.cr} 學分`))))}${sec('正在修', mine('now').map(r => li(r.name, mut(r.cr + ' 學分'))))}${sec('已修過（含抵免）', mine('done').map(r => li(r.name, mut(r.waive ? '免修' : r.cr + ' 學分'))))}</div>`;
  if (!d.open) { d.showModal(); d.scrollTop = 0; }
}

function overview(tl, s) {
  const st = cfg(), tot = k => s.cats.reduce((a, c) => a + c[k], 0), { recs, per } = tl, ahead = recs.reduce((a, r) => a + (r.st === 'plan' ? r.cr : 0), 0), made = summarize(recs, st).production, extra = tot('done') + tot('now') + s.left - 128;
  const part = (k, n, v, t) => `<div><dt><i class="${k}"></i>${n}</dt><dd><span class="num">${v}</span> 學分</dd><dd class="sub">${t}</dd></div>`;
  const notes = [s.gap ? `未來的學分包含免修沒給的 ${s.gap} 學分。` : '', extra > 0 ? `有 ${extra} 學分超過該類上限，不計入 128。` : ''].filter(Boolean);
  $('start').hidden = !ready || exRecs().length > 0;
  $('hero').innerHTML = `<div class="ring">${ring(s)}<div class="mid"><span>還差</span><span class="num">${s.left}</span><span>學分畢業</span></div></div><dl class="parts">${part('done', '已修過', tot('done'), '含抵免')}${part('now', '正在修', tot('now'), '這學期')}${part('next', '未來', s.left, ahead ? `已排 ${ahead}` : '還沒排')}</dl>${notes.length ? `<p>${notes.join('')}</p>` : ''}`;
  $('tiles').innerHTML = s.cats.map(c => { let l = c.need; const w = k => { const n = Math.min(l, c[k]); l -= n; return n / c.need * 100; };
    const miss = missing(recs, c.id).length;
    return `<button class="tile k-${c.id}" data-a="cat" data-id="${c.id}" data-k="q${c.id}" aria-haspopup="dialog"><strong>${c.name}</strong><span class="v">${c.left ? `<span class="num">${c.left}</span>學分待修` : `<span class="num">0</span>${c.done + c.waive >= c.need ? '已經修滿' : '這學期修完就滿'}`}</span><span><span class="meter"><i style="width:${w('done') + w('waive')}%"></i><i class="now" style="width:${w('now')}%"></i></span><small>${c.need - c.left} / ${c.need}${c.over ? `，多出 ${c.over} 不計入` : ''}</small><small class="go">${miss ? `看缺的 ${miss} 門課` : '看明細'}</small></span></button>`; }).join('');
  $('road').innerHTML = TERMS.map(t => { const { rows, cr } = per[t]; return `<button data-a="term" data-id="${t}" data-k="t${t}"><span class="top">${tn(t)}<small>${t === '1151' ? '這學期，' : ''}${cr ? cr + ' 學分' : '還沒排'}</small></span><span class="chips">${rows.slice(0, 5).map(x => `<span class="chip k-${x.r.cat}">${esc(clean(x.c.name))}</span>`).join('')}${rows.length > 5 ? `<small class="mut">還有 ${rows.length - 5} 門</small>` : ''}</span></button>`; }).join('');
  $('past').innerHTML = PAST.map(t => { const l = oldRows(t); return `<button data-a="term" data-id="${t}" data-k="h${t}"><span class="top">${tn(t)}<small>${l.length ? `${l.length} 門，${l.reduce((a, x) => a + x.c.cr, 0)} 學分` : '還沒加入'}</small></span><span class="chips">${l.slice(0, 5).map(x => `<span class="chip k-${x.r.cat}">${esc(x.c.name)}</span>`).join('')}${l.length > 5 ? `<small class="mut">還有 ${l.length - 5} 門</small>` : ''}</span></button>`; }).join('');
  const rl = requiredLeft(recs);
  const g = [['1152', '115-2 有開'], ['1161', '下次在 116-1（依 115-1 課表推估）'], ['1162', '接在 116-2'], ['1172', '接在 117-2'], ['wait', '全年課，要先排上學期'], ['', '115 學年沒有開']].map(([t, n]) => [t, n, rl.filter(r => when(r, recs) === t)]).filter(x => x[2].length);
  $('reqs').innerHTML = (g.map(([t, n, l]) => `<h3>${n}</h3><div class="list">${l.map(r => `<div class="li"><span>${esc(r.name)} ${tag(r.cat)}</span>${t && t !== 'wait' ? `<button data-a="find" data-id="${t}|${r.base}" data-k="r${r.id}" aria-label="找${esc(r.name)}的班次">找班次</button>` : ''}</div>`).join('')}</div>`).join('') || '<p class="empty">必修都排好了。</p>') +
    `<h3>製作課四選一（算專業選修）</h3><div class="list">${PRODUCTION.map(p => `<div class="li"><span>${p.name}</span>${made.includes(p.name) ? '<span class="tag k-gen">已排</span>' : `<span class="mut">${p.cr} 學分</span>`}</div>`).join('')}</div>`;
  $('gen').innerHTML = `<p class="mut">要有四個不同領域，目前 ${s.gen.domains.length} 個。中國語文至少 2 學分，目前 ${s.gen.zh}。</p><div class="doms">${DOMAINS.map(d => `<span class="${s.gen.domains.includes(d) ? 'ok k-gen' : ''}">${d}</span>`).join('')}</div>`;
  const at = f => { const r = recs.find(r => r.t && !r.dup && f(r)); return r ? tn(r.t) : ''; }, prod = r => ['RTF335', 'RTF391', 'RTF392'].includes(r.base);
  $('path').innerHTML = `<ol class="steps">${[['電影攝製實務（上）', r => r.req === 'RTF246a'], ['電影攝製實務（下）', r => r.req === 'RTF246b'], ['大三製作課（上、下）', r => prod(r) && r.half === 'b'], ['獨立研究或畢業製作（上、下）', r => r.req === 'RTF430b']].map(([n, f]) => { const t = at(f); return `<li class="${t ? 'y k-major' : ''}">${n}<em>${t || '還沒排'}</em></li>`; }).join('')}</ol><p class="mut" style="margin-top:10px">前一步修完才能修下一步，三門都是全年課，所以要跨三個學年。以論文或劇本畢業，經指導老師同意，可以不受製作課擋修。</p>`;
  catBox(tl, s);
  const wv = tot('waive'), lit = exRecs().filter(x => x.zh).map(x => x.name);
  $('ask').innerHTML = `<div class="asks">${wv ? `<div>免修的 ${wv} 學分能不能算進 128。<label class="ck"><input type="checkbox" data-ch="pe" data-k="pe"${st.pe ? ' checked' : ''}${dis()}>學校說可以算</label></div>` : ''}${lit.length ? `<p>${esc(lit.join('、'))}算「語文通識」還是「人文素養」。開課系統列為語文通識。</p>` : ''}<p>外系超過 34 學分的部分，以及不在 113 計畫表上的廣電系課程，怎麼採計。</p></div>`;
}

function exempt() {
  const ex = exRecs(), wv = ex.reduce((a, x) => a + (x.waive || 0), 0);
  $('exsum').textContent = ex.length ? `共 ${ex.reduce((a, x) => a + x.cr, 0)} 學分${wv ? `，另有免修 ${wv} 學分` : ''}。分類有誤可以直接改。這學期正在修的課，請到「排課」選 115 上學期加入。` : '';
  $('exlist').innerHTML = CATS.map(c => { const l = ex.filter(x => x.cat === c.id); return l.length ? `<div><div class="hd">${tag(c.id)}<strong>${l.reduce((a, x) => a + x.cr, 0)} 學分</strong></div>${l.map(x => `<div class="ei"><div><strong>${esc(x.name)}</strong><p class="mut">${x.from ? esc(x.from) + '，' : ''}${x.waive ? '免修不給學分' : x.cr + ' 學分'}</p></div><div class="act">${pills('ov', x.id, x)}<button class="del" data-a="exdel" data-id="${esc(x.id)}" aria-label="刪除${esc(x.name)}"${dis()}>${X}</button></div></div>`).join('')}</div>` : ''; }).join('');
  $('exempty').hidden = ex.length > 0;
  $('scan-exempt').innerHTML = scanPanel('exempt');
  for (const i of ['imgo', 'addgo', 'filego', 'photogo']) $(i).disabled = !ready;
  const r = incoming;
  $('impre').innerHTML = !r ? '' : r.error ? `<p class="w">${esc(r.error)}</p>` : `<p><strong>讀到 ${r.items.length} 門課，共 ${r.items.reduce((a, x) => a + x.cr, 0)} 學分${r.docs?.length ? `，以及 ${r.docs.filter(d => d[0] !== 'settings').length} 門排課紀錄` : ''}。</strong></p>${r.bad ? `<p class="w">${r.bad} 筆讀不懂，不會匯入。${r.wrong ? esc(r.wrong.slice(0, 3).join('／')) + '。每行要有課名和學分。' : ''}</p>` : ''}<div class="chips2">${r.items.map(x => `<span class="chip k-${x.cat}">${esc(x.name)}</span>`).join('')}</div>${r.items.length || r.docs?.length ? `<div class="btns">${ex.length ? `<button class="main" data-a="imrep">取代目前的資料</button><button data-a="imadd">只把課加到清單後面</button>` : '<button class="main" data-a="imrep">確認匯入</button>'}<button data-a="imcancel">取消</button></div>` : ''}`;
}

function board(rows) {
  const cs = rows.map(x => x.c), days = [1, 2, 3, 4, 5, ...[6, 0].filter(d => cs.some(c => c.s.some(s => s[0] === d)))], P = 14, N = Array.from({ length: P }, (_, i) => i + 1);
  let h = `<div class="tt" style="grid-template-columns:32px repeat(${days.length},minmax(0,1fr))"><div></div>${days.map(d => `<div class="h">${D[d]}</div>`).join('')}<div>${N.map(i => `<div class="p">${i}</div>`).join('')}</div>`;
  for (const d of days) {
    const l = rows.flatMap(({ c, r }) => c.s.filter(s => s[0] === d).map(s => ({ c, r, s }))).sort((a, b) => a.s[1] - b.s[1]), lanes = [];
    for (const x of l) { let i = lanes.findIndex(e => e < x.s[1]); if (i < 0) i = lanes.length; lanes[i] = x.s[2]; x.i = i; }
    h += `<div class="day">${N.map(i => `<button class="c${ui.slot && ui.slot[0] === d && ui.slot[1] === i ? ' on' : ''}" data-a="slot" data-id="${d}-${i}" data-k="s${d}-${i}" aria-label="找星期${D[d]}第 ${i} 節的課"></button>`).join('')}${l.map(({ c, r, s, i }) => { const n = Math.max(...l.filter(y => y.s[1] <= s[2] && s[1] <= y.s[2]).map(y => y.i)) + 1, x = cs.some(o => o !== c && clash(o, c));
      return `<button class="blk k-${r.cat}${x ? ' x' : ''}" data-a="goto" data-id="${esc(c.code)}" title="${esc(c.name)}" style="top:calc(var(--h)*${s[1] - 1} + 2px);height:calc(var(--h)*${s[2] - s[1] + 1} - 3px);left:calc(${100 / n * i}% + 2px);width:calc(${100 / n}% - 4px)">${esc(clean(c.name))}<span>${esc(s[3])} ${esc(c.t[0] || '')}</span></button>`; }).join('')}</div>`;
  }
  return h + '</div>';
}

const match = (c, q) => norm(c.name).includes(q) || norm(c.t.join()).includes(q) || norm(c.code).includes(q) || baseOf(c.code).toLowerCase().includes(q);
const seg = (label, items, after = '') => `<div class="seg" role="group" aria-label="${label}">${items.map(([a, id, n, on, d]) => `<button data-a="${a}" data-id="${id}" data-k="${a}${id}" aria-pressed="${!!on}" class="${on ? 'on' : ''}"${d || ''}>${n}</button>`).join('')}${after}</div>`;

const yearSeg = t => seg('學年', ['113', '114', '115', '116', '117'].map(y => ['year', y, y, t.startsWith(y)]), '<span>學年</span>') + seg('學期', [['1', '上學期'], ['2', '下學期']].map(([x, n]) => ['half', x, n, t[3] === x]));
const photoBtn = () => `<button class="ph" data-a="photo" data-id="plan" data-k="photo"${dis()}>匯入課表圖片</button>`;
const dayOpts = v => [1, 2, 3, 4, 5, 6, 0].map(d => `<option value="${d}"${d === v ? ' selected' : ''}>週${D[d]}</option>`).join('');

function pastPlan() {
  const t = ui.term, rows = oldRows(t), have = new Set(rows.map(x => x.c.code));
  if (ui.tab === 'cmp') ui.tab = 'picked';
  $('bar').innerHTML = yearSeg(t) + photoBtn() + `<div class="stat"><span><span class="num">${rows.reduce((a, x) => a + x.c.cr, 0)}</span> 學分</span><span><span class="num">${rows.length}</span> 門課</span></div>`;
  $('ref').hidden = false; $('ref').textContent = '這是歷史課表，只做紀錄。抵免的學分在「抵免」頁計算，這裡不會重複加。';
  $('board').innerHTML = board(rows);
  $('tabs').innerHTML = [['picked', `這學期的課 ${rows.length}`], ['find', '查世新當時的課表']].map(([id, n]) => `<button data-a="tab" data-id="${id}" data-k="tab${id}" aria-pressed="${ui.tab === id}" class="${ui.tab === id ? 'on' : ''}">${n}</button>`).join('');
  for (const x of ['find', 'picked', 'cmp']) $('p-' + x).hidden = ui.tab !== x;
  if (ui.tab === 'picked') {
    if ($('oldform')?.contains(document.activeElement) && $('oldform').dataset.t === t) return;
    $('p-picked').innerHTML = '<div style="height:12px"></div>' + rows.map(({ id, c, e }) => `<div class="co" id="pk-${esc(c.code)}" tabindex="-1"><div><p class="nm">${esc(c.name)}</p><p class="when">${esc(time(c)) || '沒有填時間'}</p><p class="meta">${esc([c.t[0], rooms(c), c.cr + ' 學分'].filter(Boolean).join('，'))}</p>${e ? `<div class="tags">${tag(e.cat)} <span class="mut">抵免成「${esc(e.name)}」</span></div>` : ''}</div><button class="add" data-a="olddel" data-id="${esc(id)}" aria-label="移除${esc(c.name)}"${dis()}>${X}</button></div>`).join('') + (rows.length ? '' : '<p class="empty">這學期還沒有課。按「匯入課表圖片」，或在下面自己加。</p>') +
      `<form id="oldform" class="box" data-t="${t}"><h3>手動加一門</h3><label>課名<input id="oname" maxlength="60" required autocomplete="off"></label><div class="quad"><label>星期<select id="oday">${dayOpts(1)}</select></label><label>第幾節<input id="ofrom" type="number" min="1" max="15" value="1" required></label><label>到<input id="oto" type="number" min="1" max="15" value="2" required></label><label>學分<input id="ocr" type="number" min="0" max="12" value="2" required></label></div><button class="main"${dis()}>加入</button></form>`;
    return;
  }
  if (!L[t]) { $('filters').innerHTML = ''; $('results').innerHTML = ''; $('count').textContent = '讀取課表中'; ensure(t).then(render, () => { if (ui.term === t) $('count').textContent = '課表讀不到。請檢查網路後再試一次。'; }); return; }
  $('filters').innerHTML = `<div class="fl" role="group" aria-label="星期">${[1, 2, 3, 4, 5, 6].map(d => `<button data-a="f" data-id="day|${d}" data-k="fday${d}" aria-pressed="${ui.day === String(d)}" class="d ${ui.day === String(d) ? 'on' : ''}">${D[d]}</button>`).join('')}${ui.slot ? `<button class="on" data-a="unslot">週${D[ui.slot[0]]}第 ${ui.slot[1]} 節 ✕</button>` : ''}</div>`;
  const q = norm($('q').value), sl = ui.slot, l = L[t].filter(c => (!q || match(c, q)) && (!ui.day || c.s.some(s => s[0] === +ui.day)) && (!sl || c.s.some(s => s[0] === sl[0] && s[1] <= sl[1] && sl[1] <= s[2])));
  $('count').textContent = `${l.length} 門課`;
  $('results').innerHTML = l.slice(0, ui.shown).map(c => { const on = have.has(c.code), k = classify(c); return `<div class="co"><div><p class="nm">${link(c)}</p><p class="when">${esc(time(c))}</p><p class="meta">${esc(c.t.join('、'))}，${esc(rooms(c))}，${c.cr} 學分</p><p class="meta">${esc(c.dept)}，${esc(c.code)}</p><div class="tags">${tag(k.cat, k.dom)}</div></div><button class="add ${on ? 'on' : ''}" data-a="oldpick" data-id="${esc(c.code)}" data-k="o${esc(c.code)}" aria-label="${on ? '移除' : '加入'}${esc(c.name)}"${dis()}>${on ? CHECK : PLUS}</button></div>`; }).join('') + (l.length > ui.shown ? '<button class="wide" data-a="more" data-k="more">再顯示 20 門</button>' : '') + (l.length ? '' : '<p class="empty">沒有符合的課。換個關鍵字，或取消篩選。</p>');
}

/* 圖片匯入 */
function scanPanel(where) {
  const z = scan; if (!z || z.where !== where || (where === 'plan' && z.term !== ui.term)) return '';
  const head = where === 'plan' ? `匯入到 ${tn(z.term)}` : '從照片讀到的課';
  if (z.busy) return `<div class="box scan"><h3>${head}</h3><p id="scanmsg" role="status">${esc(z.msg)}</p><div class="prog"><i></i></div>${inClaude ? '' : '<p class="mut">第一次要下載約 25 MB 的辨識工具，建議用 Wi-Fi。之後就不用再下載。</p>'}<div class="btns"><button data-a="scanx">取消</button></div></div>`;
  const again = `<button data-a="photo" data-id="${where}">換一張圖</button>${inClaude ? '' : '<button data-a="turn">把圖轉 90 度再讀</button>'}<button data-a="scanx">取消</button>`;
  if (z.error) return `<div class="box scan"><h3>${head}</h3><p class="w">${esc(z.error)}</p><div class="btns">${again}</div></div>`;
  const on = z.rows.filter(r => r.on), sus = z.rows.filter(r => r.why).length, inp = (i, k, v, x = '') => `<input data-ch="sc" data-id="${i}|${k}" data-k="z${i}${k}" value="${esc(v)}" ${x}>`;
  return `<div class="box scan"><h3>${head}</h3><p><strong>讀到 ${z.rows.length} 門課</strong>${sus ? `，其中 ${sus} 門請核對` : ''}。取消勾選就不會匯入。</p>` + z.rows.map((r, i) => `<div class="sr${r.on ? '' : ' off'}"><input type="checkbox" data-ch="sc" data-id="${i}|on" data-k="z${i}on" aria-label="匯入${esc(r.name)}"${r.on ? ' checked' : ''}${r.no ? ' disabled' : ''}><div>` + (where === 'exempt'
    ? `${inp(i, 'name', r.name, 'maxlength="60" aria-label="課名"')}<div class="srx"><label>${inp(i, 'cr', r.waive || r.cr, 'type="number" min="1" max="12"')} 學分</label><select data-ch="sc" data-id="${i}|cat" data-k="z${i}cat" aria-label="類別">${CATS.map(c => `<option value="${c.id}"${c.id === r.cat ? ' selected' : ''}>${c.name}</option>`).join('')}</select><label class="wv"><input type="checkbox" data-ch="sc" data-id="${i}|waive" data-k="z${i}waive"${r.waive ? ' checked' : ''}>免修</label></div>`
    : isPast(z.term) ? `${inp(i, 'name', r.name, 'maxlength="60" aria-label="課名"')}<div class="srx"><select data-ch="sc" data-id="${i}|day" data-k="z${i}day" aria-label="星期">${dayOpts(r.day)}</select><label>第 ${inp(i, 'from', r.from || '', 'type="number" min="1" max="15"')}</label><label>到 ${inp(i, 'to', r.to || '', 'type="number" min="1" max="15"')} 節</label><label>${inp(i, 'cr', r.cr, 'type="number" min="0" max="12"')} 學分</label></div>`
    : `<strong>${esc(r.name)}</strong>${r.opts.length ? `<select data-ch="sc" data-id="${i}|code" data-k="z${i}code" aria-label="班別">${r.opts.map(c => `<option value="${esc(c.code)}"${c.code === r.code ? ' selected' : ''}>${esc(time(c))}，${esc(c.t[0] || '')}，${esc(c.code)}</option>`).join('')}</select>` : ''}`) + `${r.why ? `<p class="w">${esc(r.why)}${r.read && r.read !== r.name ? `。圖上讀到「${esc(r.read)}」` : ''}</p>` : ''}</div></div>`).join('') +
    `<div class="btns"><button class="main" data-a="scanok"${on.length && ready ? '' : ' disabled'}>加入 ${on.length} 門${where === 'exempt' ? '到清單' : ''}</button>${where === 'exempt' && exRecs().length ? `<button data-a="scanall"${on.length && ready ? '' : ' disabled'}>取代整份清單</button>` : ''}${again}</div></div>`;
}
const ASK = {
  exempt: '這是世新大學「抵免學科確認單」的照片。逐列讀出表格，只回傳 JSON 陣列，每列一個物件：{"name":"抵免學科欄的課名","cr":學分數字,"kind":"選修別欄的文字","waive":抵/免欄是免修就 true 否則 false,"from":"原修學科名稱"}。忽略手寫的註記。整列被劃掉的不要列。看不清楚的字照最可能的寫，不要自己編課。不要輸出姓名、學號和成績。',
  plan: '這是一張大學週課表的圖片。讀出每一門課，只回傳 JSON 陣列，每門課的每一個上課時段一個物件：{"name":"課名","day":星期幾，週一到週六是 1 到 6，週日是 0,"from":開始節次數字,"to":結束節次數字,"room":"教室","teacher":"老師","cr":學分數字，沒寫就 null}。節次照圖上標的數字。圖上只有時間沒有節次時，08:10 是第 1 節，之後每小時加一。看不出來的欄位填 null，不要自己編。',
};
const word = (v, n) => typeof v === 'string' ? v.trim().slice(0, n) : '', whole = (v, a, b) => Number.isInteger(v) && v >= a && v <= b ? v : 0;
async function readImage(where, file, turn, say, cs, min) {
  if (inClaude) {
    say('Claude 正在看圖，大約要一分鐘'); const sample = await window.claude.use('sample'), lim = sample && await sample.limits().catch(() => null);
    if (!lim?.images) throw { say: '這裡不能讀圖片。請改用文字匯入，或用手機 APP 版。' };
    let j; try { j = await sample.json(ASK[where], { images: [file], cache: false, signal: scan.ctl.signal }); } catch (e) { throw { say: { not_granted: '你沒有允許使用 Claude，所以不能讀圖片。', rate_limited: 'Claude 的用量到上限了，請晚點再試。', image_rejected: '這張圖打不開。請改用 JPG 或截圖。' }[e.code] || '這次沒有讀成功，請再試一次。' }; }
    const l = (Array.isArray(j) ? j : []).filter(r => word(r?.name, 60)).slice(0, 80);
    return where === 'exempt' ? l.map(r => { const k = word(r.kind, 20); return { name: word(r.name, 60), cr: whole(r.cr, 1, 12), from: word(r.from, 60), waive: r.waive === true, known: true, kind: /校必/.test(k) ? 'school' : /院必/.test(k) ? 'college' : /通/.test(k) ? 'gen' : 'free', q: 1 }; })
      : l.map(r => ({ name: word(r.name, 60), day: Number.isInteger(r.day) && r.day >= 0 && r.day <= 6 ? r.day : -1, from: whole(r.from, 1, 15), to: whole(r.to, 1, 15) || whole(r.from, 1, 15), room: word(r.room, 20), teacher: word(r.teacher, 40), cr: whole(r.cr, 1, 12), exact: true }));
  }
  let mod; try { mod = await import('./ocr/ocr.js'); } catch { throw { say: '辨識工具下載失敗。請檢查網路後再試一次。' }; }
  const { boxes, lines } = await mod.read(file, { turn, say });
  if (where === 'exempt') return sheetRows(boxes);
  const g = gridRows(boxes, cs, turn ? null : lines, min); return g.rows.length ? g.rows : listRows(boxes, cs).map(r => ({ day: -1, from: 0, to: 0, ...r }));
}
async function runScan(where, files, turn = 0) {
  const z = scan = { where, term: ui.term, files, turn, busy: true, msg: '準備中', ctl: new AbortController() }, say = m => { if (scan === z) { z.msg = m; const e = $('scanmsg'); if (e) e.textContent = m; } };
  incoming = null; render(); $('scan-' + where).scrollIntoView({ block: 'nearest' });
  try {
    const past = where === 'plan' && isPast(z.term); if (where === 'exempt') await Promise.all([...PAST, '1151', '1152'].map(ensure)); else await ensure(src(z.term));
    const cs = where === 'exempt' ? [...PAST, '1151', '1152'].reverse().flatMap(t => L[t]) : list(z.term); let raw = [];
    for (const [i, f] of files.entries()) { raw.push(...await readImage(where, f, turn, m => say(files.length > 1 ? `第 ${i + 1} 張：${m}` : m), cs, past ? .9 : .72)); if (scan !== z) return; }
    z.rows = where === 'exempt' ? snapExempt(raw, cs).map(r => ({ ...r, on: !r.dup })) : past ? raw.map(r => pastRow(r, cs)) : termRows(raw, cs, z.term);
    z.rows.sort((a, b) => !!b.why - !!a.why); // 要核對的排前面
    if (!z.rows.length) z.error = where === 'exempt' ? '沒有讀到課程。請把紙攤平、光線充足、整張表拍正後再試。' : '沒有讀到課程。請用清楚的截圖，並包含最上面的星期和左邊的節次。';
  } catch (e) { if (scan !== z) return; z.error = e?.say || (e?.name === 'InvalidStateError' || e?.name === 'EncodingError' ? '這張圖打不開。請改用 JPG 或截圖。' : '辨識沒有成功。請檢查網路，或換一張圖再試。'); if (!e?.say) console.warn(e); }
  z.busy = false; render(); $('scan-' + where).scrollIntoView({ block: 'nearest' });
}
function pastRow(r, cs) {
  const m = sectionsOf(r, cs), c = m.p >= 8 && !m.tie ? m.list[0] : null, s = c?.s.find(s => s[0] === r.day);
  return { on: true, read: r.name, name: c ? clean(c.name) : r.name.replace(/^[0０]\s*(?=\p{Script=Han})/u, ''), day: r.day >= 0 ? r.day : 1, from: s?.[1] || r.from, to: s?.[2] || r.to, cr: c?.cr || r.cr || 2, room: r.room || '', teacher: c?.t[0] || r.teacher || '', why: r.day < 0 || !r.from ? '看不出上課時間，請自己填' : !r.exact && !s ? '節次可能不準' : '' };
}
function termRows(raw, cs, t) {
  const out = [], has = new Set(saved(t, cfg().plan).map(d => d.code));
  for (const r of raw) {
    const m = sectionsOf(r, cs), c = m.list[0]; if (!c) { out.push({ name: r.name, opts: [], on: false, no: true, why: `${tn(src(t))} 的課表找不到這門課，請到「找課」加入` }); continue; }
    if (out.some(o => o.code === c.code || (o.base && o.base === baseOf(c.code)))) continue;
    out.push({ name: clean(c.name), base: baseOf(c.code), code: c.code, opts: m.list.slice(0, 40), on: !has.has(c.code) && !(r.day >= 0 && m.p < 4), read: r.name, why: has.has(c.code) ? '這門課已經加入了' : r.day >= 0 && m.p < 4 ? '上課時間和課表對不起來，確認後再勾選' : m.tie ? '有好幾班，請選正確的班' : '' });
  }
  return out;
}

function plan(tl) {
  $('scan-plan').innerHTML = scanPanel('plan');
  if (isPast(ui.term)) return pastPlan();
  const st = cfg(), t = ui.term, me = tl.per[t], { rows, base, term } = me, s = summarize(me.recs, st), cs = rows.map(x => x.c), have = new Set(cs.map(c => c.code)), now = t === '1151';
  $('bar').innerHTML = yearSeg(t) +
    (now ? '' : seg('方案', ['A', 'B'].map(p => ['plan', p, '方案 ' + p, p === st.plan, dis()]))) + photoBtn() +
    `<div class="stat"><span><span class="num">${me.cr}</span> / ${st.cap} 學分</span><span>修完 ${tn(t)} 後還差 <span class="num">${s.left}</span></span>${me.bad ? `<span class="bad">${me.bad} 門衝堂</span>` : ''}${me.cr > st.cap ? `<span class="bad">超過上限 ${me.cr - st.cap} 學分</span>` : ''}</div>`;
  $('ref').hidden = !(isRef(t) || now);
  $('ref').textContent = now ? '這學期正在修的課加在這裡，會算成修習中，兩套方案共用。' : `${tn(t)} 的課表還沒公布，先用 ${tn(src(t))} 的課表參考。開課、時間和老師都可能改變。`;
  $('board').innerHTML = board(rows);
  $('tabs').innerHTML = [['find', '找課'], ['picked', `已選 ${rows.length}`], ['cmp', '比較方案']].map(([id, n]) => `<button data-a="tab" data-id="${id}" data-k="tab${id}" aria-pressed="${ui.tab === id}" class="${ui.tab === id ? 'on' : ''}">${n}</button>`).join('');
  for (const x of ['find', 'picked', 'cmp']) $('p-' + x).hidden = ui.tab !== x;
  if (ui.tab === 'picked') {
    const gone = saved(t, st.plan).filter(d => !get(t, d.code));
    $('p-picked').innerHTML = `<div style="height:12px"></div>` + rows.map(({ c, r, w }) => { w = [...w]; if (!r.sure) w.push({ t: '不確定算哪一類，請跟系辦確認' }); if (r.dup) w.push({ t: '重複修，這門不加學分' });
      return `<div class="co" id="pk-${esc(c.code)}" tabindex="-1"><div><p class="nm">${link(c)}</p><p class="when">${esc(time(c))}</p><p class="meta">${esc(c.t.join('、'))}，${esc(rooms(c))}，${c.cr} 學分</p><p class="meta">${esc(c.code)}</p>${w.map(x => `<p class="w">${esc(x.t)}</p>`).join('')}${pills('pick', c.code, r)}</div><button class="add" data-a="pick" data-id="${esc(c.code)}" data-k="x${esc(c.code)}" aria-label="移除${esc(c.name)}"${dis()}>${X}</button></div>`; }).join('') +
      gone.map(d => `<div class="co"><p class="nm">${esc(d.name)}<span class="w"> 新課表找不到 ${esc(d.code)}</span></p><button class="add" data-a="pick" data-id="${esc(d.code)}" aria-label="移除${esc(d.name)}"${dis()}>${X}</button></div>`).join('') +
      (rows.length ? '<button class="wide" data-a="copy" data-k="copy">複製課程簡碼</button>' : gone.length ? '' : '<p class="empty">這學期還沒選課。點課表上的空格，可以找那一節的課。</p>') +
      `<label class="cap">每學期學分上限<input type="number" min="1" max="40" data-ch="cap" data-k="cap" value="${esc(st.cap)}"${dis()}></label>`;
  } else if (ui.tab === 'cmp') {
    const x = ['A', 'B'].map(p => { const l = line(p); return { m: l.per[t], s: summarize(l.recs, st), all: TERMS.slice(1).reduce((a, k) => a + l.per[k].cr, 0), bad: TERMS.reduce((a, k) => a + l.per[k].bad, 0) }; });
    $('p-cmp').innerHTML = `<table><thead><tr><th></th><th>方案 A</th><th>方案 B</th></tr></thead><tbody>${[[`${tn(t)} 學分`, y => y.m.cr], ['全部已排', y => y.all], ['衝堂', y => y.bad ? y.bad + ' 門' : '沒有'], ['全部修完後還差', y => y.s.left], ...CATS.map(c => [c.name + '還差', y => y.s.cats.find(z => z.id === c.id).left]), ['通識領域', y => y.s.gen.domains.length + ' / 4']].map(([n, f]) => `<tr><th scope="row">${n}</th><td>${f(x[0])}</td><td>${f(x[1])}</td></tr>`).join('')}</tbody></table>`;
  } else {
    const b = (k, v, n, c = '') => `<button data-a="f" data-id="${k}|${v}" data-k="f${k}${v}" aria-pressed="${ui[k] === v}" class="${c} ${ui[k] === v ? 'on' : ''}">${n}</button>`;
    $('filters').innerHTML = `<div class="fl" role="group" aria-label="類別">${CATS.map(c => b('cat', c.id, c.name, 'k-' + c.id)).join('')}</div>${ui.cat === 'gen' ? `<div class="fl" role="group" aria-label="通識領域">${DOMAINS.map(d => b('dom', d, d, 'k-gen')).join('')}</div>` : ''}<div class="fl" role="group" aria-label="星期">${[1, 2, 3, 4, 5, 6].map(d => b('day', String(d), D[d], 'd')).join('')}<button data-a="tog" data-id="free" data-k="free" aria-pressed="${ui.free}" class="${ui.free ? 'on' : ''}">不衝堂</button><button data-a="tog" data-id="hide" data-k="hide" aria-pressed="${ui.hide}" class="${ui.hide ? 'on' : ''}">隱藏修過的</button></div>${ui.slot || ui.base ? `<div class="fl">${ui.slot ? `<button class="on" data-a="unslot">週${D[ui.slot[0]]}第 ${ui.slot[1]} 節 ✕</button>` : ''}${ui.base ? `<button class="on" data-a="unbase">${esc(REQUIRED.find(r => r.base === ui.base)?.name.replace(/（[上下]）$/, ''))} ✕</button>` : ''}</div>` : ''}`;
    const q = norm($('q').value), sl = ui.slot, ord = ['school', 'college', 'major', 'elective', 'gen', 'outside'];
    const l = list(t).filter(c => (!ui.base || baseOf(c.code) === ui.base) && (!q || match(c, q)) && (!ui.day || c.s.some(s => s[0] === +ui.day)) && (!sl || c.s.some(s => s[0] === sl[0] && s[1] <= sl[1] && sl[1] <= s[2])))
      .map(c => ({ c, k: classify(c) })).filter(({ k }) => (!ui.cat || k.cat === ui.cat) && (!ui.dom || k.dom === ui.dom))
      .map(x => ({ ...x, w: warnings(x.c, { picks: cs, base, term }) }))
      .filter(({ c, w }) => have.has(c.code) || ((!ui.free || !w.some(x => x.k === 'clash')) && (!ui.hide || !warnings(c, { picks: [], base, term }).some(x => x.k === 'dup'))));
    l.sort((x, y) => ord.indexOf(x.k.cat) - ord.indexOf(y.k.cat));
    $('count').textContent = `${l.length} 門課`;
    $('results').innerHTML = l.slice(0, ui.shown).map(({ c, k, w }) => { const on = have.has(c.code); return `<div class="co"><div><p class="nm">${link(c)}</p><p class="when">${esc(time(c))}</p><p class="meta">${esc(c.t.join('、'))}，${esc(rooms(c))}，${c.cr} 學分${c.full ? '，全年課' : ''}</p><p class="meta">${esc(c.dept)}，${esc(c.code)}</p>${w.map(x => `<p class="w">${esc(x.t)}</p>`).join('')}${k.sure ? '' : '<p class="w">不在 113 計畫表，採計方式要問系辦</p>'}<div class="tags">${tag(k.cat, k.dom)}</div>${c.note ? `<details><summary>備註</summary>${esc(c.note)}</details>` : ''}</div><button class="add ${on ? 'on' : ''}" data-a="pick" data-id="${esc(c.code)}" data-k="a${esc(c.code)}" aria-label="${on ? '移除' : '加入'}${esc(c.name)}"${dis()}>${on ? CHECK : PLUS}</button></div>`; }).join('') +
      (l.length > ui.shown ? '<button class="wide" data-a="more" data-k="more">再顯示 20 門</button>' : '') + (l.length ? '' : '<p class="empty">沒有符合的課。取消一些篩選條件，或換個關鍵字。</p>');
  }
}

const view = () => ['overview', 'exempt', 'plan'].find(v => '#' + v === location.hash) || 'overview';
function render() {
  if (!L['1152']) return;
  const k = document.activeElement?.dataset?.k, tl = line(cfg().plan), v = view();
  for (const x of ['overview', 'exempt', 'plan']) $('v-' + x).hidden = x !== v;
  document.querySelectorAll('nav a').forEach(a => a.hash === '#' + v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (v === 'overview') overview(tl, summarize(tl.recs.filter(r => r.st !== 'plan'), cfg())) /* 還差的學分不算之後才要修的課 */; else if (v === 'exempt') exempt(); else plan(tl);
  if (k) document.querySelector(`[data-k="${CSS.escape(k)}"]`)?.focus({ preventScroll: true });
}
const go = v => { if (view() === v) render(); else location.hash = v; };
const term = t => { ui.term = t; ui.base = ''; ui.slot = null; ui.shown = 20; };
const toSide = () => { if (innerWidth <= 900) $('tabs').scrollIntoView({ block: 'start' }); };

const newCode = () => 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const saveOld = o => { const d = cleanOld({ k: 'old', ...o }); return d && set(`old-${d.term}-${d.code}`, d); };
const closeCat = () => { openCat = ''; if ($('catbox').open) $('catbox').close(); };
$('catbox').addEventListener('close', () => { openCat = ''; }); $('catbox').addEventListener('click', e => { if (e.target === e.currentTarget) closeCat(); }); // 點外面關閉
addEventListener('hashchange', closeCat);
const act = {
  year(y) { term(y + ui.term[3]); render(); }, half(h) { term(ui.term.slice(0, 3) + h); render(); },
  term(t) { term(t); go('plan'); }, tab(id) { ui.tab = id; render(); },
  cat(id) { openCat = id; render(); }, findcat(id) { closeCat(); $('q').value = ''; ui = { ...ui, ...fresh(), term: '1152', tab: 'find', cat: id }; go('plan'); },
  find(id) { closeCat(); const [t, b] = id.split('|'); $('q').value = ''; ui = { ...ui, ...fresh(), term: t, tab: 'find', base: b }; go('plan'); },
  slot(id) { const s = id.split('-').map(Number), same = ui.slot?.join() === s.join(); ui.slot = same ? null : s; ui.base = ''; ui.day = ''; ui.shown = 20; ui.tab = 'find'; render(); if (!same) toSide(); },
  f(id) { const [k, v] = id.split('|'); ui[k] = ui[k] === v ? '' : v; if (k === 'cat') ui.dom = ''; if (k === 'day') ui.slot = null; ui.shown = 20; render(); },
  tog(k) { ui[k] = !ui[k]; ui.shown = 20; render(); },
  unslot() { ui.slot = null; render(); }, unbase() { ui.base = ''; render(); }, more() { ui.shown += 20; render(); },
  goto(id) { ui.tab = 'picked'; render(); const e = $('pk-' + id); e?.scrollIntoView({ block: 'center' }); e?.focus({ preventScroll: true }); },
  plan(id) { set('settings', { k: 'set', ...cfg(), plan: id }); },
  pick(id) { const t = ui.term, p = cfg().plan, k = key(t, p, id); docs.has(k) ? del(k) : set(k, t === '1151' ? { k: 'now', code: id, name: get(t, id).name } : { k: 'pick', plan: p, term: t, code: id, name: get(t, id).name }); },
  goimport() { go('exempt'); },
  photo(where) { scanFor = where; $('imgfile').click(); },
  scanx() { scan?.ctl?.abort(); scan = null; render(); },
  turn() { if (scan?.files) runScan(scan.where, scan.files, (scan.turn + 90) % 360); },
  async scanok(_, el, all) {
    const z = scan; if (!ready || !z?.rows) return; const l = z.rows.filter(r => r.on && r.name.trim()); let msg;
    if (z.where === 'exempt') {
      const items = l.map(r => infer({ name: r.name.trim(), cr: r.waive || r.cr, waive: !!r.waive, from: r.from, cat: r.cat, dom: r.cat === 'gen' ? r.dom : undefined }, Object.values(L).flat())), old = all ? [] : exRecs(), had = new Set(old.map(x => fold(x.name))), add = items.filter(x => !had.has(fold(x.name)));
      scan = null; await saveEx([...old, ...add]); msg = `加入 ${add.length} 門${items.length > add.length ? `，略過 ${items.length - add.length} 門清單裡已經有的` : ''}。`;
    } else if (isPast(z.term)) {
      const bad = l.find(r => !(r.from >= 1 && r.to >= r.from && r.to <= 15)); if (bad) return say(`「${bad.name}」的節次還沒填好。`);
      const by = new Map(); for (const r of l) { const k = fold(r.name) || r.name, o = by.get(k) || { ...r, name: r.name.trim(), s: [] }; o.s.push({ d: +r.day, a: +r.from, b: +r.to, r: r.room || '' }); by.set(k, o); }
      const names = new Map(oldRows(z.term).map(x => [fold(x.c.name), x.c.code])); scan = null;
      for (const [k, r] of by) await saveOld({ term: z.term, code: names.get(k) || newCode(), name: r.name, cr: r.cr, t: r.teacher, s: r.s });
      ui.tab = 'picked'; msg = `${tn(z.term)} 加入 ${by.size} 門。`;
    } else { const p = cfg().plan; scan = null; for (const r of l) await set(key(z.term, p, r.code), z.term === '1151' ? { k: 'now', code: r.code, name: r.name } : { k: 'pick', plan: p, term: z.term, code: r.code, name: r.name }); ui.tab = 'picked'; msg = `${tn(z.term)} 加入 ${l.length} 門。`; }
    render(); if (!/^沒有存到/.test($('notice').textContent)) { say(msg); setTimeout(() => { if ($('notice').textContent === msg) say(''); }, 5000); $(z.where === 'exempt' ? 'exsum' : 'bar').scrollIntoView({ block: 'center' }); }
  },
  scanall(_, el) { return act.scanok(_, el, true); },
  oldpick(code) { const t = ui.term, k = `old-${t}-${code}`; if (docs.has(k)) return del(k); const c = M[t].get(code); saveOld({ term: t, code, name: clean(c.name), cr: c.cr, t: c.t[0] || '', s: c.s.map(s => ({ d: s[0], a: s[1], b: s[2], r: s[3] })) }); },
  olddel(id) { del(id); },
  imgo() { incoming = parseImport($('imtext').value, all); render(); $('impre').scrollIntoView({ block: 'nearest' }); },
  imcancel() { incoming = null; $('imtext').value = ''; render(); },
  filego() { $('imfile').click(); },
  async imrep() {
    const r = incoming; if (!ready || !r?.items) return; incoming = null; $('imtext').value = '';
    if (r.docs) { const keep = new Set(r.docs.map(d => d[0])); for (const [k, d] of [...docs]) if (['now', 'pick', 'old'].includes(d.k) && !keep.has(k)) await del(k); for (const [k, d] of r.docs) await set(k, d); }
    await saveEx(r.items); render(); if (!/^沒有存到/.test($('notice').textContent)) $('impre').innerHTML = '<p class="good">匯入完成。</p>';
  },
  async imadd() { const r = incoming; if (!ready || !r?.items) return; incoming = null; $('imtext').value = ''; await saveEx([...exRecs(), ...r.items]); render(); },
  async exdel(id) { const old = exRecs(), x = old.find(x => x.id === id); await saveEx(old.filter(x => x.id !== id)); if (/^沒有存到/.test($('notice').textContent)) return;
    undo = old; say(`已刪除「${x.name}」。`); const b = document.createElement('button'); b.textContent = '復原'; b.dataset.a = 'undo'; $('notice').append(b); clearTimeout(undoT); undoT = setTimeout(() => { if (undo === old) { undo = null; say(''); } }, 10000); },
  async undo() { const o = undo; undo = null; say(''); if (o) await saveEx(o); },
  async excopy(_, el) { try { await navigator.clipboard.writeText(exportData(exRecs(), [...docs.values()])); el.textContent = '已複製，到另一台貼上'; } catch { el.textContent = '瀏覽器不允許複製'; } },
  exsave() { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([exportData(exRecs(), [...docs.values()])], { type: 'application/json' })); a.download = '畢業學分備份.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); },
  async copy(_, el) { const x = line(cfg().plan).per[ui.term].rows.map(({ c }) => `${c.code}\t${c.name}\t${time(c)}`).join('\n'); try { await navigator.clipboard.writeText(x); el.textContent = '已複製'; } catch { el.textContent = '瀏覽器不允許複製'; } },
};
document.addEventListener('click', e => { const el = e.target.closest('[data-a]'); if (el) act[el.dataset.a](el.dataset.id, el); });
document.addEventListener('change', e => {
  const { ch, id } = e.target.dataset, v = e.target.value; if (!ch) return;
  if (ch === 'pe') return set('settings', { k: 'set', ...cfg(), pe: e.target.checked });
  if (ch === 'cap') { const n = Math.round(+v); return n >= 1 && n <= 40 ? set('settings', { k: 'set', ...cfg(), cap: n }) : render(); }
  if (ch === 'sc') {
    const [i, k] = id.split('|'), r = scan?.rows?.[i]; if (!r) return;
    if (k === 'on') r.on = e.target.checked; else if (k === 'waive') { const n = r.waive || r.cr || 2; r.waive = e.target.checked ? n : 0; r.cr = e.target.checked ? 0 : n; }
    else if (k === 'cr') { const n = Math.min(12, Math.max(0, Math.round(+v) || 0)); if (r.waive) r.waive = n || 2; else r.cr = n; } else if (['day', 'from', 'to'].includes(k)) r[k] = +v; else r[k] = v;
    return render();
  }
  const [kind, dom] = ch.split('-'), k = key(ui.term, cfg().plan, id), cur = docs.get(k);
  if (kind === 'ov') return saveEx(exRecs().map(x => x.id !== id ? x : dom ? { ...x, dom: v || undefined, zh: v === '語文通識' ? infer({ ...x, cat: 'gen', dom: v }, all).zh : undefined } : { ...infer({ ...x, cr: x.cr || x.waive, waive: !!x.waive, cat: v, dom: undefined }, all) }));
  const orig = classify(get(ui.term, id));
  set(k, dom ? { ...cur, cat: 'gen', dom: v } : { ...cur, cat: v, dom: v === 'gen' ? orig.dom || '' : '' });
});
$('q').addEventListener('input', () => { ui.shown = 20; render(); });
$('imfile').addEventListener('change', async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; incoming = f.size > 1e6 ? { error: '檔案太大，這不是這個 APP 的資料。' } : parseImport(await f.text(), all); render(); });
$('addform').addEventListener('submit', async e => {
  e.preventDefault(); const name = $('aname').value.trim(), cr = +$('acr').value; if (!ready || !name || !(cr > 0 && cr <= 12)) return;
  await saveEx([...exRecs(), infer({ name, cr, waive: $('awv').checked, cat: $('acat').value || undefined }, all)]);
  $('aname').value = ''; $('awv').checked = false; $('aname').focus();
});
$('imgfile').addEventListener('change', e => { const l = [...e.target.files].slice(0, 6); e.target.value = ''; if (l.length) runScan(scanFor, l); });
document.addEventListener('submit', async e => {
  if (e.target.id !== 'oldform') return; e.preventDefault(); const a = +$('ofrom').value, b = +$('oto').value, name = $('oname').value.trim(); if (!ready || !name) return; if (b < a) return say('結束的節次不能比開始早。');
  say(''); document.activeElement?.blur(); await saveOld({ term: ui.term, code: newCode(), name, cr: +$('ocr').value, t: '', s: [{ d: +$('oday').value, a, b, r: '' }] });
});
addEventListener('hashchange', () => { render(); scrollTo(0, 0); });

async function start(s) {
  if (s?.v === 2 && [...PAST, ...TERMS].includes(s.ui.term)) { ui = s.ui; $('q').value = s.q; }
  $('acat').innerHTML = '<option value="">依課名自動判斷</option>' + CATS.map(c => `<option value="${c.id}">${c.name}</option>`).join(''); $('bsave').hidden = inClaude; $('where').hidden = inClaude; $('priv').textContent = inClaude ? '照片會交給 Claude 讀取。' : '照片只在這台裝置上辨識，不會上傳。';
  say('讀取課程資料中');
  try {
    const load = async t => { const r = await fetch(`courses-${t}.json`); if (!r.ok) throw 0; return r.json(); };
    const load2 = async f => { const r = await fetch(f); if (!r.ok) throw 0; return r.json(); };
    const [a, b] = await Promise.all([load(1151), load(1152)]);
    all = [...a, ...b]; if (inClaude) seed = await load2('exempt.json');
    M = { 1151: new Map(a.map(c => [c.code, c])), 1152: new Map(b.map(c => [c.code, c])) }; L = { 1151: a, 1152: b };
  } catch { return say('課程資料讀不到。請檢查網路後重新開啟這一頁。'); }
  say(''); render(); connect().catch(() => say('讀不到你存的資料，現在不能修改。請重新開啟這一頁。'));
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ v: 2, ui, q: $('q').value }));
let back = null; try { back = !inClaude && JSON.parse(sessionStorage.getItem('resume')); sessionStorage.removeItem('resume'); } catch {}
hot?.ready ? hot.ready(start) : start(back || hot?.data).then(() => { if (!back) return; scrollTo(0, back.y || 0); const t = '已經自動更新到最新版。'; if ($('notice').hidden) { say(t); setTimeout(() => { if ($('notice').textContent === t) say(''); }, 4000); } });

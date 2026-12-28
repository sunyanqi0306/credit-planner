import { CATS, DOMAINS, REQUIRED, PRODUCTION } from './data.js';
import { classify, summarize, requiredLeft, warnings, clash, baseOf, norm, timeline, infer, parseImport, exportData, docKey as key } from './engine.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const D = '日一二三四五六', cat = Object.fromEntries(CATS.map(c => [c.id, c]));
const TERMS = ['1151', '1152', '1161', '1162', '1171', '1172'];
const isRef = t => t > '1152'; // 還沒公布，用 115 學年同學期的課表參考
const tn = t => `${t.slice(0, 3)}-${t[3]}`;
const time = c => c.s.map(s => `週${D[s[0]]} ${s[1]}${s[2] > s[1] ? '–' + s[2] : ''} 節${s[4] && s[4] !== '每週' ? '（' + s[4] + '）' : ''}`).join('、');
const rooms = c => [...new Set(c.s.map(s => s[3]).filter(Boolean))].join('、');
const clean = n => n.replace(/^[0０]\s*/, '').replace(/^通識：/, '').replace(/^[0０]\s*/, '');
const link = c => c.key ? `<a href="https://ap4.shu.edu.tw/stu1/stu1/SC01021EDT.aspx?course_key=${encodeURIComponent(c.key)}">${esc(clean(c.name))}</a>` : esc(clean(c.name));
const PLUS = '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>', CHECK = '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>', X = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>';

const inClaude = !!window.claude;
let seed = [], all = [], incoming = null, undo = null, undoT;
let L = {}, M = {}, docs = new Map(), store = null, ready = false;
const fresh = () => ({ slot: null, base: '', shown: 20, cat: '', dom: '', day: '', free: false, hide: true });
let ui = { term: '1152', tab: 'find', ...fresh() };
const src = t => t[3] === '1' ? '1151' : '1152', list = t => L[src(t)], get = (t, code) => M[src(t)].get(code);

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
    ready = true; if (inClaude) say('目前只存在這台裝置的瀏覽器，換裝置看不到。'); else navigator.storage?.persist?.().catch(() => {}); render();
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

function overview(tl, s) {
  const st = cfg(), tot = k => s.cats.reduce((a, c) => a + c[k], 0), { recs, per } = tl;
  $('start').hidden = !ready || exRecs().length > 0;
  $('hero').innerHTML = `<div class="ring">${ring(s)}<div class="mid"><span>還差</span><span class="num">${s.left}</span><span>學分畢業</span></div></div><p>已抵免 ${tot('done')}，修習中 ${tot('now')}，方案 ${st.plan} 已排 ${tot('plan')}。${s.gap ? `還差的學分包含免修沒給的 ${s.gap} 學分。` : ''}</p>`;
  $('tiles').innerHTML = s.cats.map(c => { let l = c.need; const w = k => { const n = Math.min(l, c[k]); l -= n; return n / c.need * 100; };
    return `<div class="tile k-${c.id}"><strong>${c.name}</strong><div class="v">${c.left ? `<span class="num">${c.left}</span>學分待修` : `<span class="num">0</span>${c.done + c.waive >= c.need ? '已經修滿' : '已經排滿'}`}</div><div><div class="meter"><i style="width:${w('done') + w('waive')}%"></i><i class="now" style="width:${w('now')}%"></i><i class="plan" style="width:${w('plan')}%"></i></div><small>${c.need - c.left} / ${c.need}${c.over ? `，多出 ${c.over} 不計入` : ''}</small></div></div>`; }).join('');
  $('road').innerHTML = TERMS.map(t => { const { rows, cr } = per[t]; return `<button data-a="term" data-id="${t}" data-k="t${t}"><span class="top">${tn(t)}<small>${t === '1151' ? '這學期，' : ''}${cr ? cr + ' 學分' : '還沒排'}</small></span><span class="chips">${rows.slice(0, 5).map(x => `<span class="chip k-${x.r.cat}">${esc(clean(x.c.name))}</span>`).join('')}${rows.length > 5 ? `<small class="mut">還有 ${rows.length - 5} 門</small>` : ''}</span></button>`; }).join('');
  const rl = requiredLeft(recs);
  const when = r => { if (r.half === 'b') { const a = recs.find(x => x.t && x.req === r.base + 'a'); return a ? a.t.slice(0, 3) + '2' : 'wait'; } const has = t => L[t].some(c => baseOf(c.code) === r.base); return !r.half && has('1152') ? '1152' : has('1151') ? '1161' : ''; };
  const g = [['1152', '115-2 有開'], ['1161', '下次在 116-1（依 115-1 課表推估）'], ['1162', '接在 116-2'], ['1172', '接在 117-2'], ['wait', '全年課，要先排上學期'], ['', '115 學年沒有開']].map(([t, n]) => [t, n, rl.filter(r => when(r) === t)]).filter(x => x[2].length);
  $('reqs').innerHTML = (g.map(([t, n, l]) => `<h3>${n}</h3><div class="list">${l.map(r => `<div class="li"><span>${esc(r.name)} ${tag(r.cat)}</span>${t && t !== 'wait' ? `<button data-a="find" data-id="${t}|${r.base}" data-k="r${r.id}" aria-label="找${esc(r.name)}的班次">找班次</button>` : ''}</div>`).join('')}</div>`).join('') || '<p class="empty">必修都排好了。</p>') +
    `<h3>製作課四選一（算專業選修）</h3><div class="list">${PRODUCTION.map(p => `<div class="li"><span>${p.name}</span>${s.production.includes(p.name) ? '<span class="tag k-gen">已排</span>' : `<span class="mut">${p.cr} 學分</span>`}</div>`).join('')}</div>`;
  $('gen').innerHTML = `<p class="mut">要有四個不同領域，目前 ${s.gen.domains.length} 個。中國語文至少 2 學分，目前 ${s.gen.zh}。</p><div class="doms">${DOMAINS.map(d => `<span class="${s.gen.domains.includes(d) ? 'ok k-gen' : ''}">${d}</span>`).join('')}</div>`;
  const at = f => { const r = recs.find(r => r.t && !r.dup && f(r)); return r ? tn(r.t) : ''; }, prod = r => ['RTF335', 'RTF391', 'RTF392'].includes(r.base);
  $('path').innerHTML = `<ol class="steps">${[['電影攝製實務（上）', r => r.req === 'RTF246a'], ['電影攝製實務（下）', r => r.req === 'RTF246b'], ['大三製作課（上、下）', r => prod(r) && r.half === 'b'], ['獨立研究或畢業製作（上、下）', r => r.req === 'RTF430b']].map(([n, f]) => { const t = at(f); return `<li class="${t ? 'y k-major' : ''}">${n}<em>${t || '還沒排'}</em></li>`; }).join('')}</ol><p class="mut" style="margin-top:10px">前一步修完才能修下一步，三門都是全年課，所以要跨三個學年。以論文或劇本畢業，經指導老師同意，可以不受製作課擋修。</p>`;
  const wv = tot('waive'), lit = exRecs().filter(x => x.zh).map(x => x.name);
  $('ask').innerHTML = `<div class="asks">${wv ? `<div>免修的 ${wv} 學分能不能算進 128。<label class="ck"><input type="checkbox" data-ch="pe" data-k="pe"${st.pe ? ' checked' : ''}${dis()}>學校說可以算</label></div>` : ''}${lit.length ? `<p>${esc(lit.join('、'))}算「語文通識」還是「人文素養」。開課系統列為語文通識。</p>` : ''}<p>外系超過 34 學分的部分，以及不在 113 計畫表上的廣電系課程，怎麼採計。</p></div>`;
}

function exempt() {
  const ex = exRecs(), wv = ex.reduce((a, x) => a + (x.waive || 0), 0);
  $('exsum').textContent = ex.length ? `共 ${ex.reduce((a, x) => a + x.cr, 0)} 學分${wv ? `，另有免修 ${wv} 學分` : ''}。分類有誤可以直接改。這學期正在修的課，請到「排課」選 115 上學期加入。` : '';
  $('exlist').innerHTML = CATS.map(c => { const l = ex.filter(x => x.cat === c.id); return l.length ? `<div><div class="hd">${tag(c.id)}<strong>${l.reduce((a, x) => a + x.cr, 0)} 學分</strong></div>${l.map(x => `<div class="ei"><div><strong>${esc(x.name)}</strong><p class="mut">${x.from ? esc(x.from) + '，' : ''}${x.waive ? '免修不給學分' : x.cr + ' 學分'}</p></div><div class="act">${pills('ov', x.id, x)}<button class="del" data-a="exdel" data-id="${esc(x.id)}" aria-label="刪除${esc(x.name)}"${dis()}>${X}</button></div></div>`).join('')}</div>` : ''; }).join('');
  $('exempty').hidden = ex.length > 0;
  for (const i of ['imgo', 'addgo', 'filego']) $(i).disabled = !ready;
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

function plan(tl) {
  const st = cfg(), t = ui.term, me = tl.per[t], { rows, base, term } = me, s = summarize(me.recs, st), cs = rows.map(x => x.c), have = new Set(cs.map(c => c.code)), now = t === '1151';
  $('bar').innerHTML = seg('學年', ['115', '116', '117'].map(y => ['year', y, y, t.startsWith(y)]), '<span>學年</span>') + seg('學期', [['1', '上學期'], ['2', '下學期']].map(([x, n]) => ['half', x, n, t[3] === x])) +
    (now ? '' : seg('方案', ['A', 'B'].map(p => ['plan', p, '方案 ' + p, p === st.plan, dis()]))) +
    `<div class="stat"><span><span class="num">${me.cr}</span> / ${st.cap} 學分</span><span>到這學期還差 <span class="num">${s.left}</span></span>${me.bad ? `<span class="bad">${me.bad} 門衝堂</span>` : ''}${me.cr > st.cap ? `<span class="bad">超過上限 ${me.cr - st.cap} 學分</span>` : ''}</div>`;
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
    $('p-cmp').innerHTML = `<table><thead><tr><th></th><th>方案 A</th><th>方案 B</th></tr></thead><tbody>${[[`${tn(t)} 學分`, y => y.m.cr], ['全部已排', y => y.all], ['衝堂', y => y.bad ? y.bad + ' 門' : '沒有'], ['畢業還差', y => y.s.left], ...CATS.map(c => [c.name + '還差', y => y.s.cats.find(z => z.id === c.id).left]), ['通識領域', y => y.s.gen.domains.length + ' / 4']].map(([n, f]) => `<tr><th scope="row">${n}</th><td>${f(x[0])}</td><td>${f(x[1])}</td></tr>`).join('')}</tbody></table>`;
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
  if (v === 'overview') overview(tl, summarize(tl.recs, cfg())); else if (v === 'exempt') exempt(); else plan(tl);
  if (k) document.querySelector(`[data-k="${CSS.escape(k)}"]`)?.focus({ preventScroll: true });
}
const go = v => { if (view() === v) render(); else location.hash = v; };
const term = t => { ui.term = t; ui.base = ''; ui.slot = null; ui.shown = 20; };
const toSide = () => { if (innerWidth <= 900) $('tabs').scrollIntoView({ block: 'start' }); };

const act = {
  year(y) { term(y + ui.term[3]); render(); }, half(h) { term(ui.term.slice(0, 3) + h); render(); },
  term(t) { term(t); go('plan'); }, tab(id) { ui.tab = id; render(); },
  find(id) { const [t, b] = id.split('|'); $('q').value = ''; ui = { ...ui, ...fresh(), term: t, tab: 'find', base: b }; go('plan'); },
  slot(id) { const s = id.split('-').map(Number), same = ui.slot?.join() === s.join(); ui.slot = same ? null : s; ui.base = ''; ui.day = ''; ui.shown = 20; ui.tab = 'find'; render(); if (!same) toSide(); },
  f(id) { const [k, v] = id.split('|'); ui[k] = ui[k] === v ? '' : v; if (k === 'cat') ui.dom = ''; if (k === 'day') ui.slot = null; ui.shown = 20; render(); },
  tog(k) { ui[k] = !ui[k]; ui.shown = 20; render(); },
  unslot() { ui.slot = null; render(); }, unbase() { ui.base = ''; render(); }, more() { ui.shown += 20; render(); },
  goto(id) { ui.tab = 'picked'; render(); const e = $('pk-' + id); e?.scrollIntoView({ block: 'center' }); e?.focus({ preventScroll: true }); },
  plan(id) { set('settings', { k: 'set', ...cfg(), plan: id }); },
  pick(id) { const t = ui.term, p = cfg().plan, k = key(t, p, id); docs.has(k) ? del(k) : set(k, t === '1151' ? { k: 'now', code: id, name: get(t, id).name } : { k: 'pick', plan: p, term: t, code: id, name: get(t, id).name }); },
  goimport() { go('exempt'); },
  imgo() { incoming = parseImport($('imtext').value, all); render(); $('impre').scrollIntoView({ block: 'nearest' }); },
  imcancel() { incoming = null; $('imtext').value = ''; render(); },
  filego() { $('imfile').click(); },
  async imrep() {
    const r = incoming; if (!ready || !r?.items) return; incoming = null; $('imtext').value = '';
    if (r.docs) { const keep = new Set(r.docs.map(d => d[0])); for (const [k, d] of [...docs]) if (['now', 'pick'].includes(d.k) && !keep.has(k)) await del(k); for (const [k, d] of r.docs) await set(k, d); }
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
addEventListener('hashchange', () => { render(); scrollTo(0, 0); });

async function start(s) {
  if (s?.v === 2 && TERMS.includes(s.ui.term)) { ui = s.ui; $('q').value = s.q; }
  $('acat').innerHTML = '<option value="">依課名自動判斷</option>' + CATS.map(c => `<option value="${c.id}">${c.name}</option>`).join(''); $('bsave').hidden = inClaude; $('where').hidden = inClaude;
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
hot?.ready ? hot.ready(start) : start(hot?.data);

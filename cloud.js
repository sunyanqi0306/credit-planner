// Google 登入與雲端同步（只在公開網址版使用）
import { config } from './firebase-config.js';
const SYNC = 'credit-planner-uid', LOCAL = 'credit-planner', $ = id => document.getElementById(id), box = $('acct'), btn = $('acctbtn');
const P = window.planner || await new Promise(r => addEventListener('planner', () => r(window.planner), { once: true }));
const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
let fb = null, user = null, stop = null, state = 'out', msg = '', pending = false, choice = null, loading = null, open = false;
const count = m => { const v = [...m.values()], e = m.get('exempt')?.items?.length || 0, n = v.filter(d => ['now', 'pick', 'old'].includes(d.k)).length; return `抵免 ${e} 門，課表 ${n} 門`; };
const real = m => [...m.values()].some(d => ['now', 'pick', 'old'].includes(d.k) || (d.k === 'exempt' && d.items?.length));
const stable = x => JSON.stringify(x, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a < b ? -1 : 1)) : v);
const same = (a, b) => a.size === b.size && [...a].every(([k, d]) => b.has(k) && stable(d) === stable(b.get(k)));
const signed = () => localStorage.getItem(SYNC);

function draw() {
  btn.textContent = user && state === 'in' ? '帳號' : '登入'; btn.setAttribute('aria-expanded', open); box.hidden = !open; if (!open) return;
  const b = (a, t, main, off) => `<button data-c="${a}"${main ? ' class="main"' : ''}${off ? ' disabled' : ''}>${t}</button>`, m = msg ? `<p class="w" role="alert">${esc(msg)}</p>` : '';
  box.innerHTML = state === 'busy' ? '<p role="status">處理中，請稍候。</p>'
    : state === 'choose' ? `<h3>要用哪一份資料</h3><p>雲端和這台裝置的資料不一樣。選了之後，另一份會被取代。</p><p>雲端：${count(choice.cloud)}<br>這台：${count(choice.local)}</p>${m}<div class="btns">${b('cloud', '用雲端的', true)}${b('local', '用這台的')}${b('cancel', '取消登入')}</div>`
    : state === 'in' ? `<h3>已登入</h3><p>${esc(user.email || '')}</p><p>${pending ? '有修改還沒傳到雲端，連上網路後會自動上傳。' : '資料都存到雲端了。'}</p>${m}<div class="btns">${b('logout', '登出')}${b('close', '關閉')}</div>`
    : `<h3>${signed() ? '請重新登入' : '登入後可以同步'}</h3><p>用同一個 Google 帳號，手機和電腦會看到同一份資料。你的抵免清單和課表會存到雲端，只有你的帳號讀得到。</p>${m}<div class="btns">${b('login', fb ? '用 Google 登入' : '準備中', true, !fb)}${b('close', '關閉')}</div>`;
}
const why = e => ({ 'auth/popup-blocked': '瀏覽器擋住了登入視窗。請允許彈出視窗後再試。', 'auth/popup-closed-by-user': '登入視窗關掉了，還沒有登入。', 'auth/cancelled-popup-request': '', 'auth/network-request-failed': '連不上網路，請稍後再試。', 'auth/unauthorized-domain': '這個網址還沒有設定可以登入。', 'permission-denied': '雲端拒絕存取，請稍後再試。' }[e?.code] ?? '登入沒有完成，請檢查網路後再試一次。');

// 要先載好，按下登入時才能馬上開視窗，不會被手機擋掉
const load = () => loading ||= import('./fb.js').then(m => { fb = m.init(config); fb.onUser(u => { user = u; if (u) enter().catch(fail); else if (signed()) { state = 'out'; open = true; P.lock('登入已經過期。請重新登入，才能看到雲端的資料。'); draw(); } else draw(); }); draw(); }).catch(() => { loading = null; msg = '登入功能載不到，請檢查網路後重新開啟這一頁。'; draw(); });
async function fail(e) { console.warn(e?.code || e); msg = why(e); if (signed()) { state = 'in'; P.lock('讀不到雲端的資料，現在不能修改。請重新開啟這一頁。'); } else { state = 'out'; user = null; P.unlock(); } open = true; draw(); }

async function enter() {
  if (state !== 'out') return;
  if (signed() === user.uid) return follow();
  state = 'busy'; draw(); P.lock('登入中');
  const local = P.docs(), cloud = await fb.load(user.uid);
  if (real(local) && real(cloud) && !same(local, cloud)) { choice = { local, cloud }; state = 'choose'; open = true; P.say(''); return draw(); }
  await settle(real(local) ? local : null, cloud);
}
// keep 是要上傳的那一份；沒有就用雲端的。確定存好了才清掉這台的
async function settle(keep, cloud) {
  state = 'busy'; draw(); if (keep && !same(keep, cloud)) await fb.replace(user.uid, keep, cloud);
  localStorage.setItem(SYNC, user.uid); localStorage.removeItem(LOCAL); choice = null; msg = ''; follow();
}
function follow() {
  const uid = user.uid; let first = true; state = 'in'; stop?.();
  P.attach({ set: async (id, d) => { fb.set(uid, id, d).catch(bad); }, del: async id => { fb.del(uid, id).catch(bad); } });
  stop = fb.listen(uid, s => { pending = s.pending; if (first && s.cached && !s.docs.size) { P.lock('讀取雲端資料中'); return draw(); } if (first || s.changed) P.show(s.docs); first = false; draw(); }, fail);
  $('where').textContent = '資料存在你的雲端帳號。也可以另外存一份備份。'; draw();
}
const bad = () => P.say('沒有存到。請檢查網路後再試一次。');

const act = {
  async login() { msg = ''; try { user = await fb.login(); } catch (e) { msg = why(e); return draw(); } enter().catch(fail); },
  cloud: () => settle(null, choice.cloud).catch(fail), local: () => settle(choice.local, choice.cloud).catch(fail),
  async cancel() { state = 'busy'; draw(); await fb.logout(); location.reload(); },
  async logout() {
    const done = await Promise.race([fb.flush().then(() => true, () => false), new Promise(r => setTimeout(r, 5000, false))]);
    if (!done) { msg = '還有修改沒傳到雲端，現在登出會不見。連上網路後再登出。'; return draw(); }
    state = 'busy'; draw(); stop?.(); stop = null; localStorage.removeItem(SYNC); await fb.logout(); location.reload();
  },
  close() { open = false; msg = ''; draw(); },
};
if (config) {
  btn.hidden = false; draw(); if (signed()) load();
  btn.addEventListener('click', () => { open = !open; if (open) { load(); scrollTo({ top: 0 }); } draw(); });
  box.addEventListener('click', e => { const a = e.target.closest('[data-c]')?.dataset.c; if (a) act[a](); });
}

// 安裝提示與離線功能（只在公開網址版使用）
// 自動更新：打開、切回來、恢復連線和每 15 分鐘檢查一次。新版下載好後，等你沒在輸入時才換
if ('serviceWorker' in navigator) {
  const sw = navigator.serviceWorker; let had = !!sw.controller, reg = null, ready = false, gone = false;
  const swap = () => { if (gone || !(window.planner?.idle() ?? false)) return; if (ready) { gone = true; window.planner.keep(); location.reload(); } else if (reg?.waiting && sw.controller) reg.waiting.postMessage('go'); };
  sw.addEventListener('controllerchange', () => { if (had) { ready = true; swap(); } had = true; });
  const check = () => reg?.update().catch(() => {});
  sw.register('sw.js').then(r => { reg = r; r.addEventListener('updatefound', () => r.installing?.addEventListener('statechange', swap)); swap(); }).catch(() => {});
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); swap(); });
  addEventListener('online', check); setInterval(check, 15 * 60e3); setInterval(swap, 3000);
}
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), android = /Android/.test(navigator.userAgent);
let hidden = false; try { hidden = localStorage.getItem('install-hidden') === '1'; } catch {}
const box = document.getElementById('install'), txt = box.querySelector('p'), go = box.querySelector('.main'); let ask = null;
if (!standalone && !hidden && (ios || android)) {
  txt.textContent = ios ? '用 Safari 開啟，按分享鈕，選「加入主畫面」。請裝好後再從主畫面打開並匯入資料，因為兩邊的資料是分開的。' : '按瀏覽器右上角選單，選「安裝應用程式」或「加到主畫面」。';
  box.hidden = false;
}
addEventListener('beforeinstallprompt', e => { e.preventDefault(); if (hidden) return; ask = e; txt.textContent = '裝好後會有自己的圖示，沒有網路也能打開。'; go.hidden = false; box.hidden = false; });
go.addEventListener('click', async () => { if (!ask) return; ask.prompt(); await ask.userChoice; ask = null; box.hidden = true; });
box.querySelector('.no').addEventListener('click', () => { box.hidden = true; try { localStorage.setItem('install-hidden', '1'); } catch {} });
addEventListener('appinstalled', () => { box.hidden = true; });

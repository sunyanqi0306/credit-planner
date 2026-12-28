// 安裝提示與離線功能（只在公開網址版使用）
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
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

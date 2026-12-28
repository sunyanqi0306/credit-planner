// 在手機本機辨識圖片文字，圖片不會離開這台裝置
import * as ort from './ort.wasm.min.mjs';
import { init } from './esearch-ocr.js';
const at = f => new URL(f, import.meta.url).href;
ort.env.wasm.wasmPaths = at('./'); ort.env.wasm.numThreads = globalThis.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1; ort.env.wasm.proxy = false;
const FILES = { det: ['PP-OCRv6_tiny_det.ort', 1882568], rec: ['PP-OCRv6_small_rec.ort', 21290816] };
let engine, tick = () => {};
async function load(say) {
  let got = 0; const total = FILES.det[1] + FILES.rec[1];
  const bin = async ([f, n]) => { const r = await fetch(at(f)); if (!r.ok) throw Error('下載失敗'); const out = new Uint8Array(n), rd = r.body.getReader(); let p = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; if (p + value.length > n) throw Error('檔案大小不符'); out.set(value, p); p += value.length; got += value.length; say(`準備辨識工具 ${Math.round(got / total * 100)}%`); } if (p !== n) throw Error('下載不完整'); return out; };
  const [det, rec, dic] = await Promise.all([bin(FILES.det), bin(FILES.rec), fetch(at('ppocrv6_dict.txt')).then(r => { if (!r.ok) throw Error('下載失敗'); return r.text(); })]);
  return init({ ort, ortOption: { executionProviders: ['wasm'] }, det: { input: det.buffer }, rec: { input: rec.buffer, decodeDic: dic.replace(/^\r?\n/, ''), optimize: { space: false }, on: (i, _, n) => tick(i, n) } });
}
// file：圖片檔。turn：先順時針轉幾度。回傳 { boxes: [{ text, mean, box }], lines }
export async function read(file, { turn = 0, say = () => {} } = {}) {
  engine ||= load(say).catch(e => { engine = null; throw e; }); const o = await engine;
  const im = await createImageBitmap(file, { imageOrientation: 'from-image' }), k = Math.min(1, 1600 / Math.max(im.width, im.height)), w = Math.round(im.width * k), h = Math.round(im.height * k), side = turn % 180 !== 0;
  const c = document.createElement('canvas'); c.width = side ? h : w; c.height = side ? w : h; const x = c.getContext('2d', { willReadFrequently: true });
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.translate(c.width / 2, c.height / 2); x.rotate(turn * Math.PI / 180); x.imageSmoothingQuality = 'high'; x.drawImage(im, -w / 2, -h / 2, w, h); im.close?.();
  say('找出文字位置'); await new Promise(r => setTimeout(r, 30));
  const px = x.getImageData(0, 0, c.width, c.height), d = await o.det(px); let last = 0;
  tick = (i, n) => { if (performance.now() - last > 200) { last = performance.now(); say(`讀取文字 ${Math.min(99, Math.round((i + 1) / n * 100))}%`); } };
  const r = await o.rec(d), P = px.data, lum = (a, b) => { const i = (b * c.width + a) * 4; return P[i] * .3 + P[i + 1] * .59 + P[i + 2] * .11; };
  // 某一欄裡的橫線位置：整段寬度都在同一個高度變色才算
  const lines = (xa, xb) => { const a = Math.max(0, xa | 0), b = Math.min(c.width - 1, xb | 0), out = []; for (let y = 1; y < c.height - 1; y++) { let n = 0, m = 0; for (let i = a; i <= b; i += 2) { m++; if (Math.abs(lum(i, y + 1) - lum(i, y - 1)) > 8) n++; } if (m && n / m > .85 && !(out.at(-1) >= y - 3)) out.push(y); } return out; };
  return { boxes: r.map(({ text, mean, box }) => ({ text, mean, box })), lines };
}

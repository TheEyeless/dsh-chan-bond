import { analyze } from '../lib/chan.js';
import { deflateSync, crc32 } from 'node:zlib';
import { writeFileSync } from 'node:fs';

// ---------- 极简 PNG 编码 ----------
function pngEncode(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const idat = deflateSync(raw, { level: 9 });
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body) >>> 0);
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8bit RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------- 画布 ----------
const W = 1680;
const H = 900;
const img = Buffer.alloc(W * H * 4);
const bg = [13, 17, 23, 255];
for (let i = 0; i < W * H; i++) img.set(bg, i * 4);

function setPx(x, y, c) {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (Math.round(y) * W + Math.round(x)) * 4;
  img[i] = c[0]; img[i + 1] = c[1]; img[i + 2] = c[2]; img[i + 3] = c[3];
}
function line(x1, y1, x2, y2, c, wdt = 1) {
  const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1));
  for (let s = 0; s <= steps; s++) {
    const x = x1 + ((x2 - x1) * s) / steps;
    const y = y1 + ((y2 - y1) * s) / steps;
    for (let dx = -wdt / 2; dx <= wdt / 2; dx++)
      for (let dy = -wdt / 2; dy <= wdt / 2; dy++) setPx(x + dx, y + dy, c);
  }
}
function rect(x1, y1, x2, y2, c) {
  for (let y = Math.round(y1); y <= Math.round(y2); y++)
    for (let x = Math.round(x1); x <= Math.round(x2); x++) setPx(x, y, c);
}

// ---------- 数据 ----------
const res = await fetch('https://stock2.finance.sina.com.cn/futures/api/jsonp.php/var%20_=/InnerFuturesNewService.getDailyKLine?symbol=T0', { signal: AbortSignal.timeout(60000) });
const rows = JSON.parse((await res.text()).match(/=\((.*)\)\s*;?\s*$/s)[1]);
const bars = rows.map((r) => ({
  t: Math.round(Date.parse(r.d + 'T00:00:00+08:00') / 1000),
  o: parseFloat(r.o), h: parseFloat(r.h), l: parseFloat(r.l), c: parseFloat(r.c), v: parseFloat(r.v),
}));
const a = analyze(bars, { minBiLen: 6 });

// 取最后 200 根日线
const N = 200;
const view = bars.slice(-N);
const viewStart = view[0].t;
const viewEnd = view[view.length - 1].t;

const PAD_L = 56, PAD_R = 120, PAD_T = 30, PAD_B = 46;
const pw = W - PAD_L - PAD_R;
const ph = H - PAD_T - PAD_B;
let min = Math.min(...view.map((b) => b.l));
let max = Math.max(...view.map((b) => b.h));
// 让 bi/xd 也纳入范围
for (const b of a.bi) if (b.startDt >= viewStart) { min = Math.min(min, b.low); max = Math.max(max, b.high); }
const pad = (max - min) * 0.05;
min -= pad; max += pad;

const X = (t) => PAD_L + ((t - viewStart) / (viewEnd - viewStart)) * pw;
const Y = (p) => PAD_T + (1 - (p - min) / (max - min)) * ph;

// 网格
for (let i = 0; i <= 5; i++) {
  const p = min + ((max - min) * i) / 5;
  line(PAD_L, Y(p), W - PAD_R, Y(p), [40, 48, 60, 255]);
}

// K线
const UP = [255, 82, 82, 255];
const DOWN = [38, 166, 154, 255];
for (let i = 0; i < N; i++) {
  const b = view[i];
  const x = X(b.t);
  const c = b.c >= b.o ? UP : DOWN;
  line(x, Y(b.h), x, Y(b.l), c, 1);
  rect(x - 3, Y(Math.max(b.o, b.c)), x + 3, Y(Math.min(b.o, b.c)), c);
}

// 中枢
const zsInView = a.zs.filter((z) => z.edt >= viewStart && z.sdt <= viewEnd);
for (const z of zsInView) {
  const x1 = X(Math.max(z.sdt, viewStart));
  const x2 = X(Math.min(z.edt, viewEnd));
  const y1 = Y(z.zg);
  const y2 = Y(z.zd);
  rect(x1, y1, x2, y2, [148, 163, 184, 26]);
  line(x1, y1, x2, y1, [148, 163, 184, 150]);
  line(x1, y2, x2, y2, [148, 163, 184, 150]);
  line(x1, y1, x1, y2, [148, 163, 184, 150]);
  line(x2, y1, x2, y2, [148, 163, 184, 150]);
}

// 笔
for (const b of a.bi) {
  if (b.endDt < viewStart) continue;
  const c = b.dir === 'up' ? [255, 176, 32, 255] : [64, 196, 255, 255];
  line(X(b.startDt), Y(b.start), X(b.endDt), Y(b.end), c, 2);
}

// 线段
for (const xd of a.xd) {
  if (xd.endDt < viewStart) continue;
  const c = xd.dir === 'up' ? [255, 112, 67, 255] : [66, 165, 245, 255];
  line(X(xd.startDt), Y(xd.start), X(xd.endDt), Y(xd.end), c, 3);
}

// 买卖点
for (const p of a.bs) {
  if (p.dt < viewStart) continue;
  const x = X(p.dt);
  if (p.side === 'buy') {
    const y = Y(p.px);
    line(x - 7, y + 8, x, y - 4, [255, 82, 82, 255], 2);
    line(x, y - 4, x + 7, y + 8, [255, 82, 82, 255], 2);
    line(x - 7, y + 8, x + 7, y + 8, [255, 82, 82, 255], 2);
  } else {
    const y = Y(p.px);
    line(x - 7, y - 8, x, y + 4, [38, 166, 154, 255], 2);
    line(x, y + 4, x + 7, y - 8, [38, 166, 154, 255], 2);
    line(x - 7, y - 8, x + 7, y - 8, [38, 166, 154, 255], 2);
  }
}

// ---------- 5x7 点阵字体（数字与 - .） ----------
const FONT = {
  "0": ["111", "101", "101", "101", "111"],
  "1": ["010", "110", "010", "010", "111"],
  "2": ["111", "001", "111", "100", "111"],
  "3": ["111", "001", "111", "001", "111"],
  "4": ["101", "101", "111", "001", "001"],
  "5": ["111", "100", "111", "001", "111"],
  "6": ["111", "100", "111", "101", "111"],
  "7": ["111", "001", "010", "010", "010"],
  "8": ["111", "101", "111", "101", "111"],
  "9": ["111", "101", "111", "001", "111"],
  "-": ["000", "000", "111", "000", "000"],
  ".": ["000", "000", "000", "000", "010"],
  " ": ["000", "000", "000", "000", "000"],
};
function text(x, y, str, c, scale = 1) {
  let cx = x;
  for (const ch of str) {
    const glyph = FONT[ch] ?? FONT[" "];
    for (let r = 0; r < 5; r++)
      for (let col = 0; col < 3; col++)
        if (glyph[r][col] === "1")
          for (let dy = 0; dy < scale; dy++)
            for (let dx = 0; dx < scale; dx++) setPx(cx + col * scale + dx, y + r * scale + dy, c);
    cx += 4 * scale;
  }
}

// 价格标尺（右侧）
for (let i = 0; i <= 5; i++) {
  const p = min + ((max - min) * i) / 5;
  const label = p.toFixed(2);
  text(W - PAD_R + 6, Y(p) - 3, label, [156, 163, 175, 255], 1);
}

// 买卖点标注
for (const p of a.bs) {
  if (p.dt < viewStart) continue;
  const x = X(p.dt);
  const c = p.side === 'buy' ? [255, 130, 130, 255] : [130, 220, 200, 255];
  text(x - 8, p.side === 'buy' ? Y(p.px) + 14 : Y(p.px) - 20, p.type, c, 1);
}

writeFileSync(new URL('chart.png', import.meta.url), pngEncode(W, H, img));
console.log('written chart.png, zs in view:', zsInView.length);

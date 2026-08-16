import { analyze, CZSC, checkFxs, checkBi, removeInclude } from '../lib/chan.js';

// ---------- 合成数据：包含关系 + 分型 + 笔 ----------
function mk(dt, o, h, l, c, v = 100) {
  return { t: dt, o, h, l, c, v };
}

function testInclude() {
  const k1 = { dt: 1, o: 10, h: 12, l: 9, c: 11, v: 10, elements: [{}] };
  const k2 = { dt: 2, o: 11, h: 13, l: 10, c: 12, v: 10, elements: [{}] };
  const k3 = { dt: 3, o: 12, h: 12.5, l: 11, c: 11.5, v: 10 };
  const [inc, k4] = removeInclude(k1, k2, k3);
  console.log('include(up):', inc, 'h/l:', k4.h, k4.l, 'expect 13 / 11');
  if (k4.h !== 13 || k4.l !== 11) throw new Error('include up FAIL');

  const k1d = { dt: 1, o: 11, h: 13, l: 10, c: 12, v: 10, elements: [{}] };
  const k2d = { dt: 2, o: 12, h: 12, l: 9, c: 9.5, v: 10, elements: [{}] };
  const k3d = { dt: 3, o: 9.5, h: 11, l: 9.5, c: 10, v: 10 };
  const [inc2, k4d] = removeInclude(k1d, k2d, k3d);
  console.log('include(down):', inc2, 'h/l:', k4d.h, k4d.l, 'expect 11 / 9');
  if (k4d.h !== 11 || k4d.l !== 9) throw new Error('include down FAIL');
}

function testFxBi() {
  // 一个标准向上笔：底分型 → 顶分型，6根无包含K线
  const bars = [
    mk(1, 100.5, 101, 100, 101),       // 底分型左
    mk(2, 100, 100.5, 99, 100),        // 底分型中间（低点99）
    mk(3, 100.5, 102, 100.5, 101.5),   // 底分型右
    mk(4, 101.5, 103, 101, 102.5),     // 上升
    mk(5, 102.5, 105, 103.5, 104.5),   // 顶分型中间（高点105）
    mk(6, 104, 104, 102, 103),         // 顶分型右
    mk(7, 103, 104.5, 102.5, 104),     // 回落
  ];
  const c = new CZSC(bars.map((b) => ({ dt: b.t, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v })));
  console.log('bi count:', c.biList.length, 'dir:', c.biList[0]?.dir, 'start/end:', c.biList[0]?.start, c.biList[0]?.end);
  if (c.biList.length !== 1 || c.biList[0].dir !== 'up' || c.biList[0].start !== 99 || c.biList[0].end !== 105) {
    throw new Error('fx/bi FAIL: ' + JSON.stringify(c.biList));
  }
}

function testBiAlternation(bis, tag) {
  for (let i = 1; i < bis.length; i++) {
    if (bis[i].dir === bis[i - 1].dir) throw new Error(`${tag}: 笔方向未交替 @${i}`);
    // 顶底交替且价格相接
    if (bis[i - 1].dir === 'up' && bis[i].start !== bis[i - 1].end) {
      // 允许后续笔在更高/更低处分型，但笔必须首尾相接
      throw new Error(`${tag}: 笔价格不衔接 @${i}`);
    }
  }
}

function testXdAlternation(xds, tag) {
  for (let i = 1; i < xds.length; i++) {
    if (xds[i].dir === xds[i - 1].dir) throw new Error(`${tag}: 线段方向未交替 @${i}`);
    if (xds[i].start !== xds[i - 1].end) throw new Error(`${tag}: 线段价格不衔接 @${i}`);
  }
}

testInclude();
testFxBi();
console.log('== 合成用例通过 ==');

// ---------- 真实数据：T0 日线 ----------
const res = await fetch('https://stock2.finance.sina.com.cn/futures/api/jsonp.php/var%20_=/InnerFuturesNewService.getDailyKLine?symbol=T0', { signal: AbortSignal.timeout(30000) });
const text = await res.text();
const m = text.match(/=\((.*)\)\s*;?\s*$/s);
const rows = JSON.parse(m[1]);
const bars = rows.map((r) => ({
  t: Math.round(Date.parse(r.d + 'T00:00:00+08:00') / 1000),
  o: parseFloat(r.o), h: parseFloat(r.h), l: parseFloat(r.l), c: parseFloat(r.c), v: parseFloat(r.v),
}));
console.log('T0 daily bars:', bars.length, rows[0].d, '→', rows[rows.length - 1].d);

const a = analyze(bars, { minBiLen: 6 });
console.log('stat:', JSON.stringify(a.stat));
testBiAlternation(a.bi, 'T0-bi');
testXdAlternation(a.xd, 'T0-xd');

console.log('first 5 bi:', a.bi.slice(0, 5).map((b) => `${b.dir} ${b.startDt} ${b.start}→${b.end}`).join(' | '));
console.log('last 5 bi:', a.bi.slice(-5).map((b) => `${b.dir} ${b.startDt} ${b.start}→${b.end}`).join(' | '));
console.log('first 3 xd:', a.xd.slice(0, 3).map((x) => `${x.dir} ${x.start}→${x.end} finished=${x.finished}`).join(' | '));
console.log('last 3 xd:', a.xd.slice(-3).map((x) => `${x.dir} ${x.start}→${x.end} finished=${x.finished}`).join(' | '));
console.log('zs count:', a.zs.length, 'last zs:', JSON.stringify(a.zs[a.zs.length - 1] ?? null));
console.log('trend:', JSON.stringify(a.trend));
console.log('bs:', a.bs.map((b) => `${b.type}@${b.dt}(px=${b.px})`).join(' | '));
console.log('ubi:', JSON.stringify(a.ubi));

// 中枢 zg>=zd 与时间顺序检查
for (const z of a.zs) {
  if (z.zg < z.zd) throw new Error('invalid zs');
  if (z.edt < z.sdt) throw new Error('zs time order');
}
console.log('== 真实数据全部通过 ==');

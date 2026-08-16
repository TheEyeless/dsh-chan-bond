import { readFileSync, writeFileSync } from 'node:fs';
import { CZSC, getZsSeq } from '../lib/chan.js';

const rows = JSON.parse(readFileSync(new URL('t0-daily.json', import.meta.url), 'utf8'));
const bars = rows.map((r) => ({
  t: Math.round(Date.parse(r.d + 'T00:00:00+08:00') / 1000),
  o: parseFloat(r.o), h: parseFloat(r.h), l: parseFloat(r.l), c: parseFloat(r.c), v: parseFloat(r.v),
}));

const dstr = (unix) => {
  const d = new Date((unix + 8 * 3600) * 1000); // 北京时间墙钟
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
};

const raws = bars.map((b, i) => ({ dt: b.t, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v, id: i }));
const c = new CZSC(raws, { minBiLen: 6 });
const out = c.biList.map((b) => [dstr(b.startDt), b.start, dstr(b.endDt), b.end, b.dir]);
writeFileSync(new URL('js-bis.json', import.meta.url), JSON.stringify(out));
console.log('js bi count:', out.length);

const zsAll = getZsSeq(c.finishedBis);
const valid = zsAll.filter((z) => z.isValid);
const out2 = valid.map((z) => [dstr(z.sdt), dstr(z.edt), z.sdir, z.zg, z.zd, z.gg, z.dd]);
writeFileSync(new URL('js-zs.json', import.meta.url), JSON.stringify(out2));
console.log('js zs count:', out2.length, '(all:', zsAll.length, ')');
console.log('zs first:', out2.slice(0, 2));
console.log('zs last:', out2.slice(-2));

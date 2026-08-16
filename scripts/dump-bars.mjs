import { writeFileSync } from 'node:fs';
const res = await fetch('https://stock2.finance.sina.com.cn/futures/api/jsonp.php/var%20_=/InnerFuturesNewService.getDailyKLine?symbol=T0', { signal: AbortSignal.timeout(60000) });
const text = await res.text();
const rows = JSON.parse(text.match(/=\((.*)\)\s*;?\s*$/s)[1]);
const bars = rows.map((r) => ({ d: r.d, o: r.o, h: r.h, l: r.l, c: r.c, v: r.v }));
writeFileSync(new URL('t0-daily.json', import.meta.url), JSON.stringify(bars));
console.log('saved', bars.length);

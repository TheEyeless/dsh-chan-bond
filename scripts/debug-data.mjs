import { getBars } from '../lib/data.js';
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';

// 手工模拟 fetchDaily 流程
const url = 'https://stock2.finance.sina.com.cn/futures/api/jsonp.php/var%20_=/InnerFuturesNewService.getDailyKLine?symbol=T0';
try {
  const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
  console.log('fetch status', res.status);
  const text = await res.text();
  console.log('text len', text.length, text.slice(0, 80));
  const m = text.match(/=\((.*)\)\s*;?\s*$/s);
  console.log('regex match', !!m);
  const rows = m ? JSON.parse(m[1]) : null;
  console.log('rows type', Array.isArray(rows), 'len', rows?.length);
} catch (e) {
  console.log('FETCH FAIL', e.message);
}

// 写缓存测试
const dir = join(homedir(), '.dsh', 'storages', 'dsh-chan-bond', 'T9999');
try {
  await mkdir(dir, { recursive: true });
  const p = join(dir, 'day.json');
  await writeFile(p, JSON.stringify({ ok: 1 }));
  console.log('cache write OK');
  const txt = await readFile(p, 'utf8');
  console.log('cache read OK', txt);
} catch (e) {
  console.log('CACHE FAIL', e.message, e.code);
}

const r = await getBars('T9999', 'day', { ttlMs: 0 }).catch((e) => ({ err: e.message }));
console.log('getBars →', r.err ?? `bars=${r.bars?.length}`);

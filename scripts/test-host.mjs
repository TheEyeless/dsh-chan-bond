import { apply } from '../index.js';

// mock cordis ctx：收集路由并直接调用 handler
const routes = new Map();
const ctx = {
  effect: (fn, _label) => fn(),
  webServer: {
    register: ({ path, handler }) => {
      routes.set(path, handler);
      return () => {};
    },
  },
};
apply(ctx);
console.log('routes:', [...routes.keys()]);

function mockReq(path) {
  return { url: path, method: 'GET' };
}
function mockRes() {
  return {
    status: 200,
    body: null,
    writeHead(status, headers) {
      this.status = status;
      this.headers = headers;
    },
    end(body) {
      this.body = body;
      this.done = true;
    },
  };
}

async function call(path) {
  const handler = routes.get(path.split('?')[0]);
  if (!handler) throw new Error('no route: ' + path);
  const res = mockRes();
  await handler(mockReq(path), res);
  const j = JSON.parse(res.body);
  console.log('==', path, '→ status', res.status, j.error ? 'ERROR: ' + j.error : '');
  return j;
}

const info = await call('/dsh-chan-bond/info');
console.log('  symbols:', info.symbols.map((s) => s.code + ' ' + s.name).join(' | '));
console.log('  periods:', info.periods.map((p) => p.code).join(' | '));

const chan = await call('/dsh-chan-bond/chan?symbol=T9999&period=day&minBiLen=6&limit=4000');
console.log('  chan: bars=%d bi=%d xd=%d zs=%d bs=%d source=%s trend=%s',
  chan.bars.length, chan.stat.biCount, chan.stat.xdCount, chan.stat.zsCount, chan.stat.bsCount,
  chan.source, chan.trend.desc);
console.log('  last bar:', JSON.stringify(chan.bars[chan.bars.length - 1]));
console.log('  last bs:', JSON.stringify(chan.bs.slice(-3)));

const w = await call('/dsh-chan-bond/chan?symbol=T9999&period=week&minBiLen=6&limit=4000');
console.log('  week bars:', w.bars.length, 'first:', JSON.stringify(w.bars[0]), 'last:', JSON.stringify(w.bars[w.bars.length - 1]));

const m5 = await call('/dsh-chan-bond/chan?symbol=T9999&period=5m&minBiLen=6&limit=4000');
console.log('  5m bars:', m5.bars.length, 'first:', JSON.stringify(m5.bars[0]), 'last:', JSON.stringify(m5.bars[m5.bars.length - 1]));

const q = await call('/dsh-chan-bond/quote?symbol=T9999');
console.log('  quote:', JSON.stringify(q));

const rt = await call('/dsh-chan-bond/realtime?symbol=T9999');
console.log('  realtime bars:', rt.bars.length, 'quote:', rt.quote ? rt.quote.price : null);

// 其他品种快速验证
for (const sym of ['TL9999', 'TF9999', 'TS9999']) {
  const r = await call(`/dsh-chan-bond/chan?symbol=${sym}&period=day&minBiLen=6&limit=4000`);
  console.log(`  ${sym}: bars=${r.bars.length} bi=${r.stat.biCount} zs=${r.stat.zsCount} trend=${r.trend.desc}`);
}

// 参数错误
await call('/dsh-chan-bond/chan?symbol=BAD&period=day');
await call('/dsh-chan-bond/chan?symbol=T9999&period=bad');

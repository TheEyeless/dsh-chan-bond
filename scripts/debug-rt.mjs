import { getBars } from '../lib/data.js';
const { bars } = await getBars('T9999', '1m', {});
console.log('1m bars:', bars.length, 'first:', bars[0]?.t, 'last:', bars[bars.length - 1]?.t);

const now = Date.now();
console.log('Date.now():', now, '=', new Date(now).toString());
const d = new Date(now + 8 * 3600 * 1000);
const todayStart = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 1000 - 8 * 3600;
console.log('todayStart:', todayStart, '=', new Date((todayStart + 8 * 3600) * 1000).toISOString());
const todayBars = bars.filter((b) => b.t >= todayStart);
console.log('today bars:', todayBars.length);
const last = bars[bars.length - 1];
console.log('last bar iso:', new Date((last.t + 8 * 3600) * 1000).toISOString());

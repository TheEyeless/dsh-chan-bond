/**
 * dsh-chan-bond — 数据层
 *
 * 新浪财经国债期货接口（与 czsc/stocking 生态同源），全部由 host 端 Node 原生
 * fetch 直连（插件不受浏览器 CORS 限制）。
 *   - 日线：InnerFuturesNewService.getDailyKLine?symbol=T0     全量历史
 *   - 分钟：InnerFuturesNewService.getFewMinLine?symbol=T0&type=N  最近 ~1023 根
 *   - 实时：hq.sinajs.cn/list=nf_T0（需要 Referer）
 *
 * 磁盘缓存：~/.dsh/storages/dsh-chan-bond/<symbol>/<period>.json
 * 日线/周线/月线永久累积；分钟线保留最近 maxMinuteBars 根。
 */
import { homedir } from "node:os";
import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const MODULE_DIR = dirname(fileURLToPath(import.meta.url));
// 缓存根目录：默认 ~/.dsh/storages/dsh-chan-bond；
// 可用环境变量 DSH_CHAN_CACHE_ROOT 覆盖（测试/受控环境用）。
const CACHE_ROOT =
  process.env.DSH_CHAN_CACHE_ROOT ??
  join(homedir(), ".dsh", "storages", "dsh-chan-bond");

const DAILY_API = "https://stock2.finance.sina.com.cn/futures/api/jsonp.php/var%20_=/InnerFuturesNewService.getDailyKLine?symbol={code}";
const MINUTE_API = "https://stock2.finance.sina.com.cn/futures/api/jsonp.php/var%20_=/InnerFuturesNewService.getFewMinLine?symbol={code}&type={type}";
const QUOTE_API = "https://hq.sinajs.cn/list={code}";

/** 品种定义：看板代码 → 新浪代码 */
export const SYMBOLS = {
  TL9999: { sina: "TL0", name: "三十年国债期货", short: "TL" },
  T9999: { sina: "T0", name: "十年国债期货", short: "T" },
  TF9999: { sina: "TF0", name: "五年国债期货", short: "TF" },
  TS9999: { sina: "TS0", name: "二年国债期货", short: "TS" },
};

/** 周期定义 */
export const PERIODS = {
  "1m": { minute: 1, label: "1分", desc: "1分钟" },
  "5m": { minute: 5, label: "5分", desc: "5分钟" },
  "30m": { minute: 30, label: "30分", desc: "30分钟" },
  day: { minute: null, label: "日", desc: "日线" },
  week: { minute: null, label: "周", desc: "周线" },
  month: { minute: null, label: "月", desc: "月线" },
};

const CACHE_TTL = {
  "1m": 30 * 1000,      // 30 秒
  "5m": 45 * 1000,
  "30m": 60 * 1000,
  day: 60 * 60 * 1000,  // 1 小时
  week: 60 * 60 * 1000,
  month: 60 * 60 * 1000,
};
const MAX_MINUTE_BARS = 3000;

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchText(url, headers = {}, timeoutMs = 20000, retries = 2) {
  let lastErr;
  for (let i = 0; i <= retries; i++) {
    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } catch (e) {
      lastErr = e;
      if (i < retries) await sleep(300 * (i + 1));
    }
  }
  throw lastErr;
}

function parseJsonpArray(text) {
  const m = text.match(/=\((.*)\)\s*;?\s*$/s);
  if (!m) throw new Error("jsonp parse failed");
  return JSON.parse(m[1]);
}

function toUnix(dtStr) {
  // "2017-01-17" 或 "2026-08-14 15:15:00"
  const t = Date.parse(dtStr.replace(" ", "T") + (dtStr.length === 10 ? "T00:00:00+08:00" : "+08:00"));
  return Math.round(t / 1000);
}

export function dtToStr(unixSec) {
  // 北京时间墙钟（行情数据均为东八区）
  const d = new Date((unixSec + 8 * 3600) * 1000);
  const p = (x) => String(x).padStart(2, "0");
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`;
}

/** 按自然周聚合日线为周线（周取该周内所有交易日） */
export function resample(bars, period) {
  if (period === "week") return resampleWeekly(bars);
  if (period === "month") return resampleMonthly(bars);
  return bars;
}

function resampleWeekly(bars) {
  const out = [];
  for (const b of bars) {
    // 周一为一周开始（北京时间墙钟）
    const wall = new Date((b.t + 8 * 3600) * 1000);
    const day = wall.getUTCDay(); // 0=周日
    const offset = (day + 6) % 7; // 周一=0
    const monday = b.t - offset * 86400;
    const last = out[out.length - 1];
    if (last && last.t === monday) {
      last.h = Math.max(last.h, b.h);
      last.l = Math.min(last.l, b.l);
      last.c = b.c;
      last.v += b.v;
    } else {
      out.push({ t: monday, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v });
    }
  }
  return out;
}

function resampleMonthly(bars) {
  const out = [];
  for (const b of bars) {
    const wall = new Date((b.t + 8 * 3600) * 1000);
    const monthKey = b.t - (wall.getUTCDate() - 1) * 86400 - (b.t % 86400);
    const last = out[out.length - 1];
    if (last && last.t === monthKey) {
      last.h = Math.max(last.h, b.h);
      last.l = Math.min(last.l, b.l);
      last.c = b.c;
      last.v += b.v;
    } else {
      out.push({ t: monthKey, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v });
    }
  }
  return out;
}

async function cachePath(symbol, period) {
  const dir = join(CACHE_ROOT, symbol);
  await mkdir(dir, { recursive: true });
  return join(dir, `${period}.json`);
}

async function readCache(symbol, period) {
  try {
    const p = await cachePath(symbol, period);
    const raw = JSON.parse(await readFile(p, "utf8"));
    if (!Array.isArray(raw.bars)) return null;
    return raw;
  } catch {
    return null;
  }
}

async function writeCache(symbol, period, obj) {
  const p = await cachePath(symbol, period);
  const tmp = p + ".tmp";
  await writeFile(tmp, JSON.stringify(obj));
  await rename(tmp, p);
}

function mergeBars(oldBars, newBars, cap = Infinity) {
  const map = new Map();
  for (const b of oldBars) map.set(b.t, b);
  for (const b of newBars) map.set(b.t, b);
  const merged = [...map.values()].sort((a, b) => a.t - b.t);
  return cap === Infinity ? merged : merged.slice(-cap);
}

/** 拉取新浪日线（全量），写入缓存 */
async function fetchDaily(symbol) {
  const def = SYMBOLS[symbol];
  const text = await fetchText(DAILY_API.replace("{code}", def.sina));
  const rows = parseJsonpArray(text);
  const bars = rows.map((r) => ({
    t: toUnix(r.d),
    o: parseFloat(r.o),
    h: parseFloat(r.h),
    l: parseFloat(r.l),
    c: parseFloat(r.c),
    v: parseFloat(r.v) || 0,
  }));
  if (bars.length === 0) throw new Error("日线为空");
  const cached = await readCache(symbol, "day");
  const merged = cached ? mergeBars(cached.bars, bars) : bars;
  await writeCache(symbol, "day", { bars: merged, updatedAt: Date.now() });
  return merged;
}

/** 拉取新浪分钟线（最近 ~1023 根），并入缓存 */
async function fetchMinute(symbol, minuteType) {
  const def = SYMBOLS[symbol];
  const text = await fetchText(MINUTE_API.replace("{code}", def.sina).replace("{type}", String(minuteType)));
  const rows = parseJsonpArray(text);
  const bars = rows.map((r) => ({
    t: toUnix(r.d),
    o: parseFloat(r.o),
    h: parseFloat(r.h),
    l: parseFloat(r.l),
    c: parseFloat(r.c),
    v: parseFloat(r.v) || 0,
  }));
  if (bars.length === 0) throw new Error("分钟线为空");
  const cached = await readCache(symbol, `${minuteType}m`);
  const merged = cached ? mergeBars(cached.bars, bars, MAX_MINUTE_BARS) : bars.slice(-MAX_MINUTE_BARS);
  await writeCache(symbol, `${minuteType}m`, { bars: merged, updatedAt: Date.now() });
  return merged;
}

/**
 * 获取K线（缓存优先）。
 * @param symbol TL9999|T9999|TF9999|TS9999
 * @param period 1m|5m|30m|day|week|month
 */
export async function getBars(symbol, period, opts = {}) {
  if (!SYMBOLS[symbol]) throw new Error(`未知品种: ${symbol}`);
  const meta = PERIODS[period];
  if (!meta) throw new Error(`未知周期: ${period}`);

  let cache = await readCache(symbol, period);
  const fresh = cache && Date.now() - (cache.updatedAt ?? 0) < (opts.ttlMs ?? CACHE_TTL[period]);
  let bars = cache?.bars ?? [];
  let source = "cache";

  if (!fresh) {
    try {
      if (meta.minute) {
        bars = await fetchMinute(symbol, meta.minute);
      } else {
        // 日线全量（周/月由其聚合）
        let daily = (await readCache(symbol, "day"))?.bars;
        const dayFresh = daily && Date.now() - ((await readCache(symbol, "day"))?.updatedAt ?? 0) < CACHE_TTL.day;
        if (!daily || !dayFresh) daily = await fetchDaily(symbol);
        bars = resample(daily, period);
        // 缓存聚合结果
        await writeCache(symbol, period, { bars, updatedAt: Date.now(), source: "resample" });
      }
      source = "network";
    } catch (e) {
      // 网络失败 → 用缓存兜底
      source = "cache-stale";
      if (!bars || bars.length === 0) throw new Error(`无缓存且拉取失败: ${e?.message ?? e}`);
    }
  }

  const limit = opts.limit ?? bars.length;
  const sliced = bars.slice(-limit);
  return { bars: sliced, symbol, period, source, total: bars.length };
}

/**
 * 实时行情（新浪 nf_ 接口）。
 * 返回 { symbol, name, price, open, high, low, prevClose, changePercent,
 *        changeAmount, volume, amount, dt, time }
 */
export async function getQuote(symbol) {
  const def = SYMBOLS[symbol];
  const text = await fetchText(QUOTE_API.replace("{code}", `nf_${def.sina}`), {
    Referer: "https://finance.sina.com.cn",
  });
  const m = text.match(/"([^"]*)"/);
  if (!m) throw new Error("行情解析失败");
  const f = m[1].split(",");
  // 实测新浪 nf_ 期货格式：
  // [0]今开 [1]最高 [2]最低 [3]最新/收盘 [4]成交量 [5]成交额 [6]持仓量
  // [7]最新价 [9]涨停 [10]跌停 [13]昨收 [37]日期 [38]时间
  const price = parseFloat(f[7] ?? f[3]);
  const open = parseFloat(f[0]);
  const high = parseFloat(f[1]);
  const low = parseFloat(f[2]);
  const prevClose = parseFloat(f[13]) > 0 ? parseFloat(f[13]) : parseFloat(f[3]);
  const volume = parseFloat(f[4]);
  const amount = parseFloat(f[5]);
  const openInterest = parseFloat(f[6]);
  const changeAmount = price - prevClose;
  const changePercent = prevClose > 0 ? (changeAmount / prevClose) * 100 : 0;
  return {
    symbol,
    name: def.name,
    short: def.short,
    price,
    open,
    high,
    low,
    prevClose,
    changeAmount: round2(changeAmount),
    changePercent: round2(changePercent),
    volume,
    amount,
    openInterest,
    dt: Date.now(),
  };
}

export function round2(x) {
  return Math.round(x * 100) / 100;
}

export { CACHE_ROOT, MODULE_DIR };

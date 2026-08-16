/**
 * dsh-chan-bond — node 端（host）
 *
 * cordis 插件：在 dsh web 服务器上注册 /dsh-chan-bond/* 路由：
 *   - /info      品种与周期元信息
 *   - /bars      K线（新浪财经国债期货接口，磁盘缓存，周/月由日线聚合）
 *   - /chan      K线 + 完整缠论分析（分型/笔/线段/中枢/走势/买卖点）
 *   - /quote     实时行情快照
 *   - /realtime  实时视图数据（今日 1 分钟线 + 行情）
 *
 * 浏览器端（client.js）通过同源 fetch 消费这些路由。
 * 缠论模型移植自 czsc（笔/中枢与 czsc v0.9.69 输出逐值对齐，经真实数据交叉验证）。
 */
import { analyze } from "./lib/chan.js";
import {
  SYMBOLS,
  PERIODS,
  getBars,
  getQuote,
} from "./lib/data.js";

const name = "dsh-chan-bond";
/** Required services: webServer（HTTP 路由）。 */
const inject = ["webServer"];

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  res.end(body);
}

function queryOf(req) {
  return new URL(req.url ?? "/", "http://x").searchParams;
}

function normalizeSymbol(raw) {
  const s = String(raw ?? "").trim().toUpperCase();
  if (SYMBOLS[s]) return s;
  // 兼容新浪代码 TL0/T0/TF0/TS0
  const found = Object.entries(SYMBOLS).find(([, v]) => v.sina === s);
  return found ? found[0] : null;
}

function normalizePeriod(raw) {
  const p = String(raw ?? "").trim().toLowerCase();
  if (PERIODS[p]) return p;
  // 别名兼容
  const aliases = { m1: "1m", m5: "5m", m30: "30m", d: "day", w: "week", m: "month" };
  return aliases[p] ?? null;
}

const MAX_CHAN_LIMIT = 4000;
const DEFAULT_CHAN_LIMIT = 900;

function apply(ctx) {
  const register = (path, handler) =>
    ctx.effect(() => ctx.webServer.register({ kind: "exact", path, handler }), `dsh-chan-bond: ${path}`);

  register("/dsh-chan-bond/info", (_req, res) => {
    sendJson(res, 200, {
      symbols: Object.entries(SYMBOLS).map(([code, v]) => ({
        code,
        name: v.name,
        short: v.short,
      })),
      periods: Object.entries(PERIODS).map(([code, v]) => ({
        code,
        label: v.label,
        desc: v.desc,
      })),
      updatedAt: Date.now(),
    });
  });

  register("/dsh-chan-bond/bars", async (req, res) => {
    const q = queryOf(req);
    const symbol = normalizeSymbol(q.get("symbol"));
    const period = normalizePeriod(q.get("period"));
    if (!symbol || !period) {
      sendJson(res, 400, { error: "参数错误", symbol: q.get("symbol"), period: q.get("period") });
      return;
    }
    const limitRaw = parseInt(q.get("limit") ?? "", 10);
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, MAX_CHAN_LIMIT) : undefined;
    try {
      const result = await getBars(symbol, period, { limit });
      sendJson(res, 200, { ...result, updatedAt: Date.now() });
    } catch (e) {
      sendJson(res, 500, { error: String(e?.message ?? e) });
    }
  });

  register("/dsh-chan-bond/chan", async (req, res) => {
    const q = queryOf(req);
    const symbol = normalizeSymbol(q.get("symbol"));
    const period = normalizePeriod(q.get("period"));
    if (!symbol || !period) {
      sendJson(res, 400, { error: "参数错误", symbol: q.get("symbol"), period: q.get("period") });
      return;
    }
    const limitRaw = parseInt(q.get("limit") ?? String(DEFAULT_CHAN_LIMIT), 10);
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, MAX_CHAN_LIMIT) : DEFAULT_CHAN_LIMIT;
    const minBiLenRaw = parseInt(q.get("minBiLen") ?? "6", 10);
    const minBiLen = Number.isFinite(minBiLenRaw) && minBiLenRaw >= 4 && minBiLenRaw <= 12 ? minBiLenRaw : 6;
    try {
      const { bars, source, total } = await getBars(symbol, period, { limit });
      const a = analyze(bars, { minBiLen });
      sendJson(res, 200, {
        symbol,
        period,
        source,
        total,
        minBiLen,
        bars: bars.map((b) => ({ t: b.t, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v })),
        ...a,
        updatedAt: Date.now(),
      });
    } catch (e) {
      sendJson(res, 500, { error: String(e?.message ?? e) });
    }
  });

  register("/dsh-chan-bond/quote", async (req, res) => {
    const q = queryOf(req);
    const symbol = normalizeSymbol(q.get("symbol"));
    if (!symbol) {
      sendJson(res, 400, { error: "参数错误", symbol: q.get("symbol") });
      return;
    }
    try {
      const quote = await getQuote(symbol);
      sendJson(res, 200, quote);
    } catch (e) {
      sendJson(res, 500, { error: String(e?.message ?? e) });
    }
  });

  register("/dsh-chan-bond/realtime", async (req, res) => {
    const q = queryOf(req);
    const symbol = normalizeSymbol(q.get("symbol"));
    if (!symbol) {
      sendJson(res, 400, { error: "参数错误", symbol: q.get("symbol") });
      return;
    }
    try {
      // 今日 1 分钟线 + 实时行情（实时视图：缠论结构不确定时不画）
      const { bars } = await getBars(symbol, "1m", {});
      const bjDay = (t) => {
        const d = new Date((t + 8 * 3600) * 1000);
        return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 1000 - 8 * 3600;
      };
      const todayStart = bjDay(Date.now() / 1000);
      let todayBars = bars.filter((b) => b.t >= todayStart);
      // 休市/周末：回退到最近一个交易日的分钟线
      if (todayBars.length === 0 && bars.length > 0) {
        const lastDay = bjDay(bars[bars.length - 1].t);
        todayBars = bars.filter((b) => b.t >= lastDay);
      }
      let quote = null;
      try {
        quote = await getQuote(symbol);
      } catch {
        /* 行情失败时仍返回分钟线 */
      }
      sendJson(res, 200, {
        symbol,
        period: "1m",
        bars: todayBars,
        quote,
        total: todayBars.length,
        updatedAt: Date.now(),
      });
    } catch (e) {
      sendJson(res, 500, { error: String(e?.message ?? e) });
    }
  });
}

export { apply, inject, name };

/**
 * dsh-chan-bond — 浏览器端（client.js）
 *
 * dsh 客户端插件：在 shell.overlay 槽位注册右上角「📐 缠论国债」看板弹窗。
 * 数据来自 node 端插件注册的 /dsh-chan-bond/* 路由（同源 fetch）。
 * 图表：自绘 HTML5 Canvas（K线 + 成交量 + 分型/笔/线段/中枢/走势/买卖点），
 * 不依赖任何第三方图表库或 CDN，保证在任何环境都能渲染。
 * 周期：实时 / 1分 / 5分 / 30分 / 日 / 周 / 月；缩放回溯：滚轮 + 拖拽 + 双击。
 */
window.__ModuleLoader__.load({
  id: "dsh-chan-bond",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
    let react = require("react");
    const { useState, useEffect, useCallback, useRef, useMemo } = react;

    // ------------------------------------------------------------------ CSS
    const styleTag = document.createElement("style");
    styleTag.setAttribute("data-plugin", "dsh-chan-bond");
    styleTag.textContent = `
.chan-theme-dark{--ch-bg:rgba(10,14,22,.97);--ch-panel:rgba(13,17,26,.97);--ch-border:rgba(255,255,255,.14);--ch-border-soft:rgba(255,255,255,.07);--ch-text:#e5e7eb;--ch-dim:#9ca3af;--ch-muted:#6b7280;--ch-hover:rgba(255,255,255,.06);--ch-accent:#f5a623;--ch-accent-soft:rgba(245,166,35,.14);--ch-accent-border:rgba(245,166,35,.55);--ch-shadow:0 12px 40px rgba(0,0,0,.55)}
.chan-theme-light{--ch-bg:rgba(248,250,252,.97);--ch-panel:rgba(255,255,255,.98);--ch-border:rgba(15,23,42,.16);--ch-border-soft:rgba(15,23,42,.09);--ch-text:#1f2937;--ch-dim:#4b5563;--ch-muted:#94a3b8;--ch-hover:rgba(15,23,42,.05);--ch-accent:#b45309;--ch-accent-soft:rgba(180,83,9,.10);--ch-accent-border:rgba(180,83,9,.5);--ch-shadow:0 12px 40px rgba(15,23,42,.22)}
.ch-pill{position:fixed;top:14px;right:16px;z-index:9999;display:flex;align-items:center;gap:8px;padding:6px 12px;border-radius:999px;background:var(--ch-panel);border:1px solid var(--ch-border);color:var(--ch-text);cursor:pointer;user-select:none;font:12px/1.4 ui-monospace,SFMono-Regular,Consolas,'Courier New',monospace;box-shadow:0 4px 18px rgba(0,0,0,.35);backdrop-filter:blur(8px);pointer-events:auto}
.ch-pill:hover{border-color:var(--ch-accent-border)}
.ch-pill-title{font-weight:700;color:var(--ch-accent);white-space:nowrap}
.ch-pill-quote{display:inline-flex;gap:6px;font-weight:600}
.ch-panel{position:fixed;z-index:9999;display:flex;flex-direction:column;border-radius:12px;overflow:hidden;background:var(--ch-panel);border:1px solid var(--ch-border);color:var(--ch-text);box-shadow:var(--ch-shadow);backdrop-filter:blur(10px);font:12px/1.5 ui-monospace,SFMono-Regular,Consolas,'Courier New',monospace;pointer-events:auto}
.ch-header{display:flex;align-items:center;gap:8px;padding:7px 10px;border-bottom:1px solid var(--ch-border-soft);cursor:grab;user-select:none}
.ch-header:active{cursor:grabbing}
.ch-title{font-weight:700;color:var(--ch-accent);white-space:nowrap}
.ch-symtabs{display:flex;gap:2px;flex:1;min-width:0;overflow-x:auto;scrollbar-width:none}
.ch-symtabs::-webkit-scrollbar{display:none}
.ch-symtab{flex:none;padding:1px 8px;border-radius:999px;border:1px solid transparent;background:transparent;color:var(--ch-muted);cursor:pointer;font:inherit;white-space:nowrap}
.ch-symtab:hover{color:var(--ch-text)}
.ch-symtab-active{background:var(--ch-accent-soft);color:var(--ch-accent);border-color:var(--ch-accent-border);font-weight:600}
.ch-icon{background:transparent;border:none;color:var(--ch-muted);cursor:pointer;font-size:13px;padding:2px 6px;border-radius:6px;font-family:inherit}
.ch-icon:hover{color:var(--ch-text);background:var(--ch-hover)}
.ch-toolbar{display:flex;align-items:center;gap:6px;padding:5px 10px;border-bottom:1px solid var(--ch-border-soft);flex-wrap:wrap}
.ch-group{display:inline-flex;align-items:center;gap:2px;background:var(--ch-hover);border:1px solid var(--ch-border-soft);border-radius:8px;padding:1px}
.ch-chip{background:transparent;border:none;color:var(--ch-dim);border-radius:6px;padding:1px 7px;cursor:pointer;font:inherit;font-size:11px;white-space:nowrap}
.ch-chip:hover{color:var(--ch-text)}
.ch-chip-on{color:var(--ch-accent);background:var(--ch-accent-soft);font-weight:600}
.ch-chip-dot{display:inline-block;width:7px;height:7px;border-radius:50%;margin-right:4px;vertical-align:middle}
.ch-chip-off{opacity:.4}
.ch-sep{width:1px;height:16px;background:var(--ch-border-soft);margin:0 2px}
.ch-status{display:flex;align-items:center;gap:10px;padding:4px 10px;border-bottom:1px solid var(--ch-border-soft);color:var(--ch-dim);font-size:11px;flex-wrap:wrap}
.ch-status b{color:var(--ch-text)}
.ch-up{color:#ff5252}
.ch-down{color:#26a69a}
.ch-chartbox{position:relative;flex:1 1 auto;min-height:0}
.ch-canvas{position:absolute;inset:0;display:block;cursor:crosshair}
.ch-chart-empty{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:var(--ch-muted);text-align:center;padding:20px;pointer-events:none}
.ch-hint{position:absolute;left:8px;top:8px;z-index:5;background:var(--ch-panel);border:1px solid var(--ch-border-soft);border-radius:6px;padding:3px 8px;color:var(--ch-dim);font-size:11px;pointer-events:none}
.ch-legend{position:absolute;left:8px;bottom:8px;z-index:5;display:flex;gap:10px;flex-wrap:wrap;font-size:11px;color:var(--ch-dim);pointer-events:none}
.ch-legend span{display:inline-flex;align-items:center;gap:4px}
.ch-legend i{display:inline-block;width:14px;height:3px;border-radius:2px}
.ch-zoombtn{position:absolute;left:8px;z-index:6;background:var(--ch-panel);border:1px solid var(--ch-border-soft);color:var(--ch-dim);border-radius:6px;min-width:26px;height:24px;padding:0 6px;cursor:pointer;font:inherit;font-size:12px}
.ch-zoombtn:hover{border-color:var(--ch-accent-border);color:var(--ch-text)}
.ch-resize{position:absolute;width:16px;height:16px;z-index:6;opacity:.55;bottom:0;right:0;cursor:nwse-resize;border-bottom-right-radius:10px;background:linear-gradient(315deg,transparent 62%,var(--ch-muted) 62%,var(--ch-muted) 75%,transparent 75%)}
.ch-resize:hover{opacity:1}
.ch-note{font-size:10px;color:var(--ch-muted)}
`;
    document.head.appendChild(styleTag);

    // ------------------------------------------------------------------ 常量
    const BASE = "/dsh-chan-bond";
    const SYMBOLS = [
      { code: "TL9999", short: "TL", name: "三十年国债" },
      { code: "T9999", short: "T", name: "十年国债" },
      { code: "TF9999", short: "TF", name: "五年国债" },
      { code: "TS9999", short: "TS", name: "二年国债" },
    ];
    const PERIODS = [
      { code: "realtime", label: "实时" },
      { code: "1m", label: "1分" },
      { code: "5m", label: "5分" },
      { code: "30m", label: "30分" },
      { code: "day", label: "日线" },
      { code: "week", label: "周线" },
      { code: "month", label: "月线" },
    ];
    const LAYERS = [
      { key: "fx", label: "分型", color: "#94a3b8" },
      { key: "bi", label: "笔", colorUp: "#ffb020", colorDown: "#40c4ff" },
      { key: "xd", label: "线段", colorUp: "#ff7043", colorDown: "#42a5f5" },
      { key: "zs", label: "区间", color: "#94a3b8" },
      { key: "trend", label: "走势", colorUp: "#ff8a65", colorDown: "#4dd0e1" },
      { key: "bs", label: "买/卖点" },
    ];
    const STORE = {
      pos: "chan.dashboard.pos.v1",
      size: "chan.dashboard.size.v1",
      theme: "chan.dashboard.theme.v1",
      layers: "chan.dashboard.layers.v1",
      symbol: "chan.dashboard.symbol.v1",
      period: "chan.dashboard.period.v1",
      minBiLen: "chan.dashboard.minBiLen.v1",
      sub: "chan.dashboard.sub.v1",
    };
    const DEFAULT_LAYERS = { fx: false, bi: true, xd: true, zs: true, trend: true, bs: true };
    const PANEL_MIN_W = 720;
    const PANEL_MIN_H = 420;
    const PANEL_DEFAULT_W = 1080;
    const PANEL_DEFAULT_H = 640;

    const loadStore = (key, fallback) => {
      try {
        const v = localStorage.getItem(key);
        return v == null ? fallback : JSON.parse(v);
      } catch {
        return fallback;
      }
    };
    const saveStore = (key, val) => {
      try {
        localStorage.setItem(key, JSON.stringify(val));
      } catch {
        /* ignore */
      }
    };

    // ------------------------------------------------------------------ 工具
    const fmtPrice = (x) => {
      if (x == null || Number.isNaN(x)) return "--";
      return Number(x).toFixed(3);
    };
    const fmtPct = (x) => {
      if (x == null || Number.isNaN(x)) return "--";
      return (x > 0 ? "+" : "") + Number(x).toFixed(2) + "%";
    };
    const bjDate = (unixSec) => new Date((unixSec + 8 * 3600) * 1000);
    const p2 = (x) => String(x).padStart(2, "0");
    const fmtTime = (unixSec, period) => {
      const d = bjDate(unixSec);
      if (period === "day" || period === "week" || period === "month") {
        return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`;
      }
      return `${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`;
    };
    const fmtTimeFull = (unixSec) => {
      const d = bjDate(unixSec);
      return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`;
    };

    // ------------------------------------------------------------------ 数据请求
    async function fetchJson(url) {
      const res = await fetch(url, { signal: AbortSignal.timeout(25000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = await res.json();
      if (j.error) throw new Error(j.error);
      return j;
    }
    const loadChan = (symbol, period, minBiLen) =>
      fetchJson(`${BASE}/chan?symbol=${encodeURIComponent(symbol)}&period=${encodeURIComponent(period)}&minBiLen=${minBiLen}&limit=4000`);
    const loadRealtime = (symbol) => fetchJson(`${BASE}/realtime?symbol=${encodeURIComponent(symbol)}`);
    const loadQuote = (symbol) => fetchJson(`${BASE}/quote?symbol=${encodeURIComponent(symbol)}`);

    // ------------------------------------------------------------------ 配色
    const PALETTE = {
      dark: {
        bg: "#0d1117", grid: "rgba(240,246,252,.06)", text: "#9ca3af", dim: "#6b7280",
        up: "#ff5252", down: "#26a69a", crosshair: "rgba(148,163,184,.5)", volUp: "rgba(255,82,82,.45)", volDown: "rgba(38,166,154,.45)",
      },
      light: {
        bg: "#ffffff", grid: "rgba(15,23,42,.06)", text: "#64748b", dim: "#94a3b8",
        up: "#e03131", down: "#099268", crosshair: "rgba(100,116,139,.5)", volUp: "rgba(224,49,49,.35)", volDown: "rgba(9,146,104,.35)",
      },
    };

    // ------------------------------------------------------------------ 指标（czsc 同款参数）
    /** czsc EMA：ema = (2*close + prev*(n-1)) / (n+1) */
    function emaCzsc(values, n) {
      if (!values.length) return [];
      const out = [values[0]];
      for (let i = 1; i < values.length; i++) {
        out.push((2 * values[i] + out[i - 1] * (n - 1)) / (n + 1));
      }
      return out;
    }
    /** czsc MACD(12,26,9)：diff, dea, 柱=(diff-dea)*2 */
    function calcMacd(closes) {
      const e12 = emaCzsc(closes, 12);
      const e26 = emaCzsc(closes, 26);
      const dif = closes.map((_, i) => e12[i] - e26[i]);
      const dea = emaCzsc(dif, 9);
      const hist = dif.map((d, i) => (d - dea[i]) * 2);
      return { dif, dea, hist };
    }
    /** czsc RSI（talib/Wilder 平滑，czsc 信号默认周期 9） */
    function calcRsi(closes, n = 9) {
      const out = new Array(closes.length).fill(null);
      if (closes.length <= n) return out;
      let gainSum = 0, lossSum = 0;
      for (let i = 1; i <= n; i++) {
        const ch = closes[i] - closes[i - 1];
        if (ch >= 0) gainSum += ch; else lossSum -= ch;
      }
      let avgGain = gainSum / n;
      let avgLoss = lossSum / n;
      out[n] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
      for (let i = n + 1; i < closes.length; i++) {
        const ch = closes[i] - closes[i - 1];
        const gain = ch > 0 ? ch : 0;
        const loss = ch < 0 ? -ch : 0;
        avgGain = (avgGain * (n - 1) + gain) / n;
        avgLoss = (avgLoss * (n - 1) + loss) / n;
        out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
      }
      return out;
    }

    // ------------------------------------------------------------------ Canvas 绘图
    /** 时间 → 最近一根K线下标（二分） */
    function barIndex(bars, t) {
      let lo = 0, hi = bars.length - 1;
      if (t <= bars[0].t) return 0;
      if (t >= bars[hi].t) return hi;
      while (lo < hi - 1) {
        const mid = (lo + hi) >> 1;
        if (bars[mid].t <= t) lo = mid; else hi = mid;
      }
      return lo;
    }

    function drawChart(canvas, box, view, range) {
      if (!canvas || !box) return;
      const { data, layers, theme, period, realtime, quote } = view;
      const sub = view.sub || "VOL";
      if (!data || !Array.isArray(data.bars) || data.bars.length === 0) return;
      const bars = data.bars;
      const n = bars.length;
      let r = range && range.count > 0 ? range : { start: Math.max(0, n - 160), count: Math.min(160, n) };
      if (r.start + r.count > n) r = { start: Math.max(0, n - r.count), count: r.count };
      r.start = Math.max(0, Math.min(n - 1, r.start));
      const endIdx = Math.min(n, r.start + r.count);
      const startIdx = r.start;
      const count = endIdx - startIdx;
      if (count <= 0) return;

      const cw = box.clientWidth, chh = box.clientHeight;
      if (cw <= 0 || chh <= 0) return;
      const dpr = window.devicePixelRatio || 1;
      const pw = Math.round(cw * dpr), ph = Math.round(chh * dpr);
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw; canvas.height = ph;
        canvas.style.width = cw + "px"; canvas.style.height = chh + "px";
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const C = PALETTE[theme] || PALETTE.dark;

      ctx.fillStyle = C.bg;
      ctx.fillRect(0, 0, cw, chh);

      const padL = 8, padR = 64, padT = 10, padB = 22;
      const plotW = cw - padL - padR;
      const plotH = chh - padT - padB;
      const volH = Math.round(plotH * 0.16);
      const priceH = plotH - volH - 8;
      const volTop = padT + priceH + 8;

      // 价格区间（可见K线 + 区间内中枢）
      let min = Infinity, max = -Infinity;
      for (let i = startIdx; i < endIdx; i++) {
        if (bars[i].l < min) min = bars[i].l;
        if (bars[i].h > max) max = bars[i].h;
      }
      if ((layers.zs || layers.trend) && data.zs) {
        for (const z of data.zs) {
          if (z.edt >= bars[startIdx].t && z.sdt <= bars[endIdx - 1].t) {
            if (z.zd < min) min = z.zd;
            if (z.zg > max) max = z.zg;
          }
        }
      }
      if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) { min = 100; max = 101; }
      const pad = (max - min) * 0.06;
      min -= pad; max += pad;

      const xOf = (i) => padL + ((i - startIdx) / count) * plotW;
      const yOf = (p) => padT + (1 - (p - min) / (max - min)) * priceH;
      const barW = plotW / count;
      const timeToX = (t) => {
        const i = barIndex(bars, t);
        return xOf(i) + barW / 2;
      };

      ctx.font = "10px ui-monospace,Consolas,monospace";

      // 网格 + 价格标尺
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      for (let g = 0; g <= 5; g++) {
        const p = min + (max - min) * g / 5;
        const y = yOf(p);
        ctx.strokeStyle = C.grid;
        ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(cw - padR, y); ctx.stroke();
        ctx.fillStyle = C.text;
        ctx.fillText(p.toFixed(3), cw - padR + 5, y);
      }

      // 时间轴刻度
      const tickN = Math.max(2, Math.min(12, Math.floor(plotW / 88)));
      ctx.textAlign = "center";
      ctx.fillStyle = C.text;
      for (let k = 0; k <= tickN; k++) {
        const i = Math.round(startIdx + (count - 1) * k / tickN);
        if (i < 0 || i >= n) continue;
        ctx.fillText(fmtTime(bars[i].t, period), xOf(i) + barW / 2, chh - 10);
      }

      // 中枢矩形（先画，在K线之下）
      const zsList = data.zs ?? [];
      const trendType = data.trend?.type ?? "none";
      if (zsList.length && (layers.zs || layers.trend)) {
        let fill, stroke;
        if (layers.trend && trendType === "up") { fill = "rgba(255,138,101,.10)"; stroke = "rgba(255,138,101,.55)"; }
        else if (layers.trend && trendType === "down") { fill = "rgba(77,208,225,.10)"; stroke = "rgba(77,208,225,.55)"; }
        else { fill = "rgba(148,163,184,.08)"; stroke = "rgba(148,163,184,.45)"; }
        for (const z of zsList) {
          if (z.edt < bars[startIdx].t || z.sdt > bars[endIdx - 1].t) continue;
          const x1 = timeToX(z.sdt);
          const x2 = timeToX(z.edt);
          const y1 = yOf(z.zg);
          const y2 = yOf(z.zd);
          ctx.fillStyle = fill;
          ctx.fillRect(x1, y1, x2 - x1, y2 - y1);
          ctx.strokeStyle = stroke;
          ctx.lineWidth = 1;
          ctx.strokeRect(x1 + 0.5, y1 + 0.5, x2 - x1 - 1, y2 - y1 - 1);
        }
      }

      // 副图：VOL / MACD / RSI
      const subY = (p, subMin, subMax) => volTop + (1 - (p - subMin) / (subMax - subMin)) * volH;
      ctx.textAlign = "left";
      ctx.fillStyle = C.dim;
      if (sub === "VOL") {
        let volMax = 0;
        for (let i = startIdx; i < endIdx; i++) if (bars[i].v > volMax) volMax = bars[i].v;
        for (let i = startIdx; i < endIdx; i++) {
          const b = bars[i];
          const x = xOf(i);
          const h = volMax > 0 ? (b.v / volMax) * volH : 0;
          ctx.fillStyle = b.c >= b.o ? C.volUp : C.volDown;
          ctx.fillRect(x + 1, volTop + (volH - h), Math.max(1, barW - 2), h);
        }
        ctx.fillText("VOL", padL, volTop + 8);
      } else if (sub === "MACD" && view.ind && view.ind.macd) {
        const { dif, dea, hist } = view.ind.macd;
        let smin = Infinity, smax = -Infinity;
        for (let i = startIdx; i < endIdx; i++) {
          if (dif[i] != null) { if (dif[i] < smin) smin = dif[i]; if (dif[i] > smax) smax = dif[i]; }
          if (dea[i] != null) { if (dea[i] < smin) smin = dea[i]; if (dea[i] > smax) smax = dea[i]; }
          if (hist[i] != null) { if (hist[i] < smin) smin = hist[i]; if (hist[i] > smax) smax = hist[i]; }
        }
        if (!Number.isFinite(smin) || !Number.isFinite(smax)) { smin = -1; smax = 1; }
        const span = smax - smin || 1;
        smin -= span * 0.08; smax += span * 0.08;
        const yZero = subY(0, smin, smax);
        ctx.strokeStyle = C.grid;
        ctx.beginPath(); ctx.moveTo(padL, yZero); ctx.lineTo(cw - padR, yZero); ctx.stroke();
        for (let i = startIdx; i < endIdx; i++) {
          const h = hist[i];
          if (h == null) continue;
          const x = xOf(i);
          const y = subY(h, smin, smax);
          ctx.fillStyle = h >= 0 ? "rgba(255,82,82,.55)" : "rgba(38,166,154,.55)";
          ctx.fillRect(x + 1, Math.min(y, yZero), Math.max(1, barW - 2), Math.max(1, Math.abs(yZero - y)));
        }
        // DIF / DEA 线
        const subLine = (arr, color) => {
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          let started = false;
          for (let i = startIdx; i < endIdx; i++) {
            const v = arr[i];
            if (v == null) { started = false; continue; }
            const x = xOf(i) + barW / 2;
            const y = subY(v, smin, smax);
            if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
          }
          ctx.stroke();
        };
        subLine(dif, "#f5a623");
        subLine(dea, "#42a5f5");
        ctx.fillText("MACD(12,26,9)", padL, volTop + 8);
        ctx.fillText(smax.toFixed(3), cw - padR + 5, volTop + 4);
        ctx.fillText("0", cw - padR + 5, yZero);
        ctx.fillText(smin.toFixed(3), cw - padR + 5, volTop + volH - 4);
      } else if (sub === "RSI" && view.ind && view.ind.rsi) {
        const rsiArr = view.ind.rsi;
        const s0 = 0, s1 = 100;
        for (const g of [30, 70]) {
          const y = subY(g, s0, s1);
          ctx.strokeStyle = C.grid;
          ctx.setLineDash([3, 3]);
          ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(cw - padR, y); ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = C.text;
          ctx.fillText(String(g), cw - padR + 5, y);
        }
        ctx.strokeStyle = "#b388ff";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        let started = false;
        for (let i = startIdx; i < endIdx; i++) {
          const v = rsiArr[i];
          if (v == null) { started = false; continue; }
          const x = xOf(i) + barW / 2;
          const y = subY(v, s0, s1);
          if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.fillStyle = C.dim;
        ctx.fillText("RSI(9)", padL, volTop + 8);
      }

      // K线
      const bodyW = Math.max(1, Math.min(barW * 0.7, 18));
      for (let i = startIdx; i < endIdx; i++) {
        const b = bars[i];
        const cx = xOf(i) + barW / 2;
        const up = b.c >= b.o;
        const col = up ? C.up : C.down;
        const yH = yOf(b.h), yL = yOf(b.l);
        ctx.strokeStyle = col;
        ctx.beginPath(); ctx.moveTo(cx, yH); ctx.lineTo(cx, yL); ctx.stroke();
        const yO = yOf(b.o), yC = yOf(b.c);
        const top = Math.min(yO, yC), hh = Math.max(1, Math.abs(yC - yO));
        ctx.fillStyle = col;
        ctx.fillRect(cx - bodyW / 2, top, bodyW, hh);
      }

      // 折线绘制辅助
      const lineSeg = (pts, color, width, dash) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.setLineDash(dash || []);
        ctx.beginPath();
        let started = false;
        for (const pt of pts) {
          if (pt == null) { started = false; continue; }
          const x = pt.x, y = pt.y;
          if (!started) { ctx.moveTo(x, y); started = true; }
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.setLineDash([]);
      };

      // 笔
      if (layers.bi && data.bi) {
        const up = [], down = [];
        for (const bi of data.bi) {
          const arr = bi.dir === "up" ? up : down;
          arr.push({ x: timeToX(bi.startDt), y: yOf(bi.start) });
          arr.push({ x: timeToX(bi.endDt), y: yOf(bi.end) });
          arr.push(null);
        }
        lineSeg(up, LAYERS[1].colorUp, 2);
        lineSeg(down, LAYERS[1].colorDown, 2);
      }

      // 线段
      if (layers.xd && data.xd) {
        const up = [], down = [];
        for (const xd of data.xd) {
          const arr = xd.dir === "up" ? up : down;
          arr.push({ x: timeToX(xd.startDt), y: yOf(xd.start) });
          arr.push({ x: timeToX(xd.endDt), y: yOf(xd.end) });
          arr.push(null);
        }
        lineSeg(up, LAYERS[2].colorUp, 3);
        lineSeg(down, LAYERS[2].colorDown, 3);
      }

      // 未完成笔（虚线）
      if (layers.bi && data.ubi) {
        lineSeg(
          [
            { x: timeToX(data.ubi.startDt), y: yOf(data.ubi.start) },
            { x: timeToX(data.ubi.endDt), y: yOf(data.ubi.end) },
          ],
          "#94a3b8", 1, [4, 3]
        );
      }

      // 分型
      if (layers.fx && data.fx) {
        for (const fx of data.fx) {
          if (fx.dt < bars[startIdx].t || fx.dt > bars[endIdx - 1].t) continue;
          const x = timeToX(fx.dt);
          const y = yOf(fx.px);
          ctx.fillStyle = "#94a3b8";
          ctx.beginPath(); ctx.arc(x, y, 2.5, 0, Math.PI * 2); ctx.fill();
        }
      }

      // 买卖点
      if (layers.bs && data.bs) {
        ctx.font = "10px ui-monospace,Consolas,monospace";
        for (const p of data.bs) {
          if (p.dt < bars[startIdx].t || p.dt > bars[endIdx - 1].t) continue;
          const x = timeToX(p.dt);
          const y = yOf(p.px);
          const buy = p.side === "buy";
          const col = buy ? "#ff5252" : "#26a69a";
          const dy = buy ? 12 : -12;
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.moveTo(x - 6, y + dy);
          ctx.lineTo(x, y + dy + (buy ? -7 : 7));
          ctx.lineTo(x + 6, y + dy);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = col;
          ctx.textAlign = buy ? "left" : "left";
          ctx.fillText(p.type, x + 7, y + dy - 3);
        }
      }

      // 实时现价线
      if (realtime && quote && quote.price > 0 && data.bars.length) {
        const y = yOf(quote.price);
        ctx.strokeStyle = "#f5a623";
        ctx.setLineDash([5, 4]);
        ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(cw - padR, y); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = "#f5a623";
        ctx.textAlign = "left";
        ctx.fillText(fmtPrice(quote.price), cw - padR + 5, y - 6);
      }

      // 十字光标
      if (view.hover && view.hover.x >= padL && view.hover.x <= cw - padR) {
        const hx = view.hover.x, hy = view.hover.y;
        let bi = Math.round(startIdx + (hx - padL) / barW);
        if (bi < startIdx) bi = startIdx;
        if (bi >= endIdx) bi = endIdx - 1;
        const cx = xOf(bi) + barW / 2;
        ctx.strokeStyle = C.crosshair;
        ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(cx, padT); ctx.lineTo(cx, chh - padB); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(padL, hy); ctx.lineTo(cw - padR, hy); ctx.stroke();
        ctx.setLineDash([]);
        const b = bars[bi];
        const label = `${fmtTime(b.t, period)}  O ${fmtPrice(b.o)}  H ${fmtPrice(b.h)}  L ${fmtPrice(b.l)}  C ${fmtPrice(b.c)}`;
        ctx.font = "11px ui-monospace,Consolas,monospace";
        const tw = ctx.measureText(label).width + 10;
        const bx = cx + 8 + tw > cw - padR ? cx - 8 - tw : cx + 8;
        ctx.fillStyle = "rgba(13,17,23,.92)";
        ctx.fillRect(bx, padT + 4, tw, 18);
        ctx.strokeStyle = C.grid;
        ctx.strokeRect(bx + 0.5, padT + 4.5, tw, 18);
        ctx.fillStyle = C.text;
        ctx.textAlign = "left";
        ctx.fillText(label, bx + 5, padT + 13);
      }
    }

    // ------------------------------------------------------------------ 图表组件（自绘 Canvas）
    function ChanChart(props) {
      const { data, period, realtime, quote, theme, layers, sub } = props;
      const boxRef = useRef(null);
      const canvasRef = useRef(null);
      const viewRef = useRef({ data: null, layers, theme, period, realtime, quote, sub, hover: null, ind: null });
      const rangeRef = useRef(null);
      const dragRef = useRef(null);
      const [, setTick] = useState(0);
      const requestDraw = useCallback(() => setTick((t) => t + 1), []);

      // 同步最新 props 到 viewRef
      viewRef.current.data = data;
      viewRef.current.layers = layers;
      viewRef.current.theme = theme;
      viewRef.current.period = period;
      viewRef.current.realtime = realtime;
      viewRef.current.quote = quote;
      viewRef.current.sub = sub;

      // 指标（MACD/RSI，czsc 同款参数）
      useEffect(() => {
        if (data && Array.isArray(data.bars) && data.bars.length) {
          const closes = data.bars.map((b) => b.c);
          viewRef.current.ind = { macd: calcMacd(closes), rsi: calcRsi(closes) };
          requestDraw();
        }
      }, [data, requestDraw]);

      // 数据变化 → 重置到末尾
      useEffect(() => {
        if (data && Array.isArray(data.bars) && data.bars.length) {
          const nn = data.bars.length;
          const count = realtime ? nn : Math.min(160, nn);
          rangeRef.current = { start: Math.max(0, nn - count), count };
          requestDraw();
        }
      }, [data, realtime, requestDraw]);

      // 绘制
      useEffect(() => {
        drawChart(canvasRef.current, boxRef.current, viewRef.current, rangeRef.current);
      });

      // 尺寸变化
      useEffect(() => {
        const ro = new ResizeObserver(() => requestDraw());
        ro.observe(boxRef.current);
        return () => ro.disconnect();
      }, [requestDraw]);

      // 交互（滚轮缩放、拖拽平移、双击恢复、十字光标）
      useEffect(() => {
        const canvas = canvasRef.current;
        const box = boxRef.current;
        if (!canvas || !box) return;

        const zoomAt = (px, factor) => {
          const r = rangeRef.current;
          const bars = viewRef.current.data?.bars;
          if (!r || !bars || !bars.length) return;
          const n = bars.length;
          const cur = r.count;
          let next = Math.round(cur * factor);
          next = Math.max(10, Math.min(n, next));
          if (next === cur) return;
          // 保持鼠标下方K线位置大致不变
          const frac = box.clientWidth > 0 ? Math.max(0, Math.min(1, px / box.clientWidth)) : 0.5;
          const anchorBar = r.start + frac * cur;
          r.start = Math.max(0, Math.min(n - next, Math.round(anchorBar - frac * next)));
          r.count = next;
          requestDraw();
        };
        const reset = () => {
          const bars = viewRef.current.data?.bars;
          if (!bars || !bars.length) return;
          const n = bars.length;
          const count = viewRef.current.realtime ? n : Math.min(160, n);
          rangeRef.current = { start: Math.max(0, n - count), count };
          requestDraw();
        };

        const onWheel = (e) => {
          e.preventDefault();
          const rect = box.getBoundingClientRect();
          zoomAt(e.clientX - rect.left, e.deltaY > 0 ? 1.15 : 0.85);
        };
        const onPointerDown = (e) => {
          dragRef.current = { x: e.clientX, start: rangeRef.current ? rangeRef.current.start : 0 };
          canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
        };
        const onPointerMove = (e) => {
          const rect = box.getBoundingClientRect();
          const x = e.clientX - rect.left;
          const y = e.clientY - rect.top;
          if (dragRef.current) {
            const bars = viewRef.current.data?.bars;
            const r = rangeRef.current;
            if (!bars || !r) return;
            const dx = e.clientX - dragRef.current.x;
            const barW = box.clientWidth > 0 ? box.clientWidth / r.count : 1;
            const delta = Math.round(dx / barW);
            if (delta !== 0) {
              r.start = Math.max(0, Math.min(bars.length - r.count, dragRef.current.start - delta));
              dragRef.current.x = e.clientX;
              dragRef.current.start = r.start;
              requestDraw();
            }
          } else {
            viewRef.current.hover = { x, y };
            requestDraw();
          }
        };
        const onPointerUp = () => { dragRef.current = null; };
        const onPointerLeave = () => {
          if (!dragRef.current) { viewRef.current.hover = null; requestDraw(); }
        };
        const onDblClick = () => reset();

        canvas.addEventListener("wheel", onWheel, { passive: false });
        canvas.addEventListener("pointerdown", onPointerDown);
        canvas.addEventListener("pointermove", onPointerMove);
        canvas.addEventListener("pointerup", onPointerUp);
        canvas.addEventListener("pointercancel", onPointerUp);
        canvas.addEventListener("pointerleave", onPointerLeave);
        canvas.addEventListener("dblclick", onDblClick);
        return () => {
          canvas.removeEventListener("wheel", onWheel);
          canvas.removeEventListener("pointerdown", onPointerDown);
          canvas.removeEventListener("pointermove", onPointerMove);
          canvas.removeEventListener("pointerup", onPointerUp);
          canvas.removeEventListener("pointercancel", onPointerUp);
          canvas.removeEventListener("pointerleave", onPointerLeave);
          canvas.removeEventListener("dblclick", onDblClick);
        };
      }, [requestDraw]);

      const noData = !data || !Array.isArray(data.bars) || data.bars.length === 0;

      return react.createElement(
        "div",
        { className: "ch-chartbox", ref: boxRef },
        react.createElement("canvas", { className: "ch-canvas", ref: canvasRef }),
        noData
          ? react.createElement("div", { className: "ch-chart-empty" }, "暂无数据")
          : null,
        react.createElement("div", { className: "ch-hint" }, "滚轮缩放 · 拖拽平移 · 双击恢复"),
        react.createElement("div", { className: "ch-legend" },
          react.createElement("span", null, react.createElement("i", { style: { background: "#ffb020" } }), "笔"),
          react.createElement("span", null, react.createElement("i", { style: { background: "#ff7043" } }), "线段"),
          react.createElement("span", null, react.createElement("i", { style: { background: "#94a3b8", height: "8px", opacity: ".5" } }), "中枢区间"),
          react.createElement("span", null, "▲ 买点", react.createElement("i", { style: { background: "#ff5252" } }), "▼ 卖点", react.createElement("i", { style: { background: "#26a69a" } }))
        ),
        react.createElement("button", {
          className: "ch-zoombtn", title: "放大", style: { top: 34 },
          onClick: () => {
            const r = rangeRef.current;
            if (r) { r.count = Math.max(10, Math.round(r.count * 0.7)); requestDraw(); }
          },
        }, "＋"),
        react.createElement("button", {
          className: "ch-zoombtn", title: "缩小", style: { top: 62 },
          onClick: () => {
            const r = rangeRef.current;
            const bars = viewRef.current.data?.bars;
            if (r && bars) { r.count = Math.min(bars.length, Math.round(r.count * 1.4)); requestDraw(); }
          },
        }, "−"),
        react.createElement("button", {
          className: "ch-zoombtn", title: "重置视图", style: { top: 90 },
          onClick: () => {
            const bars = viewRef.current.data?.bars;
            if (bars && bars.length) {
              const n = bars.length;
              const count = viewRef.current.realtime ? n : Math.min(160, n);
              rangeRef.current = { start: Math.max(0, n - count), count };
              requestDraw();
            }
          },
        }, "⟲")
      );
    }

    // ------------------------------------------------------------------ 看板主体
    function Dashboard() {
      const [open, setOpen] = useState(false);
      const [symbol, setSymbol] = useState(() => loadStore(STORE.symbol, "T9999"));
      const [period, setPeriod] = useState(() => loadStore(STORE.period, "day"));
      const [theme, setTheme] = useState(() => loadStore(STORE.theme, "dark"));
      const [layers, setLayers] = useState(() => ({ ...DEFAULT_LAYERS, ...(loadStore(STORE.layers, {}) || {}) }));
      const [minBiLen, setMinBiLen] = useState(() => loadStore(STORE.minBiLen, 6));
      const [sub, setSub] = useState(() => loadStore(STORE.sub, "VOL"));
      const [data, setData] = useState(null);
      const [quote, setQuote] = useState(null);
      const [loading, setLoading] = useState(false);
      const [error, setError] = useState(null);
      const [pos, setPos] = useState(() => loadStore(STORE.pos, null));
      const [size, setSize] = useState(() => loadStore(STORE.size, { w: PANEL_DEFAULT_W, h: PANEL_DEFAULT_H }));
      const dragRef = useRef(null);
      const resizeRef = useRef(null);

      const realtime = period === "realtime";

      useEffect(() => saveStore(STORE.symbol, symbol), [symbol]);
      useEffect(() => saveStore(STORE.period, period), [period]);
      useEffect(() => saveStore(STORE.theme, theme), [theme]);
      useEffect(() => saveStore(STORE.layers, layers), [layers]);
      useEffect(() => saveStore(STORE.minBiLen, minBiLen), [minBiLen]);
      useEffect(() => saveStore(STORE.sub, sub), [sub]);
      useEffect(() => { if (pos) saveStore(STORE.pos, pos); }, [pos]);
      useEffect(() => saveStore(STORE.size, size), [size]);

      const reload = useCallback(async () => {
        if (!open) return;
        setLoading(true);
        setError(null);
        try {
          const d = realtime ? await loadRealtime(symbol) : await loadChan(symbol, period, minBiLen);
          setData(d);
        } catch (e) {
          setError(String(e?.message ?? e));
        } finally {
          setLoading(false);
        }
      }, [open, symbol, period, minBiLen, realtime]);

      useEffect(() => { reload(); }, [reload]);

      // 行情轮询（折叠时 10s，展开实时模式 3s）
      useEffect(() => {
        let alive = true;
        const tick = async () => {
          try {
            const q = await loadQuote(symbol);
            if (alive) setQuote(q);
          } catch { /* 忽略 */ }
        };
        tick();
        const timer = setInterval(tick, open && realtime ? 3000 : 10000);
        const rt = open && realtime ? setInterval(() => { if (alive) reload(); }, 15000) : null;
        return () => {
          alive = false;
          clearInterval(timer);
          if (rt) clearInterval(rt);
        };
      }, [open, symbol, realtime, reload]);

      // 拖动
      const onDragStart = (e) => {
        if (e.target.closest("button") || e.target.closest(".ch-symtab")) return;
        const panel = e.currentTarget.closest(".ch-panel");
        const rect = panel.getBoundingClientRect();
        dragRef.current = { dx: e.clientX - rect.left, dy: e.clientY - rect.top, w: rect.width, h: rect.height };
        const move = (ev) => {
          const d = dragRef.current;
          if (!d) return;
          let x = ev.clientX - d.dx;
          let y = ev.clientY - d.dy;
          x = Math.max(-d.w + 120, Math.min(window.innerWidth - 60, x));
          y = Math.max(0, Math.min(window.innerHeight - 40, y));
          setPos({ x, y });
        };
        const up = () => {
          dragRef.current = null;
          window.removeEventListener("pointermove", move);
          window.removeEventListener("pointerup", up);
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
      };

      const onResizeStart = (e) => {
        e.stopPropagation();
        const panel = e.currentTarget.closest(".ch-panel");
        const rect = panel.getBoundingClientRect();
        resizeRef.current = { x0: e.clientX, y0: e.clientY, w: rect.width, h: rect.height, px: rect.left, py: rect.top };
        const move = (ev) => {
          const d = resizeRef.current;
          if (!d) return;
          const w = Math.max(PANEL_MIN_W, d.w + ev.clientX - d.x0);
          const h = Math.max(PANEL_MIN_H, d.h + ev.clientY - d.y0);
          setSize({ w, h });
          setPos({ x: d.px, y: d.py });
        };
        const up = () => {
          resizeRef.current = null;
          window.removeEventListener("pointermove", move);
          window.removeEventListener("pointerup", up);
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
      };

      const panelStyle = useMemo(() => {
        const s = { width: size.w, height: size.h };
        if (pos) {
          s.left = pos.x;
          s.top = pos.y;
          s.right = "auto";
        } else {
          s.right = 16;
          s.top = 56;
        }
        return s;
      }, [pos, size]);

      const symDef = SYMBOLS.find((x) => x.code === symbol) ?? SYMBOLS[1];
      const chgCls = quote && quote.changePercent > 0 ? "ch-up" : quote && quote.changePercent < 0 ? "ch-down" : "";
      const lastBs = data?.bs && data.bs.length > 0 ? data.bs[data.bs.length - 1] : null;
      const trendDesc = data?.trend?.desc ?? "";

      const pill = react.createElement(
        "div",
        { className: "ch-pill ch-theme-" + theme, onClick: () => setOpen((v) => !v), title: "缠论国债 · 国债期货看板" },
        react.createElement("span", { className: "ch-pill-title" }, "📐 缠论国债"),
        quote
          ? react.createElement("span", { className: "ch-pill-quote" },
              react.createElement("span", null, symDef.short),
              react.createElement("span", { className: chgCls }, fmtPrice(quote.price)),
              react.createElement("span", { className: chgCls }, fmtPct(quote.changePercent)))
          : react.createElement("span", { className: "ch-note" }, symDef.short)
      );

      if (!open) return pill;

      const header = react.createElement(
        "div",
        { className: "ch-header", onPointerDown: onDragStart },
        react.createElement("span", { className: "ch-title" }, "📐 缠论国债"),
        react.createElement("div", { className: "ch-symtabs" },
          SYMBOLS.map((s) =>
            react.createElement("button", {
              key: s.code,
              className: "ch-symtab" + (s.code === symbol ? " ch-symtab-active" : ""),
              onClick: () => setSymbol(s.code),
              title: s.name,
            }, `${s.short} ${s.code}`)
          )
        ),
        react.createElement("button", { className: "ch-icon", title: "切换主题", onClick: () => setTheme(theme === "dark" ? "light" : "dark") },
          theme === "dark" ? "☀️" : "🌙"),
        react.createElement("button", { className: "ch-icon", title: "收起", onClick: () => setOpen(false) }, "—")
      );

      const toolbar = react.createElement(
        "div",
        { className: "ch-toolbar" },
        react.createElement("div", { className: "ch-group" },
          PERIODS.map((p) =>
            react.createElement("button", {
              key: p.code,
              className: "ch-chip" + (period === p.code ? " ch-chip-on" : ""),
              onClick: () => setPeriod(p.code),
            }, p.label)
          )
        ),
        react.createElement("span", { className: "ch-sep" }),
        LAYERS.map((l) =>
          react.createElement("button", {
            key: l.key,
            className: "ch-chip" + (layers[l.key] ? " ch-chip-on" : " ch-chip-off"),
            onClick: () => setLayers((v) => ({ ...v, [l.key]: !v[l.key] })),
          }, l.key === "fx" || l.key === "zs" || l.key === "bs"
            ? react.createElement("span", { className: "ch-chip-dot", style: { background: l.color ?? "#94a3b8" } })
            : react.createElement("span", { className: "ch-chip-dot", style: { background: "linear-gradient(90deg," + (l.colorUp ?? "#ffb020") + " 50%," + (l.colorDown ?? "#40c4ff") + " 50%)" } }),
            l.label)
        ),
        react.createElement("span", { className: "ch-sep" }),
        react.createElement("select", {
          className: "ch-chip",
          style: { background: "transparent" },
          value: minBiLen,
          title: "笔的最小K线数（6=新笔，7=老笔）",
          onChange: (e) => setMinBiLen(parseInt(e.target.value, 10) || 6),
        },
          react.createElement("option", { value: 6 }, "新笔6"),
          react.createElement("option", { value: 7 }, "老笔7")
        ),
        react.createElement("span", { className: "ch-sep" }),
        react.createElement("div", { className: "ch-group" },
          ["VOL", "MACD", "RSI"].map((s) =>
            react.createElement("button", {
              key: s,
              className: "ch-chip" + (sub === s ? " ch-chip-on" : ""),
              title: s === "VOL" ? "成交量" : s === "MACD" ? "MACD(12,26,9)" : "RSI(9)",
              onClick: () => setSub(s),
            }, s)
          )
        ),
        react.createElement("span", { className: "ch-sep" }),
        react.createElement("button", { className: "ch-icon", title: "刷新", onClick: reload }, "⟳"),
        error ? react.createElement("span", { className: "ch-note", style: { color: "#ff5252" } }, error) : null,
        loading ? react.createElement("span", { className: "ch-note" }, "加载中…") : null
      );

      const status = react.createElement(
        "div",
        { className: "ch-status" },
        quote
          ? react.createElement(react.Fragment, null,
              react.createElement("span", null, react.createElement("b", null, `${symDef.name} ${symDef.short}9999`)),
              react.createElement("span", null, "现价 ", react.createElement("b", { className: chgCls }, fmtPrice(quote.price))),
              react.createElement("span", { className: chgCls }, fmtPct(quote.changePercent)),
              react.createElement("span", null, "高 ", fmtPrice(quote.high), " 低 ", fmtPrice(quote.low)),
              react.createElement("span", null, "昨收 ", fmtPrice(quote.prevClose)))
          : react.createElement("span", null, react.createElement("b", null, `${symDef.name} ${symDef.short}9999`)),
        realtime
          ? react.createElement("span", { className: "ch-note" }, "实时视图：缠论结构不确定时不画，请切 1 分/5 分/30 分/日线查看")
          : react.createElement(react.Fragment, null,
              trendDesc ? react.createElement("span", null, "走势：", react.createElement("b", null, trendDesc)) : null,
              data?.zs && data.zs.length > 0
                ? react.createElement("span", null, "最新中枢 [", fmtPrice(data.zs[data.zs.length - 1].zd), " ~ ", fmtPrice(data.zs[data.zs.length - 1].zg), "]")
                : null,
              lastBs
                ? react.createElement("span", null, "最近信号：", react.createElement("b", { className: lastBs.side === "buy" ? "ch-up" : "ch-down" },
                    `${lastBs.type} @ ${fmtPrice(lastBs.px)}（${fmtTimeFull(lastBs.dt)}）`))
                : null,
              react.createElement("span", { className: "ch-note" }, `笔 ${data?.stat?.biCount ?? 0} · 线段 ${data?.stat?.xdCount ?? 0} · 中枢 ${data?.stat?.zsCount ?? 0} · 买卖点 ${data?.stat?.bsCount ?? 0}`))
      );

      const body = react.createElement(
        react.Fragment,
        null,
        react.createElement(ChanChart, { data: data && data.bars ? data : null, period, realtime, quote, theme, layers, sub }),
        react.createElement("div", { className: "ch-resize", onPointerDown: onResizeStart })
      );

      return react.createElement(
        "div",
        { className: "ch-panel ch-theme-" + theme, style: panelStyle },
        header,
        toolbar,
        status,
        body
      );
    }

    // ------------------------------------------------------------------ 插件主体
    const inject = ["slots"];

    function apply(ctx) {
      ctx.slots.inject("shell.overlay", () => ctx.slots.register({
        name: "shell.overlay",
        id: "dsh-chan-bond",
      }, Dashboard));
    }

    exports.apply = apply;
    exports.inject = inject;
    exports.__test = { ChanChart, Dashboard };
    return module.exports;
  },
});

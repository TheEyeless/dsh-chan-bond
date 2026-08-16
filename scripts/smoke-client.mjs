/**
 * client.js 冒烟测试（SSR）
 *
 * 不启动浏览器：用 react-dom/server 渲染组件树，验证工厂加载、槽位注册、
 * 药丸/图表面板结构、数据映射（把 /chan 响应喂给 ChanChart 渲染）。
 *
 * 用法：node scripts/smoke-client.mjs
 */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const CACHE = "C:/Users/Lenovo/AppData/Local/npm-cache/_npx/1e7f6d9597241db0/node_modules/";
const req = createRequire(CACHE + "react/package.json");
const react = req("react");
const { renderToString } = req("react-dom/server");

// ---- 伪造浏览器环境 ----
const elements = [];
globalThis.localStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
};
globalThis.window = {
  __ModuleLoader__: null,
  LightweightCharts: null,
};
globalThis.document = {
  head: { appendChild: (n) => elements.push(n) },
  createElement: (tag) => {
    const el = {
      tagName: tag,
      style: {},
      textContent: "",
      className: "",
      setAttribute: () => {},
      appendChild: () => {},
      addEventListener: () => {},
    };
    return el;
  },
};
globalThis.ResizeObserver = class {
  observe() {}
  disconnect() {}
};
globalThis.fetch = async () => {
  throw new Error("fetch 不可用（SSR 测试不需要）");
};

// ---- 加载 client.js 工厂 ----
const src = readFileSync(
  new URL("../client.js", import.meta.url),
  "utf8"
);
let factory = null;
globalThis.window.__ModuleLoader__ = {
  load: ({ id, factory: f }) => {
    console.log("module id:", id);
    factory = f;
  },
};
await import(new URL("../client.js", import.meta.url).href + "?t=" + Date.now());
if (!factory) throw new Error("factory 未注册");

const mod = factory((name) => {
  if (name === "react") return react;
  throw new Error("未知 require: " + name);
});
console.log("exports:", Object.keys(mod).filter((k) => k !== "__test"));
if (mod.inject?.[0] !== "slots") throw new Error("inject 错误");
if (typeof mod.apply !== "function") throw new Error("apply 缺失");

// ---- 槽位注册 ----
let Panel = null;
const ctx = {
  slots: {
    inject: (slot, fn) => {
      console.log("slot:", slot);
      Panel = fn();
      return () => {};
    },
    register: (_opts, Comp) => {
      console.log("registered:", JSON.stringify(_opts));
      return Comp;
    },
  },
};
mod.apply(ctx);
if (!Panel) throw new Error("组件未注册");

// ---- SSR 渲染：药丸（折叠态） ----
const pillHtml = renderToString(react.createElement(Panel));
console.log("pill html:", pillHtml.slice(0, 300));
if (!pillHtml.includes("缠论")) throw new Error("药丸缺标题");

// ---- SSR 渲染：图表组件（喂真实分析响应） ----
const hostMod = await import("../index.js");
const routes = {};
hostMod.apply({
  effect: (fn) => fn(),
  webServer: {
    register: (r) => {
      routes[r.path] = r.handler;
      return () => {};
    },
  },
});
const res = {
  writeHead() {},
  end(body) {
    res.body = body;
  },
};
await routes["/dsh-chan-bond/chan"](
  { url: "/dsh-chan-bond/chan?symbol=T9999&period=day&minBiLen=6&limit=600" },
  res
);
const chan = JSON.parse(res.body);
console.log("chan data: bars=%d bi=%d xd=%d zs=%d bs=%d", chan.bars.length, chan.stat.biCount, chan.stat.xdCount, chan.stat.zsCount, chan.stat.bsCount);

const chartHtml = renderToString(
  react.createElement(mod.__test.ChanChart, {
    data: chan,
    period: "day",
    realtime: false,
    quote: { dt: Date.now(), price: 109.5 },
    theme: "dark",
    layers: { fx: true, bi: true, xd: true, zs: true, trend: true, bs: true },
  })
);
console.log("chart html:", chartHtml.slice(0, 300));
for (const s of ["滚轮缩放", "＋", "−", "⟲"]) {
  if (!chartHtml.includes(s)) throw new Error("图表缺控件: " + s);
}
console.log("\n== client smoke 通过 ==");

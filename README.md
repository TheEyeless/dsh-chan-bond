<h1 align="center">dsh-chan-bond</h1>
<p align="center">国债期货缠论指标看板插件 —— DeepSeek Harness（DSH）Web 右上角可缩放、可回溯的缠论看板</p>

把 TL9999 / T9999 / TF9999 / TS9999（三十年 / 十年 / 五年 / 二年国债期货主连）的普通 K 线转换为缠论结构：**分型、笔、线段、中枢（区间）、走势类型、买卖点**，全部可独立开关；周期覆盖 **实时 / 1分 / 5分 / 30分 / 日线 / 周线 / 月线**。实时部分只画确认结构——不确定时不画。

- 缠论模型移植自 [czsc](https://github.com/waditu/czsc)（v0.9.69）：包含关系处理、分型、笔、中枢（`get_zs_seq`）与一买/一卖（`check_first_buy/sell`）与 czsc 原版**逐值对齐**（真实 T0 全历史 211 笔、35 中枢交叉验证 0 差异）；线段（特征序列法）、二买/二卖、三买/三卖（ZG/ZD 回试）按缠论标准实现。
- 数据源：新浪财经国债期货接口（`InnerFuturesNewService.getDailyKLine` / `getFewMinLine` / `hq.sinajs.cn` 实时），host 端原生 fetch 直连，磁盘缓存（`~/.dsh/storages/dsh-chan-bond/`），周/月线由日线聚合。

## 安装

```bash
dsh plugin --profile web add file:D:\path\to\dsh-chan-bond
# 或发布到 npm 后：dsh plugin --profile web add dsh-chan-bond
```

安装后**重启 `dsh web` 生效**。刷新页面，右上角出现「📐 缠论国债」药丸，点击展开看板。

## 界面

| 区域 | 说明 |
|---|---|
| 药丸 | 右上角「📐 缠论」+ 当前品种现价/涨跌幅（10 秒自动刷新），点击展开/收起 |
| 品种 | TL 三十年 / T 十年 / TF 五年 / TS 二年，一键切换 |
| 周期 | 实时 · 1分 · 5分 · 30分 · 日线 · 周线 · 月线 |
| 图层 | 分型 · 笔 · 线段 · 区间(中枢) · 走势 · 买/卖点，独立开关 |
| 笔参数 | 新笔 6（默认，czsc 默认）/ 老笔 7 |
| 缩放回溯 | 鼠标滚轮缩放、按住拖拽平移、双击恢复；左侧 ＋/－/⟲ 按钮 |
| 状态栏 | 现价/涨跌、走势类型（上涨趋势/下跌趋势/盘整 + 中枢数）、最新中枢区间 [ZD, ZG]、最近买卖点、结构统计 |
| 其他 | 面板可拖动、右下角可缩放、暗色/浅色主题，位置/尺寸/偏好存 localStorage |

图层配色：笔 琥珀/天蓝，线段 橙/蓝，中枢 半透明灰框，走势 暖/冷色中枢框，买点 ▲红、卖点 ▼绿（红涨绿跌）。

## 买卖点定义

- **一买/一卖**：czsc `check_first_buy/sell` 同款——奇数笔趋势背驰（价差力度衰减 + 量能或笔长衰减）。
- **二买/二卖**：一买后的回调不创新低 / 一卖后的反弹不创新高（经典定义）。
- **三买/三卖**：czsc 九笔形态 ZG/ZD 同款——向上笔升破中枢上沿 ZG 后，回调不破 ZG；向下镜像。

历史结构确定性计算，仅供观察参考，不构成交易建议。

## 架构

```
┌─────────────── Web 浏览器 ───────────────┐
│  client.js（客户端插件模块）              │
│  · shell.overlay 槽位 → 右上角看板        │
│  · React + 自绘 Canvas（零第三方依赖）   │
│  · 偏好存 localStorage                    │
│          │ fetch（同源 /dsh-chan-bond/*）│
└──────────┼───────────────────────────────┘
           ▼
┌─────────────── DSH Host（index.js）───────┐
│  cordis 插件：webServer 注册 5 个路由      │
│  · /info      品种与周期元信息             │
│  · /bars      K线（新浪接口 + 磁盘缓存）   │
│  · /chan      K线 + 缠论全结构             │
│  · /quote     实时行情快照                 │
│  · /realtime  实时视图（今日 1 分钟线）    │
│  lib/chan.js  缠论核心（czsc 移植）        │
│  lib/data.js  数据源 + 缓存 + 周月聚合     │
└───────────────────────────────────────────┘
```

## 目录结构

```
dsh-chan-bond/
├── index.js           # node 端 cordis 插件（webServer 路由）
├── client.js          # 浏览器端客户端模块（__ModuleLoader__ + shell.overlay 槽位）
├── lib/chan.js        # 缠论核心：包含/分型/笔/线段/中枢/走势/买卖点
├── lib/data.js        # 新浪财经数据源 + 磁盘缓存
├── cordis.patch.yml   # 组合补丁：插入 host 插件行
├── package.json       # dsh.bundle + dsh.client 声明
├── scripts/           # 测试：算法单测 / czsc 交叉验证 / host 冒烟 / client SSR 冒烟
└── README.md
```

## 数据说明

| 品种 | 新浪代码 | 日线历史 |
|---|---|---|
| TL9999 三十年 | TL0 | 2023-04 起 |
| T9999 十年 | T0 | 2017-01 起 |
| TF9999 五年 | TF0 | 2017-01 起 |
| TS9999 二年 | TS0 | 2018-08 起 |

分钟线为新浪接口最近 ~1023 根（1分≈1周 / 5分≈4周 / 30分≈5个月），随缓存累积变长；休市日「实时」视图自动回退到最近交易日。

## License

MIT

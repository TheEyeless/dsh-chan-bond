# -*- coding: utf-8 -*-
"""原版 czsc 0.9.69 与 JS 移植的笔（bi）对照输出"""
import sys, types, json, os
from datetime import datetime

HERE = os.path.dirname(os.path.abspath(__file__))
CZSC_DIR = r"C:\Users\Lenovo\Desktop\DSH\refs\czsc-0.9.69\czsc"

# ---- 预注册 stub，绕开 czsc 重型子模块 ----
czsc_pkg = types.ModuleType("czsc")
czsc_pkg.__path__ = [CZSC_DIR]
sys.modules["czsc"] = czsc_pkg

utils_mod = types.ModuleType("czsc.utils")
utils_mod.__path__ = [os.path.join(CZSC_DIR, "utils")]
sys.modules["czsc.utils"] = utils_mod

corr = types.ModuleType("czsc.utils.corr")
corr.single_linear = lambda *a, **k: None
sys.modules["czsc.utils.corr"] = corr

ep = types.ModuleType("czsc.utils.echarts_plot")
ep.kline_pro = lambda *a, **k: None
sys.modules["czsc.utils.echarts_plot"] = ep

from czsc.analyze import CZSC
from czsc.objects import RawBar
from czsc.enum import Freq, Direction

with open(os.path.join(HERE, "t0-daily.json"), encoding="utf-8") as f:
    rows = json.load(f)

bars = []
for i, r in enumerate(rows):
    bars.append(
        RawBar(
            symbol="T0",
            id=i,
            dt=datetime.strptime(r["d"], "%Y-%m-%d"),
            freq=Freq.D,
            open=float(r["o"]),
            close=float(r["c"]),
            high=float(r["h"]),
            low=float(r["l"]),
            vol=float(r["v"]),
            amount=0.0,
        )
    )

c = CZSC(bars, max_bi_num=100000)
out = [
    [str(bi.fx_a.dt.date()), bi.fx_a.fx, str(bi.fx_b.dt.date()), bi.fx_b.fx,
     "up" if bi.direction == Direction.Up else "down"]
    for bi in c.bi_list
]
with open(os.path.join(HERE, "czsc-bis.json"), "w", encoding="utf-8") as f:
    json.dump(out, f, ensure_ascii=False)
print("czsc bi count:", len(out))

from czsc.utils.sig import get_zs_seq

zs_list = get_zs_seq(c.finished_bis)
valid = [z for z in zs_list if z.is_valid]
out2 = [
    [str(z.sdt.date()), str(z.edt.date()), z.sdir.name, z.zg, z.zd, z.gg, z.dd]
    for z in valid
]
with open(os.path.join(HERE, "czsc-zs.json"), "w", encoding="utf-8") as f:
    json.dump(out2, f, ensure_ascii=False)
print("czsc zs count:", len(out2), "(all:", len(zs_list), ")")
print("zs first:", out2[:2])
print("zs last:", out2[-2:])

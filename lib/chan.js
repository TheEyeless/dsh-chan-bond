/**
 * dsh-chan-bond — 缠论核心分析库（czsc 模型的 JS 移植）
 *
 * 参考 czsc (https://github.com/waditu/czsc) v0.9.69 的 analyze.py / objects.py
 * 与 Rust 核心 crates/czsc-core（remove_include / check_fx / check_fxs /
 * check_bi / CZSC 流式更新 / get_zs_seq / check_first_buy / check_first_sell）。
 * 线段（XD）为 czsc 未覆盖的部分，按缠论特征序列标准算法实现。
 *
 * 数据结构约定：
 *   RawBar  : { dt: 秒级时间戳, o, h, l, c, v }        原始K线
 *   NewBar  : { dt, o, h, l, c, v, elements: RawBar[] } 无包含K线
 *   FX      : { dt, mark: 'G'|'D', high, low, fx, elements: NewBar[3] }
 *   BI      : { fxA, fxB, fxs, dir: 'up'|'down', bars, ... }
 */

export const UP = "up";
export const DOWN = "down";
export const MARK_TOP = "G";
export const MARK_BOTTOM = "D";

// ---------------------------------------------------------------------------
// 基础工具
// ---------------------------------------------------------------------------

export function toRawBar(b, i = 0) {
  return { dt: b.t, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v ?? 0, id: i };
}

export function toNewBar(raw) {
  return {
    dt: raw.dt,
    o: raw.o,
    h: raw.h,
    l: raw.l,
    c: raw.c,
    v: raw.v,
    elements: [raw],
  };
}

function cloneBar(b) {
  return {
    dt: b.dt,
    o: b.o,
    h: b.h,
    l: b.l,
    c: b.c,
    v: b.v,
    elements: Array.isArray(b.elements) ? [...b.elements] : [b],
  };
}

// ---------------------------------------------------------------------------
// 1. 包含关系处理（czsc: remove_include）
// ---------------------------------------------------------------------------

/**
 * 输入三根K线：k1、k2 为无包含关系的K线，k3 为原始K线。
 * 返回 [hasInclude, k4]
 */
export function removeInclude(k1, k2, k3) {
  let direction;
  if (k1.h < k2.h) direction = UP;
  else if (k1.h > k2.h) direction = DOWN;
  else return [false, toNewBar(k3)];

  const hasInclude =
    (k2.h <= k3.h && k2.l >= k3.l) || (k2.h >= k3.h && k2.l <= k3.l);

  if (!hasInclude) return [false, toNewBar(k3)];

  let high, low, dt;
  if (direction === UP) {
    high = Math.max(k2.h, k3.h);
    low = Math.max(k2.l, k3.l);
    dt = k2.h > k3.h ? k2.dt : k3.dt;
  } else {
    high = Math.min(k2.h, k3.h);
    low = Math.min(k2.l, k3.l);
    dt = k2.l < k3.l ? k2.dt : k3.dt;
  }
  const [open, close] = k3.o > k3.c ? [high, low] : [low, high];
  const elements = [...k2.elements.slice(0, 100).filter((x) => x.dt !== k3.dt), k3];
  const k4 = {
    dt,
    o: open,
    h: high,
    l: low,
    c: close,
    v: k2.v + k3.v,
    elements,
  };
  return [true, k4];
}

// ---------------------------------------------------------------------------
// 2. 分型识别（czsc: check_fx / check_fxs）
// ---------------------------------------------------------------------------

export function checkFx(k1, k2, k3) {
  if (k1.h < k2.h && k2.h > k3.h && k1.l < k2.l && k2.l > k3.l) {
    return {
      dt: k2.dt,
      mark: MARK_TOP,
      high: k2.h,
      low: k2.l,
      fx: k2.h,
      elements: [k1, k2, k3],
    };
  }
  if (k1.l > k2.l && k2.l < k3.l && k1.h > k2.h && k2.h < k3.h) {
    return {
      dt: k2.dt,
      mark: MARK_BOTTOM,
      high: k2.h,
      low: k2.l,
      fx: k2.l,
      elements: [k1, k2, k3],
    };
  }
  return null;
}

/** 输入无包含K线序列，返回顶底交替的分型列表（czsc: check_fxs） */
export function checkFxs(bars) {
  const fxs = [];
  for (let i = 1; i < bars.length - 1; i++) {
    const fx = checkFx(bars[i - 1], bars[i], bars[i + 1]);
    if (fx) {
      if (fxs.length >= 2 && fx.mark === fxs[fxs.length - 1].mark) {
        // czsc 同款：强制顶底交替，连续同标记分型丢弃（同 czsc 行为）
        continue;
      }
      fxs.push(fx);
    }
  }
  return fxs;
}

// ---------------------------------------------------------------------------
// 3. 笔的识别（czsc: check_bi，Rust v0.9 版：无 benchmark 参数）
// ---------------------------------------------------------------------------

/**
 * 输入无包含K线序列，查找其中一笔。
 * 返回 { bi, rest }：bi 为 null 表示未成笔，rest 为剩余序列。
 */
export function checkBi(bars, minBiLen = 6) {
  const fxs = checkFxs(bars);
  if (fxs.length < 2) return { bi: null, rest: bars };

  const fxA = fxs[0];
  let fxB = null;
  let direction;

  if (fxA.mark === MARK_BOTTOM) {
    direction = UP;
    for (const x of fxs) {
      if (x.mark === MARK_TOP && x.dt > fxA.dt && x.fx > fxA.fx) {
        if (fxB === null || x.high > fxB.high) fxB = x;
      }
    }
  } else {
    direction = DOWN;
    for (const x of fxs) {
      if (x.mark === MARK_BOTTOM && x.dt > fxA.dt && x.fx < fxA.fx) {
        if (fxB === null || x.low < fxB.low) fxB = x;
      }
    }
  }

  if (!fxB) return { bi: null, rest: bars };

  const startDt = fxA.elements[0].dt;
  const endDt = fxB.elements[2].dt;
  const barsA = bars.filter((x) => x.dt >= startDt && x.dt <= endDt);
  const newStartDt = fxB.elements[0].dt;
  const barsB = bars.filter((x) => x.dt >= newStartDt);

  const abInclude =
    (fxA.high > fxB.high && fxA.low < fxB.low) ||
    (fxA.high < fxB.high && fxA.low > fxB.low);

  if (!abInclude && barsA.length >= minBiLen) {
    const fxsIn = fxs.filter((x) => x.dt >= startDt && x.dt <= endDt);
    const bi = makeBi(fxA, fxB, fxsIn, direction, barsA);
    return { bi, rest: barsB };
  }
  return { bi: null, rest: bars };
}

export function makeBi(fxA, fxB, fxs, direction, bars) {
  const start = direction === UP ? fxA.fx : fxA.fx; // 笔起点价 = 起始分型 fx
  const end = direction === UP ? fxB.fx : fxB.fx;
  const high = Math.max(fxA.high, fxB.high);
  const low = Math.min(fxA.low, fxB.low);
  const bi = {
    fxA,
    fxB,
    fxs,
    dir: direction,
    bars,
    start,
    end,
    high,
    low,
    startDt: fxA.dt,
    endDt: fxB.dt,
  };
  bi.powerPrice = round2(Math.abs(fxB.fx - fxA.fx));
  bi.powerVolume =
    bars.length <= 2
      ? 0
      : bars.slice(1, bars.length - 1).reduce((s, x) => s + (x.v || 0), 0);
  bi.length = bars.length;
  bi.change = fxA.fx !== 0 ? round4((fxB.fx - fxA.fx) / fxA.fx) : 0;
  return bi;
}

export function round2(x) {
  return Math.round(x * 100) / 100;
}
export function round4(x) {
  return Math.round(x * 10000) / 10000;
}

// ---------------------------------------------------------------------------
// 4. CZSC 主分析类（czsc: CZSC 流式更新的批量等价实现）
// ---------------------------------------------------------------------------

export class CZSC {
  /**
   * @param bars RawBar[]（时间升序、dt 为秒级时间戳）
   * @param opts { minBiLen=6, maxBiNum=0(不限制) }
   */
  constructor(bars, opts = {}) {
    this.minBiLen = opts.minBiLen ?? 6;
    this.maxBiNum = opts.maxBiNum ?? 0;
    this.barsRaw = [];
    this.barsUbi = []; // 未完成笔的无包含K线
    this.biList = [];
    for (const b of bars) this.update(b);
  }

  /** 更新一根K线；dt 与最后一根相同时视为延伸（替换） */
  update(raw) {
    if (this.barsRaw.length === 0 || raw.dt !== this.barsRaw[this.barsRaw.length - 1].dt) {
      this.barsRaw.push(raw);
      this.__appendUbi([raw]);
    } else {
      this.barsRaw[this.barsRaw.length - 1] = raw;
      // czsc 0.9.69 同款：取出最后一根无包含K线的原始K线，替换末根后重新合并
      const lastNew = this.barsUbi.pop();
      let lastBars;
      if (lastNew) {
        lastBars = [...lastNew.elements];
        lastBars[lastBars.length - 1] = raw;
      } else {
        lastBars = [raw];
      }
      this.__appendUbi(lastBars);
    }
    this.__updateBi();
  }

  __appendUbi(raws) {
    for (const raw of raws) {
      const nb = toNewBar(raw);
      const n = this.barsUbi.length;
      if (n < 2) {
        this.barsUbi.push(nb);
      } else {
        const k1 = this.barsUbi[n - 2];
        const k2 = this.barsUbi[n - 1];
        const [hasInclude, k4] = removeInclude(k1, k2, raw);
        if (hasInclude) this.barsUbi[n - 1] = k4;
        else this.barsUbi.push(k4);
      }
    }
  }

  /** 从原始K线重新做包含处理（用于最后一根延伸时整体重算，保持正确性） */
  __mergeBars(raws) {
    const out = [];
    for (const raw of raws) {
      const nb = toNewBar(raw);
      const n = out.length;
      if (n < 2) {
        out.push(nb);
      } else {
        const k1 = out[n - 2];
        const k2 = out[n - 1];
        const [hasInclude, k4] = removeInclude(k1, k2, raw);
        if (hasInclude) out[n - 1] = k4;
        else out.push(k4);
      }
    }
    return out;
  }

  __updateBi() {
    let barsUbi = this.barsUbi;
    if (barsUbi.length < 3) return;

    if (this.biList.length === 0) {
      // 第一笔
      const fxs = checkFxs(barsUbi);
      if (!fxs.length) return;
      let fxA = fxs[0];
      for (const fx of fxs) {
        if (fx.mark === fxA.mark) {
          if (
            (fxA.mark === MARK_BOTTOM && fx.low <= fxA.low) ||
            (fxA.mark === MARK_TOP && fx.high >= fxA.high)
          ) {
            fxA = fx;
          }
        }
      }
      barsUbi = barsUbi.filter((x) => x.dt >= fxA.elements[0].dt);
      const { bi, rest } = checkBi(barsUbi, this.minBiLen);
      if (bi) this.biList.push(bi);
      this.barsUbi = rest;
      return;
    }

    const { bi, rest } = checkBi(barsUbi, this.minBiLen);
    this.barsUbi = rest;
    if (bi) this.biList.push(bi);

    // 后处理：当前笔被破坏则回退（czsc 0.9.69 __update_bi 同款）
    const lastBi = this.biList[this.biList.length - 1];
    const ubiNow = this.barsUbi;
    if (ubiNow.length === 0) return;
    if (
      (lastBi.dir === UP && ubiNow[ubiNow.length - 1].h > lastBi.high) ||
      (lastBi.dir === DOWN && ubiNow[ubiNow.length - 1].l < lastBi.low)
    ) {
      const cutDt = lastBi.bars.length >= 2 ? lastBi.bars[lastBi.bars.length - 2].dt : lastBi.startDt;
      this.barsUbi = [
        ...lastBi.bars.slice(0, -2),
        ...ubiNow.filter((x) => x.dt >= cutDt),
      ];
      this.biList.pop();
    }

    // 笔数量限制（默认不限制）
    if (this.maxBiNum > 0 && this.biList.length > this.maxBiNum) {
      this.biList = this.biList.slice(-this.maxBiNum);
    }
  }

  /** 最后一笔是否仍在延伸（czsc: last_bi_extend） */
  get lastBiExtend() {
    const n = this.biList.length;
    if (n === 0) return false;
    const lastBi = this.biList[n - 1];
    const ubi = this.barsUbi;
    if (ubi.length === 0) return false;
    if (lastBi.dir === UP && Math.max(...ubi.map((x) => x.h)) > lastBi.high) return true;
    if (lastBi.dir === DOWN && Math.min(...ubi.map((x) => x.l)) < lastBi.low) return true;
    return false;
  }

  /** 已确认完成的笔（czsc: finished_bis） */
  get finishedBis() {
    if (this.biList.length === 0) return [];
    if (this.barsUbi.length < 5) return this.biList.slice(0, -1);
    return this.biList;
  }

  /** bars_ubi 中的分型（czsc: ubi_fxs） */
  get ubiFxs() {
    if (this.barsUbi.length === 0) return [];
    return checkFxs(this.barsUbi);
  }

  /** 未完成的笔（czsc: ubi） */
  get ubi() {
    const ubiFxs = this.ubiFxs;
    if (this.barsUbi.length === 0 || this.biList.length === 0 || ubiFxs.length === 0) {
      return null;
    }
    const rawBars = [];
    for (const nb of this.barsUbi) rawBars.push(...nb.elements);
    let highBar = rawBars[0];
    let lowBar = rawBars[0];
    for (const b of rawBars) {
      if (b.h > highBar.h) highBar = b;
      if (b.l < lowBar.l) lowBar = b;
    }
    const direction = this.biList[this.biList.length - 1].dir === DOWN ? UP : DOWN;
    return {
      dir: direction,
      high: highBar.h,
      low: lowBar.l,
      start: direction === UP ? lowBar.l : highBar.h,
      end: direction === UP ? highBar.h : lowBar.l,
      startDt: direction === UP ? lowBar.dt : highBar.dt,
      endDt: direction === UP ? highBar.dt : lowBar.dt,
      fxA: ubiFxs[0],
      fxs: ubiFxs,
    };
  }

  /** 全部分型（含未完成笔中的分型，czsc: fx_list） */
  get fxList() {
    const fxs = [];
    for (const bi of this.biList) fxs.push(...bi.fxs.slice(1));
    const ubi = this.ubiFxs;
    for (const x of ubi) {
      if (fxs.length === 0 || x.dt > fxs[fxs.length - 1].dt) fxs.push(x);
    }
    return fxs;
  }
}

// ---------------------------------------------------------------------------
// 5. 线段（XD）—— 缠论特征序列标准算法（czsc 未覆盖部分）
// ---------------------------------------------------------------------------

/**
 * 从笔序列计算线段。
 * 特征序列法：向上线段的特征元素为向下笔（反之亦然），特征元素做包含处理，
 * 出现顶/底分型时线段终结于相邻两特征元素之间的极值笔。
 * 返回 [{ startBi, endBi, dir, start, end, startDt, endDt, finished }]
 * 最后一根未确认线段 finished=false。
 */
export function findXds(bis, minBis = 3) {
  const xds = [];
  const n = bis.length;
  if (n < minBis) return xds;

  let dir = bis[0].dir;
  let xdStart = 0;
  // 特征元素（合并后）：{ from: 起始笔下标, to: 结束笔下标, hi, lo }
  const elems = [];

  for (let i = 1; i < n; i++) {
    const b = bis[i];
    if (b.dir === dir) continue; // 同向笔延伸线段

    const e = { from: i, to: i, hi: b.high, lo: b.low };
    const last = elems[elems.length - 1];

    if (last) {
      const inc =
        (last.hi >= e.hi && last.lo <= e.lo) || (last.hi <= e.hi && last.lo >= e.lo);
      if (inc) {
        // 特征序列包含处理：方向由前一元素对决定（与K线包含同理）
        const prev = elems[elems.length - 2];
        const seqUp = prev ? last.hi > prev.hi : e.hi > last.hi;
        if (seqUp) {
          last.hi = Math.max(last.hi, e.hi);
          last.lo = Math.max(last.lo, e.lo);
        } else {
          last.hi = Math.min(last.hi, e.hi);
          last.lo = Math.min(last.lo, e.lo);
        }
        last.to = i;
      } else {
        elems.push(e);
      }
    } else {
      elems.push(e);
    }

    if (elems.length >= 3) {
      const e1 = elems[elems.length - 3];
      const e2 = elems[elems.length - 2];
      const e3 = elems[elems.length - 1];
      const top =
        e2.hi > e1.hi && e2.hi > e3.hi && e2.lo > e1.lo && e2.lo > e3.lo;
      const bottom =
        e2.lo < e1.lo && e2.lo < e3.lo && e2.hi < e1.hi && e2.hi < e3.hi;

      let peakIdx = -1;
      if (dir === UP && top) {
        // 线段顶：e1 与 e2 之间最高的一笔
        for (let j = e1.to + 1; j < e2.from; j++) {
          if (bis[j].dir === UP && (peakIdx < 0 || bis[j].high >= bis[peakIdx].high)) {
            peakIdx = j;
          }
        }
      } else if (dir === DOWN && bottom) {
        for (let j = e1.to + 1; j < e2.from; j++) {
          if (bis[j].dir === DOWN && (peakIdx < 0 || bis[j].low <= bis[peakIdx].low)) {
            peakIdx = j;
          }
        }
      }

      if (peakIdx >= 0) {
        const p = bis[peakIdx];
        xds.push({
          startBi: xdStart,
          endBi: peakIdx,
          dir,
          start: dir === UP ? bis[xdStart].start : bis[xdStart].end,
          end: dir === UP ? p.end : p.start,
          startDt: bis[xdStart].startDt,
          endDt: p.endDt,
          finished: true,
        });
        // 新线段从极值笔开始，方向反转
        dir = dir === UP ? DOWN : UP;
        xdStart = peakIdx;
        elems.length = 0;
        i = peakIdx; // 下一轮从极值笔之后开始扫描
      }
    }
  }

  // 未确认线段：从 xdStart 到最后一笔
  const lastBi = bis[n - 1];
  const extPx = dir === UP
    ? Math.max(...bis.slice(xdStart, n).map((x) => x.end))
    : Math.min(...bis.slice(xdStart, n).map((x) => x.start));
  const tail = {
    startBi: xdStart,
    endBi: n - 1,
    dir,
    start: dir === UP ? bis[xdStart].start : bis[xdStart].end,
    end: extPx,
    startDt: bis[xdStart].startDt,
    endDt: lastBi.endDt,
    finished: false,
  };
  if (tail.endBi > tail.startBi) xds.push(tail);
  return xds;
}

// ---------------------------------------------------------------------------
// 6. 中枢（ZS）—— czsc: get_zs_seq + ZS 定义
// ---------------------------------------------------------------------------

/** czsc: get_zs_seq —— 将连续笔划分为中枢序列 */
export function getZsSeq(bis) {
  const zsList = [];
  for (const bi of bis) {
    const last = zsList.pop();
    if (!last) {
      zsList.push(makeZs([bi]));
      continue;
    }
    if (
      (bi.dir === UP && bi.high < last.zd) ||
      (bi.dir === DOWN && bi.low > last.zg)
    ) {
      zsList.push(last);
      zsList.push(makeZs([bi]));
    } else {
      zsList.push(makeZs([...last.bis, bi]));
    }
  }
  return zsList;
}

export function makeZs(bis) {
  const first = bis[0];
  const last = bis[bis.length - 1];
  const zg = Math.min(...bis.slice(0, 3).map((x) => x.high));
  const zd = Math.max(...bis.slice(0, 3).map((x) => x.low));
  const gg = Math.max(...bis.map((x) => x.high));
  const dd = Math.min(...bis.map((x) => x.low));
  const zs = {
    bis,
    sdt: first.startDt,
    edt: last.endDt,
    sdir: first.dir,
    edir: last.dir,
    zg,
    zd,
    gg,
    dd,
    zz: zd + (zg - zd) * 0.5,
  };
  // czsc ZS.is_valid：zg>=zd 且每笔与中枢区间有交集
  zs.isValid = (() => {
    if (zg < zd) return false;
    for (const bi of bis) {
      if (
        (zg >= bi.high && bi.high >= zd) ||
        (zg >= bi.low && bi.low >= zd) ||
        (bi.high >= zg && zg > zd && zd >= bi.low)
      ) {
        continue;
      }
      return false;
    }
    return true;
  })();
  return zs;
}

// ---------------------------------------------------------------------------
// 7. 买卖点（一买/一卖 czsc: check_first_buy/check_first_sell；二买/二卖、三买/三卖）
// ---------------------------------------------------------------------------

function mean(xs) {
  if (xs.length === 0) return 0;
  return xs.reduce((s, x) => s + x, 0) / xs.length;
}

/** czsc: check_first_buy —— 奇数笔向下背驰结构判定 */
export function checkFirstBuy(bis) {
  const n = bis.length;
  if (n % 2 !== 1 || bis[n - 1].dir !== DOWN || bis[0].dir !== bis[n - 1].dir) {
    return false;
  }
  const maxHigh = Math.max(...bis.map((x) => x.high));
  const minLow = Math.min(...bis.map((x) => x.low));
  if (maxHigh !== bis[0].high || minLow !== bis[n - 1].low) return false;

  const keyBis = [];
  for (let i = 0; i <= n - 3; i += 2) {
    if (i === 0) keyBis.push(bis[i]);
    else if (bis[i].low < bis[i - 2].low) keyBis.push(bis[i]);
  }
  if (keyBis.length === 0) return false;

  const last = bis[n - 1];
  const prev = bis[n - 3];
  const bcPrice = last.powerPrice < Math.max(prev.powerPrice, mean(keyBis.map((x) => x.powerPrice)));
  const bcVolume =
    last.powerVolume < Math.max(prev.powerVolume, mean(keyBis.map((x) => x.powerVolume)));
  const bcLength = last.length < Math.max(prev.length, mean(keyBis.map((x) => x.length)));
  return bcPrice && (bcVolume || bcLength);
}

/** czsc: check_first_sell —— 奇数笔向上背驰结构判定 */
export function checkFirstSell(bis) {
  const n = bis.length;
  if (n % 2 !== 1 || bis[n - 1].dir !== UP || bis[0].dir !== bis[n - 1].dir) {
    return false;
  }
  const maxHigh = Math.max(...bis.map((x) => x.high));
  const minLow = Math.min(...bis.map((x) => x.low));
  if (maxHigh !== bis[n - 1].high || minLow !== bis[0].low) return false;

  const keyBis = [];
  for (let i = 0; i <= n - 3; i += 2) {
    if (i === 0) keyBis.push(bis[i]);
    else if (bis[i].high > bis[i - 2].high) keyBis.push(bis[i]);
  }
  if (keyBis.length === 0) return false;

  const last = bis[n - 1];
  const prev = bis[n - 3];
  const bcPrice = last.powerPrice < Math.max(prev.powerPrice, mean(keyBis.map((x) => x.powerPrice)));
  const bcVolume =
    last.powerVolume < Math.max(prev.powerVolume, mean(keyBis.map((x) => x.powerVolume)));
  const bcLength = last.length < Math.max(prev.length, mean(keyBis.map((x) => x.length)));
  return bcPrice && (bcVolume || bcLength);
}

/**
 * 全量买卖点识别（基于已确认笔 + 有效中枢）。
 * bs: [{ type: '一买'|'二买'|'三买'|'一卖'|'二卖'|'三卖', bi: 笔下标,
 *        dt, px, zs: 关联中枢下标|null }]
 */
export function findBuySellPoints(bis, zsList) {
  const bs = [];
  const n = bis.length;
  if (n < 5) return bs;

  const seen = new Set();
  const mark = (type, biIdx, px, dt, zsIdx = null) => {
    const key = `${type}@${biIdx}`;
    if (seen.has(key)) return;
    seen.add(key);
    bs.push({ type, bi: biIdx, px, dt, zs: zsIdx });
  };

  // 一买 / 一卖：czsc cxt_first_buy_V221126 同款，优先长窗口
  for (let i = 4; i < n; i++) {
    for (const w of [21, 19, 17, 15, 13, 11, 9, 7, 5]) {
      if (i - w + 1 < 0) continue;
      const win = bis.slice(i - w + 1, i + 1);
      if (checkFirstBuy(win)) {
        mark("一买", i, bis[i].end, bis[i].endDt);
        break;
      }
      if (checkFirstSell(win)) {
        mark("一卖", i, bis[i].end, bis[i].endDt);
        break;
      }
    }
  }

  // 二买：一买后，回调不创新低（经典定义）
  // 二卖：一卖后，反弹不创新高
  const firstBuys = bs.filter((x) => x.type === "一买");
  for (const fb of firstBuys) {
    const k = fb.bi;
    if (k + 2 >= n) continue;
    const b2 = bis[k + 2];
    if (b2.dir === DOWN && b2.low > bis[k].low) {
      mark("二买", k + 2, b2.end, b2.endDt, fb.zs);
    }
  }
  const firstSells = bs.filter((x) => x.type === "一卖");
  for (const fs of firstSells) {
    const k = fs.bi;
    if (k + 2 >= n) continue;
    const b2 = bis[k + 2];
    if (b2.dir === UP && b2.high < bis[k].high) {
      mark("二卖", k + 2, b2.end, b2.endDt, fs.zs);
    }
  }

  // 三买 / 三卖：czsc 九笔形态 ZG三买 / ZD三卖 同款
  //  三买：中枢后向上笔升破 ZG，随后的向下笔低点不破 ZG
  //  三卖：中枢后向下笔跌破 ZD，随后的向上笔高点不破 ZD
  const biIndex = new Map();
  for (let i = 0; i < n; i++) biIndex.set(bis[i], i);

  for (let zi = 0; zi < zsList.length; zi++) {
    const zs = zsList[zi];
    if (!zs.isValid) continue;
    const lastBiIdx = biIndex.get(zs.bis[zs.bis.length - 1]);
    if (lastBiIdx === undefined || lastBiIdx + 2 >= n) continue;
    // 突破笔必须从中枢中或中枢之后出发
    for (let j = lastBiIdx + 1; j + 1 < n; j++) {
      const bj = bis[j];
      const bk = bis[j + 1];
      if (bj.dir === UP && bj.high > zs.zg && bj.start <= zs.edt + 1) {
        if (bk.dir === DOWN && bk.low > zs.zg) {
          mark("三买", j + 1, bk.end, bk.endDt, zi);
          break;
        }
      }
      if (bj.dir === DOWN && bj.low < zs.zd && bj.start >= zs.sdt - 1) {
        if (bk.dir === UP && bk.high < zs.zd) {
          mark("三卖", j + 1, bk.end, bk.endDt, zi);
          break;
        }
      }
    }
  }

  bs.sort((a, b) => a.dt - b.dt);
  return bs;
}

// ---------------------------------------------------------------------------
// 8. 走势类型（基于有效中枢序列）
// ---------------------------------------------------------------------------

/**
 * 根据有效中枢推导走势类型。
 * 两个不重叠、依次抬高的中枢 = 上涨趋势；依次降低 = 下跌趋势；
 * 只有一个中枢 = 盘整。
 */
export function findTrend(zsList) {
  const valid = zsList.filter((z) => z.isValid);
  if (valid.length === 0) return { type: "none", desc: "无中枢", zsCount: 0 };

  // 检测同向不重叠中枢对
  let trend = null;
  for (let i = 0; i + 1 < valid.length; i++) {
    const a = valid[i];
    const b = valid[i + 1];
    if (b.zd > a.zg) trend = "up";
    else if (b.zg < a.zd) trend = "down";
    else trend = "range";
  }

  const last = valid[valid.length - 1];
  const type =
    trend === "up"
      ? "上涨趋势"
      : trend === "down"
        ? "下跌趋势"
        : "盘整";
  return {
    type: trend ?? "range",
    desc: `${type}（${valid.length} 个中枢）`,
    zsCount: valid.length,
    lastZs: { zg: last.zg, zd: last.zd, gg: last.gg, dd: last.dd, sdt: last.sdt, edt: last.edt },
  };
}

// ---------------------------------------------------------------------------
// 9. 一站式分析（仪表盘用）
// ---------------------------------------------------------------------------

/**
 * 完整缠论分析。
 * @param bars RawBar[]（升序）
 * @param opts { minBiLen=6 }
 * @returns {
 *   fx: [{dt, mark, px}],
 *   bi: [{start, end, startDt, endDt, dir, high, low, powerPrice, length, finished}],
 *   xd: [{start, end, startDt, endDt, dir, finished}],
 *   zs: [{sdt, edt, zg, zd, gg, dd, zz, dir, valid}],
 *   bs: [{type, dt, px, side}],
 *   trend: {type, desc, ...},
 *   ubi: 未完成笔 | null,
 *   stat: {barCount, biCount, xdCount, zsCount}
 * }
 */
export function analyze(bars, opts = {}) {
  const minBiLen = opts.minBiLen ?? 6;
  const raws = bars.map((b, i) => toRawBar(b, i));
  const c = new CZSC(raws, { minBiLen });

  const fx = c.fxList.map((x) => ({
    dt: x.dt,
    mark: x.mark === MARK_TOP ? "top" : "bottom",
    px: x.fx,
  }));

  const bi = c.biList.map((x) => ({
    start: x.start,
    end: x.end,
    startDt: x.startDt,
    endDt: x.endDt,
    dir: x.dir,
    high: x.high,
    low: x.low,
    powerPrice: x.powerPrice,
    length: x.length,
  }));

  // 已确认笔用于线段/中枢/买卖点，保证历史结构稳定
  const finished = c.finishedBis;
  const xd = findXds(finished);
  const zsAll = getZsSeq(finished);
  const zs = zsAll.filter((z) => z.isValid).map((z) => ({
    sdt: z.sdt,
    edt: z.edt,
    zg: z.zg,
    zd: z.zd,
    gg: z.gg,
    dd: z.dd,
    zz: z.zz,
    dir: z.sdir,
    valid: true,
  }));
  const zsWithIndex = zsAll.map((z, i) => ({ ...z, zsIndex: i }));
  const bs = findBuySellPoints(finished, zsAll).map((x) => ({
    type: x.type,
    dt: x.dt,
    px: x.px,
    bi: x.bi,
    side: x.type.includes("买") ? "buy" : "sell",
    zs: x.zs,
  }));

  const trend = findTrend(zsAll);

  const ubiRaw = c.ubi;
  const ubi = ubiRaw
    ? {
        dir: ubiRaw.dir,
        start: ubiRaw.start,
        end: ubiRaw.end,
        startDt: ubiRaw.startDt,
        endDt: ubiRaw.endDt,
      }
    : null;

  return {
    fx,
    bi,
    xd,
    zs,
    bs,
    trend,
    ubi,
    stat: {
      barCount: bars.length,
      biCount: c.biList.length,
      finishedBiCount: finished.length,
      xdCount: xd.length,
      zsCount: zs.length,
      bsCount: bs.length,
    },
  };
}

export default { analyze, CZSC, checkBi, checkFxs, checkFx, removeInclude, findXds, getZsSeq, findBuySellPoints, findTrend };

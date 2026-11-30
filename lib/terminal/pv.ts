// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2002-2008, 2010, 2012-2015, 2017, 2021, 2023 Andrew Wood
//
// 这个文件移植自 pv 1.8.5 的 src/pv/display.c 和 loop.c，所以和原程序一样按 GPL 第 3 版或更高版本发布，
// 全文见 LICENSES/GPL-3.0-or-later.txt。仓库里其余代码的 MIT 许可不适用于这个文件。
//
// pv 包（1.8.5）。数据原样往下传，同时在 stderr 上原地刷一行状态。
//
// 照 src/pv/display.c 移植，默认格式是 "%b %t %r %p %e"：
//   已传字节  已用时间  [当前速率]  [进度]  预计剩余
// - 字节按 1024 进位，单位 KiB、MiB；没有前缀时是两个空格，所以 0 字节显示成 "0.00  B"
// - 数字取三位有效数字（%#4.3Lg），超过 99.9 就只留整数（%4ld）
// - 总量未知（从管道读）时进度条是来回走的 <=>，每刷新一次挪 2%，ETA 空着
// - 整行正好占满终端宽度，所以要等终端告诉它有几列才排得出来
// - 第一行在开始后 1 秒出来，之后每秒一次；速率是这一秒里传的量
// - 结束时（读完、下游不要了、Ctrl+C）再刷最后一次，速率换成全程平均
//
// 量的是这个页面里的管道：上游每交出一块，这里数它的字节数再交给下游。
// yes 每次交的是同一个字符串，不发生拷贝，所以速率反映的是交接有多快，不是内存带宽

import type { Ctx } from "./commands.ts";
import type { Stream } from "./stream.ts";

const PREFIXES = "yzafpnum KMGTPEZY";

/** pv__sizestr：数字 + 两个字符的前缀 + 单位 */
export function sizestr(amount: number, suffix: string): string {
  let v = amount;
  let p = PREFIXES.indexOf(" ");
  let prefix = " ";
  if (v > -0.00000001 && v < 0.00000001) prefix = " ";
  else {
    const cutoff = 1024 * 0.97;
    while (v > cutoff && p + 1 < PREFIXES.length) {
      v /= 1024;
      prefix = PREFIXES[++p];
    }
    while (v > 0 && v < 1 && p - 1 >= 0) {
      v *= 1024;
      prefix = PREFIXES[--p];
    }
  }
  // 字节的前缀是 KiB 这种两个字符的，所以不带前缀时补成两个空格
  const pfx = prefix + (prefix === " " ? " " : "i");
  v = Math.max(-100000, Math.min(100000, v));
  const num = v > 99.9 || v < -99.9 ? String(Math.trunc(v)).padStart(4) : v.toPrecision(3).padStart(4);
  return num + pfx + suffix;
}

/** 0:00:05，超过一天是 1:00:00:05 */
export function timer(sec: number): string {
  const s = Math.floor(Math.min(sec, 360000000));
  const two = (n: number) => String(n).padStart(2, "0");
  return s > 86400
    ? `${Math.floor(s / 86400)}:${two(Math.floor(s / 3600) % 24)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`
    : `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
}

/** 一整行。pct 是 <=> 的位置（0..199，过了 100 往回走） */
export function pvLine(bytes: number, elapsed: number, rate: number, pct: number, cols: number): string {
  const b = sizestr(bytes, "B");
  const t = timer(elapsed);
  const r = `[${sizestr(rate, "B/s")}]`;
  const fixed = b.length + t.length + r.length + 4; // 格式里的 4 个空格
  const avail = Math.max(0, cols - fixed - 5);
  const pos = pct > 100 ? 200 - pct : pct;
  const before = Math.floor((avail * pos) / 100);
  let bar = "[" + " ".repeat(before) + "<=>" + " ".repeat(Math.max(0, avail - before)) + "]";
  if (bar.length + fixed > cols) bar = "";
  return `${b} ${t} ${r} ${bar} `;
}

/** 包一层：数据原样往下传，每秒通过 ctx.progress 刷一次状态行 */
export function meter(src: Stream, ctx: Pick<Ctx, "progress">): Stream {
  return (async function* () {
    const start = performance.now();
    let total = 0;
    let sinceLast = 0;
    let lastAt = start;
    let rate = 0;
    let pct = 0;
    let next = start + 1000;
    // yes 每次交的是同一块缓冲区，字节数算一次就够
    let lastChunk = "";
    let lastBytes = 0;
    const encoder = new TextEncoder();

    const show = (final: boolean) => {
      const now = performance.now();
      const elapsed = (now - start) / 1000;
      if (final) rate = elapsed > 0 ? total / elapsed : 0;
      else {
        const dt = (now - lastAt) / 1000;
        if (dt > 0.01) rate = sinceLast / dt;
        sinceLast = 0;
        lastAt = now;
        pct = pct + 2 > 199 ? 0 : pct + 2;
      }
      const snapshot = { total, elapsed, rate, pct };
      ctx.progress((cols) => pvLine(snapshot.total, snapshot.elapsed, snapshot.rate, snapshot.pct, cols));
    };

    try {
      for await (const chunk of src) {
        if (chunk !== lastChunk) {
          lastChunk = chunk;
          lastBytes = encoder.encode(chunk).length;
        }
        total += lastBytes;
        sinceLast += lastBytes;
        yield chunk;
        const now = performance.now();
        if (now >= next) {
          show(false);
          next = Math.max(next + 1000, now);
        }
      }
    } finally {
      show(true);
    }
  })();
}

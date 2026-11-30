// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 1999-2017 Chris Allegretta
// SPDX-FileCopyrightText: 2017-present Abishek V Ashok
//
// 这个文件逐段移植自 cmatrix 2.0 的 cmatrix.c，所以和原程序一样按 GPL 第 3 版或更高版本发布，
// 全文见 LICENSES/GPL-3.0-or-later.txt。仓库里其余代码的 MIT 许可不适用于这个文件。
//
// cmatrix 包（2.0-6）。照 cmatrix.c 的默认"新式滚动"移植：
//
// - 每隔一列一条字符流，长度、间隔、速度都是随机的
// - 流的最下面那个字是头，白色；后面拖着的是绿色
// - 默认 40ms 一帧（-u 4，每档 10ms），数字键 0-9 现场调速
// - q 或 Ctrl+C 退出；!@#$%^& 换颜色，r 彩虹，b/B/n 粗体，a 异步，p 暂停，m 全换成 λ
//
// 没做的：-L 锁屏模式。锁住之后 q 和 Ctrl+C 都退不出去，原版要从别的终端杀掉，
// 这个页面里没有"别的终端"，等于把人锁死。-o 旧式滚动和 -l/-x 换字体的也没做

export type MatrixOpts = {
  bold: number; // 0 关，1 偶数字符加粗，2 全部加粗，-1 是 -n（头仍然加粗，原版就是这样）
  update: number;
  color: string;
  rainbow: boolean;
  asynch: boolean;
  lambda: boolean;
  screensaver: boolean;
  classic: boolean;
};

type Cell = { val: number; head: boolean };

export type Matrix = {
  rows: number;
  cols: number;
  cells: Cell[][];
  length: number[];
  spaces: number[];
  updates: number[];
  count: number;
  pause: boolean;
  opts: MatrixOpts;
  randmin: number;
  highnum: number;
};

const COLORS = ["green", "red", "blue", "white", "yellow", "cyan", "magenta", "black"];

const USAGE = [
  " Usage: cmatrix -[abBcfhlsmVx] [-u delay] [-C color]",
  " -a: Asynchronous scroll",
  " -b: Bold characters on",
  " -B: All bold characters (overrides -b)",
  " -c: Use Japanese characters as seen in the original matrix. Requires appropriate fonts",
  " -f: Force the linux $TERM type to be on",
  " -l: Linux mode (uses matrix console font)",
  " -L: Lock mode (can be closed from another terminal)",
  " -o: Use old-style scrolling",
  " -h: Print usage and exit",
  " -n: No bold characters (overrides -b and -B, default)",
  ' -s: "Screensaver" mode, exits on first keystroke',
  " -x: X window mode, use if your xterm is using mtx.pcf",
  " -V: Print version information and exit",
  " -u delay (0 - 10, default 4): Screen update delay",
  " -C [color]: Use this color for matrix (default green)",
  " -r: rainbow mode",
  " -m: lambda mode",
].join("\n");

// Debian 用 SOURCE_DATE_EPOCH 做可复现构建，__TIME__ 和 __DATE__ 就是 2.0-6 那条 changelog 的时间（UTC）
const VERSION = " CMatrix version 2.0 (compiled 11:42:14, Sep  8 2023)\nEmail: abishekvashok@gmail.com\nWeb: https://github.com/abishekvashok/cmatrix";

/** 解析参数。返回 text 表示直接打印退出（-h / -V），颜色写错就抛 */
export function parseCmatrix(args: string[]): { opts: MatrixOpts } | { text: string } {
  const o: MatrixOpts = { bold: 0, update: 4, color: "green", rainbow: false, asynch: false, lambda: false, screensaver: false, classic: false };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (!a.startsWith("-") || a === "-") break; // getopt 遇到第一个非选项就停
    for (let j = 1; j < a.length; j++) {
      const f = a[j];
      if (f === "u" || f === "C") {
        const v = a.slice(j + 1) || args[++i] || "";
        if (f === "u") o.update = parseInt(v, 10) || 0;
        else {
          if (!COLORS.includes(v.toLowerCase()))
            // c_die：打到 stderr
            throw new Error(" Invalid color selection\n Valid colors are green, red, blue, white, yellow, cyan, magenta and black.");
          o.color = v.toLowerCase();
        }
        break;
      }
      if (f === "s") o.screensaver = true;
      else if (f === "a") o.asynch = true;
      else if (f === "b") o.bold = o.bold === 2 ? 2 : 1;
      else if (f === "B") o.bold = 2;
      else if (f === "n") o.bold = -1;
      else if (f === "r") o.rainbow = true;
      else if (f === "m") o.lambda = true;
      else if (f === "c") o.classic = true;
      else if (f === "V") return { text: VERSION };
      else if ("folLx".includes(f)) void 0; // 认得但这里不做，见文件开头
      else return { text: USAGE }; // -h 和不认识的选项都是打用法退出
    }
  }
  return { opts: o };
}

const rnd = (random: () => number, n: number) => Math.floor(random() * n);

export function openMatrix(rows: number, cols: number, opts: MatrixOpts, random: () => number = Math.random): Matrix {
  // 原版：终端小于 10x10 时按 10 算
  rows = Math.max(10, rows);
  cols = Math.max(10, cols);
  const [randmin, highnum] = opts.classic ? [12288, 12351] : [33, 123];
  const cells = Array.from({ length: rows + 1 }, () => Array.from({ length: cols }, () => ({ val: -1, head: false })));
  const length: number[] = [];
  const spaces: number[] = [];
  const updates: number[] = [];
  for (let j = 0; j < cols; j += 2) {
    spaces[j] = rnd(random, rows) + 1;
    length[j] = rnd(random, rows - 3) + 3;
    cells[1][j].val = 32; // ' '，造新流用的哨兵
    updates[j] = rnd(random, 3) + 1;
  }
  return { rows, cols, cells, length, spaces, updates, count: 0, pause: false, opts, randmin, highnum };
}

/** 按一个键。返回 null 表示退出 */
export function matrixKey(m: Matrix, key: string, ctrl = false): Matrix | null {
  if (m.opts.screensaver) return null; // 屏保模式：任意键退出
  if (key === "q" || (ctrl && key === "c")) return null;
  const o = { ...m.opts };
  if (key === "a") o.asynch = !o.asynch;
  else if (key === "b") o.bold = 1;
  else if (key === "B") o.bold = 2;
  else if (key === "n") o.bold = 0;
  else if (/^[0-9]$/.test(key)) o.update = Number(key);
  else if ("!@#$%^&".includes(key) && key.length === 1)
    [o.color, o.rainbow] = [{ "!": "red", "@": "green", "#": "yellow", $: "blue", "%": "magenta", "^": "cyan", "&": "white" }[key]!, false];
  else if (key === "r") o.rainbow = true;
  else if (key === "m") o.lambda = !o.lambda;
  else if (key === "p" || key === "P") return { ...m, opts: o, pause: !m.pause };
  return { ...m, opts: o };
}

/** 一帧。就地改格子，返回一个新外壳让 React 知道要重画 */
export function matrixStep(m: Matrix, random: () => number = Math.random): Matrix {
  const { rows: LINES, cols: COLS, cells: mx, length, spaces, updates } = m;
  const randnum = m.highnum - m.randmin;
  const pick = () => rnd(random, randnum) + m.randmin;
  const count = m.count >= 4 ? 1 : m.count + 1;
  const blank = (v: number) => v === 32 || v === -1;

  for (let j = 0; j < COLS; j += 2) {
    if (!((count > updates[j] || !m.opts.asynch) && !m.pause)) continue;
    if (mx[0][j].val === -1 && mx[1][j].val === 32 && spaces[j] > 0) {
      spaces[j]--;
    } else if (mx[0][j].val === -1 && mx[1][j].val === 32) {
      length[j] = rnd(random, LINES - 3) + 3;
      mx[0][j].val = pick();
      spaces[j] = rnd(random, LINES) + 1;
    }
    let i = 0;
    let first = false;
    while (i <= LINES) {
      while (i <= LINES && blank(mx[i][j].val)) i++;
      if (i > LINES) break;
      const z = i;
      let y = 0;
      while (i <= LINES && !blank(mx[i][j].val)) {
        mx[i][j].head = false;
        i++;
        y++;
      }
      if (i > LINES) {
        mx[z][j].val = 32;
        continue;
      }
      mx[i][j].val = pick();
      mx[i][j].head = true;
      if (y > length[j] || first) {
        mx[z][j].val = 32;
        mx[0][j].val = -1;
      }
      first = true;
      i++;
    }
  }
  return { ...m, count };
}

/** 一段同样式的连续字符 */
export type Run = { text: string; color: string; bold: boolean };

const RAINBOW = ["green", "blue", "black", "yellow", "cyan", "magenta"];

/** 第 1..LINES 行（新式滚动不画第 0 行）。相邻同样式的字符并成一段，少一些 DOM */
export function matrixView(m: Matrix, random: () => number = Math.random): Run[][] {
  const out: Run[][] = [];
  const { bold, lambda, rainbow, color } = m.opts;
  for (let i = 1; i <= m.rows; i++) {
    const runs: Run[] = [];
    const push = (text: string, c: string, b: boolean) => {
      const last = runs[runs.length - 1];
      if (last && last.color === c && last.bold === b) last.text += text;
      else runs.push({ text, color: c, bold: b });
    };
    for (let j = 0; j < m.cols; j++) {
      const { val, head } = m.cells[i][j];
      // 奇数列从来不画，原版每两列取一列。-c 的日文是全角字，自己就占了这一格
      if (j % 2 === 1) {
        if (!m.opts.classic) push(" ", "none", false);
        continue;
      }
      if (head && !rainbow) {
        push(val === 0 ? "&" : String.fromCodePoint(val), "white", bold !== 0);
        continue;
      }
      const c = rainbow ? RAINBOW[rnd(random, 6)] : color;
      const b = bold === 2 || (bold === 1 && val % 2 === 0);
      const ch = val === -1 || val === 32 ? " " : lambda ? "λ" : String.fromCodePoint(val);
      push(ch, ch === " " ? "none" : c, ch === " " ? false : b);
    }
    out.push(runs);
  }
  return out;
}

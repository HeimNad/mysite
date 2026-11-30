// SPDX-License-Identifier: BSD-3-Clause
//
// 这个文件移植自 lolcat 100.0.1 的 lib/lolcat/lol.rb 和 cat.rb，按原程序的 BSD 许可发布。
// 下面是原文的版权声明和条款，照许可要求原样保留：
//
// Copyright (c) 2016, moe@busyloop.net
// All rights reserved.
//
// Redistribution and use in source and binary forms, with or without
// modification, are permitted provided that the following conditions are met:
//     * Redistributions of source code must retain the above copyright
//       notice, this list of conditions and the following disclaimer.
//     * Redistributions in binary form must reproduce the above copyright
//       notice, this list of conditions and the following disclaimer in the
//       documentation and/or other materials provided with the distribution.
//     * Neither the name of the lolcat nor the
//       names of its contributors may be used to endorse or promote products
//       derived from this software without specific prior written permission.
//
// THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
// ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
// WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
// DISCLAIMED. IN NO EVENT SHALL <COPYRIGHT HOLDER> BE LIABLE FOR ANY
// DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
// (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
// LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND
// ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
// (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
// SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
//
// lolcat 包（100.0.1，Ruby 写的）。照 lib/lolcat/lol.rb 和 cat.rb 移植：
//
// - 每个字符的颜色 = 三条错开 120° 的正弦波，相位是 os + 列号 / spread
// - 每读一行 os 加 1，所以下一行的彩虹往右错一点
// - 种子默认随机（0..255），-S 指定
// - 输出不是终端时（接了管道）原样复制，不上色 —— 原版判断的是 $stdout.tty?
// - 颜色模式看 COLORTERM。Ubuntu 默认的终端设了 truecolor，所以这里直接用 24 位色
//
// -a 的动画：每一行先原地刷 duration 帧（每帧 os 加 spread），刷完才出下一行

export type LolOpts = {
  spread: number;
  freq: number;
  seed: number;
  animate: boolean;
  duration: number;
  speed: number;
  invert: boolean;
  force: boolean;
};

export const VERSION = "lolcat 100.0.1 (c)2011 moe@busyloop.net";

// 帮助页是 optimist 3.0.0（noble 的 ruby-optimist）的 educate 排出来的：
// 左列按最长的 "-d, --duration=<i>" 补到 18 个字符，再空 4 格；有默认值的追加 "(default: …)"，
// 开关类选项默认是 false，所以不写。banner 经过 Ruby 的 split("\n")，末尾的空行会被丢掉
const HELP = `
Usage: lolcat [OPTION]... [FILE]...

Concatenate FILE(s), or standard input, to standard output.
With no FILE, or when FILE is -, read standard input.

  -p, --spread=<f>      Rainbow spread (default: 3.0)
  -F, --freq=<f>        Rainbow frequency (default: 0.1)
  -S, --seed=<i>        Rainbow seed, 0 = random (default: 0)
  -a, --animate         Enable psychedelics
  -d, --duration=<i>    Animation duration (default: 12)
  -s, --speed=<f>       Animation speed (default: 20.0)
  -i, --invert          Invert fg and bg
  -t, --truecolor       24-bit (truecolor)
  -f, --force           Force color even when stdout is not a tty
  -v, --version         Print version and exit
  -h, --help            Show this message

Examples:
  lolcat f - g      Output f's contents, then stdin, then g's contents.
  lolcat            Copy standard input to standard output.
  fortune | lolcat  Display a rainbow cookie.

Report lolcat bugs to <https://github.com/busyloop/lolcat/issues>
lolcat home page: <https://github.com/busyloop/lolcat/>
Report lolcat translation bugs to <http://speaklolcat.com/>
`;

/** 原版的 "#%02X%02X%02X" 吃的是浮点数，Ruby 会截掉小数 */
export function rainbow(freq: number, i: number): string {
  const c = (phase: number) =>
    Math.trunc(Math.sin(freq * i + phase) * 127 + 128).toString(16).toUpperCase().padStart(2, "0");
  return `#${c(0)}${c((2 * Math.PI) / 3)}${c((4 * Math.PI) / 3)}`;
}

/** 解析结果：要么是选项和文件，要么直接给一段输出（-v），要么是要上色的帮助页（-h） */
export type Parsed =
  | { kind: "run"; opts: LolOpts; files: string[] }
  | { kind: "text"; text: string }
  | { kind: "help"; text: string; opts: LolOpts };

const LONG: Record<string, string> = {
  spread: "p", freq: "F", seed: "S", animate: "a", duration: "d", speed: "s",
  invert: "i", truecolor: "t", force: "f", version: "v", help: "h",
};

export function parseLolcat(args: string[], random: () => number = Math.random): Parsed {
  const o: LolOpts = { spread: 3, freq: 0.1, seed: 0, animate: false, duration: 12, speed: 20, invert: false, force: false };
  const files: string[] = [];
  const num = (flag: string, v: string | undefined) => {
    const n = Number(v);
    if (v === undefined || !Number.isFinite(n)) throw new Error(`Error: option '-${flag}' needs a parameter.\nTry --help for help.`);
    return n;
  };
  for (let i = 0; i < args.length; i++) {
    let a = args[i];
    if (a === "-" || !a.startsWith("-")) {
      files.push(a);
      continue;
    }
    let inline: string | undefined;
    if (a.startsWith("--")) {
      const [name, v] = a.slice(2).split("=", 2);
      if (!Object.hasOwn(LONG, name)) throw new Error(`Error: unknown argument '--${name}'.\nTry --help for help.`);
      a = "-" + LONG[name];
      inline = v;
    }
    for (let j = 1; j < a.length; j++) {
      const f = a[j];
      if ("pFSds".includes(f)) {
        const v = inline ?? (a.slice(j + 1) || args[++i]);
        const n = num(f, v);
        if (f === "p") o.spread = n;
        else if (f === "F") o.freq = n;
        else if (f === "S") o.seed = n;
        else if (f === "d") o.duration = n;
        else o.speed = n;
        break;
      }
      if (f === "a") o.animate = true;
      else if (f === "i") o.invert = true;
      else if (f === "t") void 0; // 本来就是 24 位色
      else if (f === "f") o.force = true;
      else if (f === "v") return { kind: "text", text: VERSION };
      else if (f === "h")
        // 原版把帮助页也过一遍 lolcat，用的是另一套参数：spread 8、freq 0.3、种子是 0..8192 的小数
        return { kind: "help", text: HELP, opts: { ...o, spread: 8, freq: 0.3, seed: random() * 8192 } };
      else throw new Error(`Error: unknown argument '-${f}'.\nTry --help for help.`);
    }
  }
  if (o.spread < 0.1) throw new Error("Error: argument --spread must be >= 0.1.\nTry --help for help.");
  if (o.duration < 0.1) throw new Error("Error: argument --duration must be >= 0.1.\nTry --help for help.");
  if (o.speed < 0.1) throw new Error("Error: argument --speed must be >= 0.1.\nTry --help for help.");
  return { kind: "run", opts: o, files };
}

/** 一行文字和它每一帧的颜色。不开动画时只有一帧 */
export type Painted = { lines: string[]; frames: string[][][] };

/**
 * os 是起始种子（help 时可以是小数）。返回每一行的字符（tab 已经换成 8 个空格）
 * 和每一帧每个字符的颜色
 */
export function paint(text: string, o: LolOpts, os: number): Painted {
  const lines: string[] = [];
  const frames: string[][][] = [];
  const src = text.replace(/\n$/, "").split("\n");
  for (const raw of src) {
    os += 1;
    const chars = [...raw.replaceAll("\t", "        ")];
    lines.push(chars.join(""));
    const colorsAt = (base: number) => chars.map((_, i) => rainbow(o.freq, base + i / o.spread));
    if (o.animate && chars.length) {
      const f: string[][] = [];
      for (let k = 1; k <= Math.floor(o.duration); k++) f.push(colorsAt(os + k * o.spread));
      frames.push(f);
    } else frames.push([colorsAt(os)]);
  }
  return { lines, frames };
}

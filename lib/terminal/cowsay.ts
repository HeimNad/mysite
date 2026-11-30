// SPDX-License-Identifier: Artistic-1.0-Perl
// SPDX-FileCopyrightText: 1999-2000 Tony Monroe
//
// 这个文件移植自 cowsay 3.03 的 Perl 脚本。cowsay 可以按 Artistic License 或 GPL 发布，
// 这里选 Artistic，全文见 LICENSES/Artistic-1.0-Perl.txt。仓库里其余代码的 MIT 许可不适用于这个文件。
//
// cowsay 包（Debian 3.03+dfsg2-8）。原版是一个 Perl 脚本，这里逐段移植：
//
// 1. 文字用 Text::Wrap 的 fill 折到 40 列：段落按"换行后跟空白"切开，段内空白压成一个，
//    每行最多 39 个字符，单词比这还长就硬切
// 2. 气泡按显示宽度补齐（中文算 2 格），但折行数的是字符 —— 原版就是这样混着用的
// 3. 牛是 .cow 文件里一段 Perl heredoc，要按双引号字符串的规则插值。原版直接 do 那个文件，
//    所以 Perl 的怪癖全部照搬：@9 会被当成空数组吞掉，行尾的 $ 会连着下一行开头的 . 被读成
//    特殊变量 $.。calvin 那头牛因此本来就少了一行，真 cowsay 也是这样

import { displayWidth } from "./text.ts";
import { COWS } from "./cows.ts";

const COWPATH = "/usr/share/cowsay/cows";
const USAGE = (prog: string) =>
  `cow{say,think} version 3.03, (c) 1999 Tony Monroe\nUsage: ${prog} [-bdgpstwy] [-h] [-e eyes] [-f cowfile] \n          [-l] [-n] [-T tongue] [-W wrapcolumn] [message]`;

/** 双引号 heredoc 的插值。只认 cows 里真出现过的写法 */
function interpolate(body: string, vars: Record<string, string>): string {
  let out = "";
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === "\\") {
      const n = body[++i];
      out += n === "n" ? "\n" : n === "t" ? "\t" : (n ?? "");
    } else if (c === "$") {
      // Perl 允许 $ 和变量名之间有空白（包括换行）
      const m = /^\s*(?:\{(\w+)\}|([A-Za-z_]\w*|\d+)|([^\w\s]))/.exec(body.slice(i + 1));
      if (!m) out += "$";
      else {
        out += vars[m[1] ?? m[2] ?? m[3]] ?? "";
        i += m[0].length;
      }
    } else if (c === "@" && /^[\w{$]/.test(body.slice(i + 1, i + 2))) {
      // @foo 是数组插值，没定义就是空
      const m = /^(?:\{\w+\}|\w+)/.exec(body.slice(i + 1));
      i += m ? m[0].length : 0;
    } else out += c;
  }
  return out;
}

/** 按 Perl split 的规则：丢掉末尾的空字段 */
function perlSplit(s: string, sep: string | RegExp): string[] {
  const parts = s.split(sep);
  while (parts.length && parts[parts.length - 1] === "") parts.pop();
  return parts;
}

/** Text::Tabs 的 expand：tab 展开到 8 的倍数 */
function expand(line: string): string {
  let out = "";
  for (const ch of line) out += ch === "\t" ? " ".repeat(8 - (out.length % 8)) : ch;
  return out;
}

/** Text::Wrap::wrap，ip 和 xp 都是空串的情形 */
function wrap(text: string, columns: number): string {
  const t = expand(text);
  const ll = Math.max(0, columns - 1);
  const fit = new RegExp(`((?:(?!\\n).){0,${ll}})(\\s|\\n+|$)`, "uy");
  const hard = new RegExp(`((?:(?!\\n).){${ll}})`, "uy");
  const tail = /\s*$/y;
  let r = "";
  let nl = "";
  let remainder = "";
  let pos = 0;
  for (;;) {
    tail.lastIndex = pos;
    const end = tail.exec(t);
    if (end && end.index + end[0].length === t.length) break;
    fit.lastIndex = pos;
    let m = fit.exec(t);
    if (m) {
      r += nl + m[1];
      remainder = m[2];
      pos = fit.lastIndex;
    } else {
      hard.lastIndex = pos;
      m = hard.exec(t);
      if (!m) break;
      r += nl + m[1];
      remainder = "\n";
      pos = hard.lastIndex;
    }
    nl = "\n";
  }
  r += remainder;
  if (pos !== t.length) r += t.slice(pos);
  return r;
}

/** Text::Wrap::fill("", "", ...)：分段，段内压空白，各自 wrap，段间空一行 */
function fill(lines: string[], columns: number): string {
  return perlSplit(lines.join("\n"), /\n\s+/)
    .map((p) => wrap(p.replace(/\s+/g, " "), columns))
    .join("\n\n");
}

/** cowsay -l：76 列折行（-l 在设置 -W 之前就处理了，所以用的是 Text::Wrap 的默认值） */
function listCows(): string {
  const names = Object.keys(COWS).sort();
  return `Cow files in ${COWPATH}:\n${wrap(names.join(" ") + " ", 76)}`;
}

type Opts = { [k: string]: string | boolean | undefined };

/** getopts('bde:f:ghlLnNpstT:wW:y')：-dn 这种可以连写，-e xx 和 -exx 都行 */
function getopts(args: string[], prog: string): { o: Opts; rest: string[] } {
  const o: Opts = {};
  let i = 0;
  for (; i < args.length; i++) {
    const a = args[i];
    if (a === "--") {
      i++;
      break;
    }
    if (!a.startsWith("-") || a === "-") break;
    for (let j = 1; j < a.length; j++) {
      const f = a[j];
      if ("efTW".includes(f)) {
        const v = a.slice(j + 1) || args[++i];
        if (v === undefined) throw new Error(`Option ${f} requires an argument\n${USAGE(prog)}`);
        o[f] = v;
        break;
      }
      if (!"bdghlLnNpstwy".includes(f)) throw new Error(`Unknown option: ${f}\n${USAGE(prog)}`);
      o[f] = true;
    }
  }
  return { o, rest: args.slice(i) };
}

/** think 为 true 时是 cowthink：气泡用圆括号，牛头上冒的是 o */
export function cowsay(args: string[], stdin: string | null, think = false): string {
  const prog = think ? "cowthink" : "cowsay";
  const { o, rest } = getopts(args, prog);
  if (o.h) throw new Error(USAGE(prog));
  if (o.l) return listCows();

  let message: string[];
  // unless ($ARGV[0])：没有参数就读标准输入
  if (!rest[0]) message = stdin === null ? [] : perlSplit(stdin.replace(/\n$/, ""), "\n");
  else {
    if (o.n) throw new Error(USAGE(prog));
    message = [rest.join(" ")];
  }
  const width = Number(o.W ?? 40);
  message = o.n ? message.map(expand) : perlSplit(fill(message, width), "\n");

  // 气泡
  const max = Math.max(0, ...message.map((l) => displayWidth(l.replace(/\x1b\[\d+(?:;\d+)*m/g, ""))));
  const col = (s = "") => s + " ".repeat(Math.max(0, max - displayWidth(s)));
  const row = (l: string, s: string, r: string) => `${l} ${col(s)} ${r}`;
  const thoughts = think ? "o" : "\\";
  const [ul, ur, dl, dr, ml, mr] = think
    ? ["(", ")", "(", ")", "(", ")"]
    : message.length < 2
      ? ["<", ">", "", "", "", ""]
      : ["/", "\\", "\\", "/", "|", "|"];
  const balloon = [" " + "_".repeat(max + 2), row(ul, message[0], ur)];
  if (message.length >= 2) {
    for (const l of message.slice(1, -1)) balloon.push(row(ml, l, mr));
    balloon.push(row(dl, message[message.length - 1], dr));
  }
  balloon.push(" " + "-".repeat(max + 2));

  // 脸：后面的选项盖掉前面的，和原版的 if 顺序一致
  let eyes = String(o.e ?? "oo").slice(0, 2);
  let tongue = String(o.T ?? "  ").slice(0, 2);
  if (o.b) eyes = "==";
  if (o.d) [eyes, tongue] = ["xx", "U "];
  if (o.g) eyes = "$$";
  if (o.p) eyes = "@@";
  if (o.s) [eyes, tongue] = ["**", "U "];
  if (o.t) eyes = "--";
  if (o.w) eyes = "OO";
  if (o.y) eyes = "..";

  const f = String(o.f ?? "default.cow");
  // 带 / 的是路径。这台机器上找不到那个文件，原版的 do 会悄悄失败，只剩气泡
  if (f.includes("/")) return balloon.join("\n");
  const name = f.replace(/\.cow$/, "");
  if (!Object.hasOwn(COWS, name)) throw new Error(`${prog}: Could not find ${f} cowfile!`);
  // three-eyes.cow 插值之前先跑两行 Perl：$extra = chop($eyes); $eyes .= ($extra x 2);
  if (name === "three-eyes") eyes = eyes.slice(0, -1) + eyes.slice(-1).repeat(2);
  const cow = interpolate(COWS[name], { thoughts, eyes, tongue });
  return balloon.join("\n") + "\n" + cow.replace(/\n$/, "");
}

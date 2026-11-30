// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 1997-1999 Jason Gunthorpe and the APT authors
// SPDX-FileCopyrightText: Fernando Ribeiro, Robert Millan, Christopher Allan Webber (the cows)
//
// 这个文件移植自 apt 2.7.14 的 apt-private/private-moo.cc，所以和 apt 一样按 GPL 第 2 版或更高版本发布，
// 全文见 LICENSES/GPL-2.0-or-later.txt。仓库里其余代码的 MIT 许可不适用于这个文件。
//
// apt moo。照 apt 2.7.14（Ubuntu noble）的 apt-private/private-moo.cc 逐行移植。
//
// 多敲几个 moo 换一头牛：apt moo 是第 1 头，apt moo moo 第 2 头，apt moo moo moo 第 3 头，
// 再多就按当前秒数随机。4 月 1 日不管敲几个都是愚人节那头。
// 牛说的话看日期：圣诞节、Debian 生日（8 月 16 日）、11 月 7 日、2 月 18 日各有一句。
// 这些字符串源码里没有 _()，所以中文环境下也是英文。
// 2.7.14 只有设了 APT::Moo::Color 才上色，默认不设，所以这里是黑白的那版。

function mooLine(now: Date, quiet: boolean): string {
  const m = now.getMonth();
  const d = now.getDate();
  const text =
    m === 11 && d === 25 ? "Happy package management day!"
    : m === 7 && d === 16 ? "Three moos for Debian!"
    : m === 10 && d === 7 ? "Whoever needs milk, bows to the animal."
    : m === 1 && d === 18 ? "It's a Bird ... It's a Plane ... It's Super Cow!"
    : "Have you mooed today?";
  return quiet ? `${text}\n` : `..."${text}"...\n`;
}

const sp = (n: number, ch = " ") => ch.repeat(Math.max(0, n));

function moo1(line: string): string {
  // our trustworthy super cow since 2001
  const pad = sp(Math.floor(line.length / 4));
  return [
    "         (__) ",
    "         (oo) ",
    "   /------\\/ ",
    "  / |    ||   ",
    " *  /\\---/\\ ",
    "    ~~   ~~   ",
  ].map((l) => pad + l + "\n").join("") + line;
}

function moo2(line: string): string {
  // by Fernando Ribeiro in lp:56125
  const pad = sp(Math.floor(line.length / 4));
  return [
    "         (__)  ",
    " _______~(..)~ ",
    "   ,----\\(oo) ",
    "  /|____|,'    ",
    ' * /"\\ /\\   ',
    "   ~ ~ ~ ~     ",
  ].map((l) => pad + l + "\n").join("") + line;
}

function moo3(line: string): string {
  // by Robert Millan in deb:134156
  const depth = Math.floor(line.length / 16);
  const pad = sp(depth);
  return (
    pad + "                   \\_/ \n" +
    pad + " m00h  (__)       -(_)- \n" +
    pad + "    \\  ~Oo~___     / \\\n" +
    pad + "       (..)  |\\        \n" +
    sp(depth, "_") + "_________|_|_|__________" + sp(line.length - (depth + 27), "_") + "\n" +
    line
  );
}

const APRIL =
  "               _     _\n" +
  "              (_\\___( \\,\n" +
  "                )___   _  Have you smashed some milk today?\n" +
  "               /( (_)-(_)    /\n" +
  "    ,---------'         \\_\n" +
  "  //(  ',__,'      \\  (' ')\n" +
  " //  )              '----'\n" +
  " '' ; \\     .--.  ,/\n" +
  "    | )',_,'----( ;\n" +
  "    ||| '''     '||\n";

/**
 * moos：moo 后面又跟了几个 moo（不分大小写）。quiet：-q 的级别，到 2 只打那句话。
 * 返回值去掉了末尾的换行，终端会自己换
 */
export function aptMoo(moos: number, quiet: number, now: Date): string {
  const q = quiet >= 2;
  const april = now.getMonth() === 3 && now.getDate() === 1;
  const out = (s: string) => s.replace(/\n$/, "");
  if (april) return out(q ? "Have you smashed some milk today?\n" : APRIL);

  let cow = 1 + moos;
  if (cow > 3) {
    // 源码原话：time is random enough for our purpose
    const t = Math.floor(now.getTime() / 1000);
    cow = now.getSeconds() === 1 ? 1 + (t % 4) : 1 + (t % 3);
  }
  if (cow === 4) return out(q ? "Have you smashed some milk today?\n" : APRIL);
  const line = mooLine(now, q);
  if (q) return out(line);
  return out(cow === 2 ? moo2(line) : cow === 3 ? moo3(line) : moo1(line));
}

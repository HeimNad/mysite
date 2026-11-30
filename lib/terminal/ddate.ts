// SPDX-License-Identifier: LicenseRef-Public-Domain
// SPDX-FileCopyrightText: Druel; Lee H:. O:. Smith (Andrew Bulhak); Chaplain Nyan the Wiser (Dan Dart)
//
// 这个文件移植自 ddate 0.2.2 的 ddate.c，原程序声明为公有领域（"This program is in the public domain.
// Distribute freely. Or not."），这个移植也一样。
//
// ddate 包：把公历换成 Discordian 历。apt 装的程序包，装的时候才下载。
//
// 照 ddate 0.2.2 的 ddate.c 逐行移植（Ubuntu noble 的 0.2.2-1build1，Debian 只打了一个
// 段错误的补丁）。Discordian 历一年 5 季，每季 73 天，一周 5 天；
// 闰年多出来的 2 月 29 日叫 St. Tib's Day，不属于任何季，也不算星期几。
// 没有 gettext，所以中文环境下也是英文。
//
// 闰年判断照抄原版：只看能不能被 4 整除，不管整百年。2100 年它会算错，真 ddate 也会

const DAY_LONG = ["Sweetmorn", "Boomtime", "Pungenday", "Prickle-Prickle", "Setting Orange"];
const DAY_SHORT = ["SM", "BT", "PD", "PP", "SO"];
const SEASON_LONG = ["Chaos", "Discord", "Confusion", "Bureaucracy", "The Aftermath"];
const SEASON_SHORT = ["Chs", "Dsc", "Cfn", "Bcy", "Afm"];
const HOLYDAY = [
  ["Mungday", "Chaoflux"],
  ["Mojoday", "Discoflux"],
  ["Syaday", "Confuflux"],
  ["Zaraday", "Bureflux"],
  ["Maladay", "Afflux"],
];
/** %. 随机挑一句。Linux 编译时多一句 Hack Linux，末尾的空串也是原版数组里的 */
const EXCL = [
  "Hail Eris!", "All Hail Discordia!", "Kallisti!", "Fnord.", "Or not.",
  "Wibble.", "Pzat!", "P'tang!", "Frink!",
  "Grudnuk demand sustenance!", "Keep the Lasagna flying!",
  "You are what you see.",
  "Or is it?", "This statement is false.",
  "Lies and slander, sire!", "Hee hee hee!",
  "Hail Eris, Hack Linux!",
  "",
];

const DEFAULT_FMT = "%{%A, %B %d%}, %Y YOLD";
const IMMEDIATE_FMT = "Today is %{%A, the %e day of %B%} in the YOLD %Y%N%nCelebrate %H";

/** day 为 -1 表示 St. Tib's Day */
type DiscTime = { season: number; day: number; yday: number; year: number };

const ending = (i: number) =>
  Math.floor(i / 10) === 1 ? "th" : i % 10 === 1 ? "st" : i % 10 === 2 ? "nd" : i % 10 === 3 ? "rd" : "th";
const leapp = (y: number) => {
  const dy = y + 1166;
  return dy % 4 === 0 && (dy % 100 !== 0 || dy % 400 === 0);
};

function split(dt: DiscTime): DiscTime {
  dt.yday = dt.day;
  while (dt.day >= 73) {
    dt.season++;
    dt.day -= 73;
  }
  return dt;
}

/** 今天：tm_yday 从 0 起 */
function convert(yday: number, gregYear: number): DiscTime {
  const dt = { season: 0, day: yday, yday: 0, year: gregYear + 1166 };
  if (dt.year % 4 === 2) {
    if (dt.day === 59) dt.day = -1;
    else if (dt.day > 59) dt.day -= 1;
  }
  return split(dt);
}

/** 用户给的日月年。超出范围返回 null */
function makeday(month: number, day: number, year: number): DiscTime | null {
  const cal = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (month < 1 || month > 12 || year === 0) return null;
  if (day < 1 || day > cal[month - 1]) {
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    if (!(month === 2 && day === 29 && leap)) return null;
  }
  let past = 0;
  for (let m = 0; m < month - 1; m++) past += cal[m];
  const dt = { season: 0, day: past + day - 1, yday: 0, year: year + 1166 + (year < 0 ? 1 : 0) };
  if (dt.year % 4 === 2 && dt.day === 59 && day === 29) dt.day = -1;
  return split(dt);
}

/** 距离 X-Day（Cfn 40, 9827）还有多少天 */
function xday(yday: number, year: number): number {
  let r = 185 - yday + (yday < 59 && leapp(year) ? 1 : 0);
  while (year < 9827) r += leapp(++year) ? 366 : 365;
  while (year > 9827) r -= leapp(year--) ? 366 : 365;
  return r;
}

export function format(fmt: string, dt: DiscTime, random: () => number = Math.random): string {
  // 先找 St. Tib's Day 要替换掉的那一段：%{ 到 %}，或者第一个到最后一个日期相关的 %
  let tibStart = -1;
  let tibEnd = 0;
  for (let i = 0; i < fmt.length; i++) {
    if (fmt[i] !== "%") continue;
    const c = fmt[i + 1];
    if ("Aade".includes(c) && c !== undefined) {
      if (tibStart > 0) tibEnd = i + 1;
      else tibStart = i;
    } else if (c === "{") tibStart = i;
    else if (c === "}") tibEnd = i + 1;
  }

  let out = "";
  for (let i = 0; i < fmt.length; i++) {
    if (i === tibStart && dt.day === -1) {
      out += "St. Tib's Day";
      i = tibEnd;
      continue;
    }
    if (fmt[i] !== "%") {
      out += fmt[i];
      continue;
    }
    switch (fmt[++i]) {
      case "A": out += DAY_LONG[dt.yday % 5]; break;
      case "a": out += DAY_SHORT[dt.yday % 5]; break;
      case "B": out += SEASON_LONG[dt.season]; break;
      case "b": out += SEASON_SHORT[dt.season]; break;
      case "d": out += String(dt.day + 1); break;
      case "e": out += `${dt.day + 1}${ending(dt.day + 1)}`; break;
      case "H": if (dt.day === 4 || dt.day === 49) out += HOLYDAY[dt.season][dt.day === 49 ? 1 : 0]; break;
      // 不是节日就在这里截断，"Celebrate" 那一行也就不出来了
      case "N": if (dt.day !== 4 && dt.day !== 49) return out; break;
      case "n": out += "\n"; break;
      case "t": out += "\t"; break;
      case "Y": out += String(dt.year); break;
      case ".": out += EXCL[Math.floor(random() * EXCL.length)]; break;
      case "X": out += String(xday(dt.yday, dt.year)); break;
    }
  }
  return out;
}

const USAGE = "usage: ddate [+format] [day month year]";

/**
 * ddate              今天
 * ddate 29 11 2026   某一天（日 月 年）
 * ddate +'%A' ...    自定义格式
 */
export function ddate(args: string[], today: Date, random: () => number = Math.random): string {
  let fmt: string | undefined;
  let i = 0;
  for (; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith("+")) fmt = a.slice(1);
    // -V 打完版本号没有 break，直接落到 usage —— 原版就是这样
    else if (a.startsWith("-")) throw new Error(a[1] === "V" ? `ddate (Stand Alone)\n${USAGE}` : USAGE);
    else break;
  }
  const rest = args.slice(i);
  if (rest.length === 3) {
    // atoi：开头不是数字就是 0
    const [d, m, y] = rest.map((s) => parseInt(s, 10) || 0);
    const dt = makeday(m, d, y);
    // 原版把这句打到 stdout 然后返回 -1
    if (!dt) throw new Error("Invalid date -- out of range");
    return format(fmt ?? DEFAULT_FMT, dt, random);
  }
  if (rest.length) throw new Error(USAGE);
  const start = new Date(today.getFullYear(), 0, 1);
  const yday = Math.round((new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime() - start.getTime()) / 86400000);
  return format(fmt ?? IMMEDIATE_FMT, convert(yday, today.getFullYear()), random);
}

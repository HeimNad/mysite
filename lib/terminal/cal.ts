// ncal 包里的 cal。apt 装的程序包：npm run apt 把它编成独立模块，装的时候才下载。
//
// 输出格式照 Ubuntu 的 ncal 12.1.8，它和 macOS 的 cal 是同一份 FreeBSD 代码，
// 所以格式是在 macOS 上逐字对出来的：
// - 每个月固定 8 行（标题、星期、6 行日期），每行 22 个字符
// - 标题按字符数居中，不按显示宽度 —— 中文月份名因此会偏右一格，真 cal 也是这样
// - 报错是英文的：FreeBSD 的工具没有 gettext 翻译
//
// 1752 年 9 月只有 19 天。英国和它的殖民地在那年从儒略历换成格里高利历，
// 9 月 2 日的第二天是 9 月 14 日。cal 默认就用这个换历日期，所以之前的日子按儒略历算

import type { Lang } from "../site/i18n.ts";

const MONTHS: Record<Lang, string[]> = {
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  // glibc 的 zh_CN 月份全名。cal 用的是 %B，所以是"十一月"不是"11月"
  zh: ["一月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月", "十一月", "十二月"],
};
const WEEKDAYS: Record<Lang, string> = {
  en: "Su Mo Tu We Th Fr Sa",
  zh: "日 一 二 三 四 五 六",
};

const isGregorian = (y: number, m: number, d: number) =>
  y > 1752 || (y === 1752 && (m > 9 || (m === 9 && d > 2)));

/** 儒略日数。换历日期之前按儒略历，之后按格里高利历 */
function jdn(y: number, m: number, d: number): number {
  const a = Math.floor((14 - m) / 12);
  const yy = y + 4800 - a;
  const mm = m + 12 * a - 3;
  const base = d + Math.floor((153 * mm + 2) / 5) + 365 * yy + Math.floor(yy / 4);
  return isGregorian(y, m, d)
    ? base - Math.floor(yy / 100) + Math.floor(yy / 400) - 32045
    : base - 32083;
}

/** 这个月有哪些日子。1752 年 9 月是 1、2、14…30 */
export function monthDays(y: number, m: number): number[] {
  if (y === 1752 && m === 9) return [1, 2, ...Array.from({ length: 17 }, (_, i) => i + 14)];
  const leap = y > 1752 ? (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 : y % 4 === 0;
  const len = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
  return Array.from({ length: len }, (_, i) => i + 1);
}

/** 0 是星期日 */
export const weekday = (y: number, m: number, d: number) => (jdn(y, m, d) + 1) % 7;

/** 按字符数居中到 width，右边补齐。和 FreeBSD cal 的 center() 一样不看显示宽度 */
function center(s: string, width: number): string {
  const n = [...s].length;
  const left = Math.floor((width - n) / 2);
  return " ".repeat(left) + s + " ".repeat(Math.max(0, width - n - left));
}

/** 一个月的 8 行，每行 22 个字符（20 + 两个空格） */
function monthBlock(y: number, m: number, lang: Lang, withYear: boolean): string[] {
  const title = withYear ? `${MONTHS[lang][m - 1]} ${y}` : MONTHS[lang][m - 1];
  const cells: string[] = Array(weekday(y, m, 1)).fill("  ");
  for (const d of monthDays(y, m)) cells.push(String(d).padStart(2));
  const weeks: string[] = [];
  for (let w = 0; w < 6; w++) {
    const row = cells.slice(w * 7, w * 7 + 7);
    while (row.length < 7) row.push("  ");
    weeks.push(row.join(" ") + "  ");
  }
  return [center(title, 20) + "  ", WEEKDAYS[lang] + "  ", ...weeks];
}

export function calMonth(y: number, m: number, lang: Lang): string {
  return monthBlock(y, m, lang, true).join("\n");
}

export function calYear(y: number, lang: Lang): string {
  const out = [" ".repeat(Math.floor((60 - String(y).length) / 2)) + y];
  for (let row = 0; row < 4; row++) {
    const blocks = [1, 2, 3].map((i) => monthBlock(y, row * 3 + i, lang, false));
    for (let line = 0; line < 8; line++) out.push(blocks.map((b) => b[line]).join(""));
    if (row < 3) out.push("");
  }
  return out.join("\n");
}

const NAMES = MONTHS.en.map((n) => n.toLowerCase());

/** 月份可以写数字，也可以写英文名或它的前三个字母 */
function parseMonth(s: string): number | null {
  if (/^\d+$/.test(s)) {
    const n = Number(s);
    return n >= 1 && n <= 12 ? n : null;
  }
  const i = NAMES.findIndex((n) => s.length >= 3 && n.startsWith(s.toLowerCase()));
  return i >= 0 ? i + 1 : null;
}

function parseYear(s: string): number {
  const y = Number(s);
  if (!/^\d+$/.test(s) || y < 1 || y > 9999) throw new Error(`cal: year \`${s}' not in range 1..9999`);
  return y;
}

/**
 * cal                本月
 * cal 2026           全年
 * cal -y [2026]      全年
 * cal 9 1752         某年某月
 */
export function cal(args: string[], today: Date, lang: Lang): string {
  const ops = args.filter((a) => a !== "-y");
  const wholeYear = args.includes("-y");
  if (ops.length > 2) throw new Error("usage: cal [-y] [[month] year]");
  if (ops.length === 2) {
    const m = parseMonth(ops[0]);
    if (m === null) throw new Error(`cal: ${ops[0]} is neither a month number (1..12) nor a name`);
    return calMonth(parseYear(ops[1]), m, lang);
  }
  if (ops.length === 1) return calYear(parseYear(ops[0]), lang);
  return wholeYear
    ? calYear(today.getFullYear(), lang)
    : calMonth(today.getFullYear(), today.getMonth() + 1, lang);
}

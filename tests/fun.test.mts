// rev / tac / seq / shuf / factor。输出格式照 GNU coreutils，
// 报错的中文取自 coreutils 的 zh_CN.po，英文取自源码
import { test } from "node:test";
import assert from "node:assert/strict";
import { execute } from "../lib/terminal/shell.ts";
import { factorize, revText, seqNums, shuffle, tacText } from "../lib/terminal/textutils.ts";
import { calMonth, calYear, monthDays } from "../lib/terminal/cal.ts";
import { ddate } from "../lib/terminal/ddate.ts";
import { aptMoo } from "../lib/terminal/moo.ts";
import { cowsay } from "../lib/terminal/cowsay.ts";
import { cookies, fortune } from "../lib/terminal/fortune.ts";
import { readFile } from "node:fs/promises";
import { paint, rainbow } from "../lib/terminal/lolcat.ts";
import { isStream } from "../lib/terminal/stream.ts";
import { pvLine, sizestr, timer } from "../lib/terminal/pv.ts";
import { matrixKey, matrixStep, matrixView, openMatrix, parseCmatrix, type MatrixOpts } from "../lib/terminal/cmatrix.ts";
import { at, ctxOf, ROOT } from "./fixtures.mts";

const run = (cmd: string, lang: "zh" | "en" = "en") => execute(cmd, ctxOf(ROOT, at(), [], lang));
const out = async (cmd: string) => {
  const r = await run(cmd);
  assert.equal(r.error, undefined, `意外报错: ${r.error}`);
  return r.output as string;
};

test("rev 按码点反转，中文不会被拆成乱码", () => {
  assert.equal(revText("你好 abc\nxy"), "cba 好你\nyx");
});

test("tac 倒序，末尾换行不变成开头的空行", () => {
  assert.equal(tacText("a\nb\nc"), "c\nb\na");
  assert.equal(tacText("a\nb\n"), "b\na\n");
});

test("seq 的三种写法和小数位数", async () => {
  assert.equal(await out("seq 3"), "1\n2\n3");
  assert.equal(await out("seq 2 4"), "2\n3\n4");
  assert.equal(await out("seq 0 0.5 2"), "0.0\n0.5\n1.0\n1.5\n2.0");
  assert.equal(await out("seq 5 -2 1"), "5\n3\n1");
  assert.equal(await out("seq -3 -1"), "-3\n-2\n-1", "负数是操作对象，不是选项");
  assert.equal(await out("seq -w 8 10"), "08\n09\n10");
  assert.equal(await out("seq -s , 1 3"), "1,2,3");
  assert.equal(await out("seq 0 0.1 0.3"), "0.0\n0.1\n0.2\n0.3", "步长累加会漏掉 0.3");
  assert.equal(seqNums([5, 1], 0), "", "首项大于末项时什么都不输出");
});

test("seq 的报错照 coreutils", async () => {
  assert.equal((await run("seq")).error, "seq: missing operand\nTry 'seq --help' for more information.");
  assert.equal((await run("seq x")).error, "seq: invalid floating point argument: ‘x’");
  assert.equal((await run("seq 1 0 5")).error, "seq: invalid Zero increment value: ‘0’");
  assert.equal((await run("seq 1 0 5", "zh")).error, 'seq: 无效的零增量："0"');
});

test("shuf 是同一批行换了顺序，-n 只取几行", async () => {
  const lines = (await out("seq 20 | shuf")).split("\n");
  assert.deepEqual([...lines].sort((a, b) => +a - +b), Array.from({ length: 20 }, (_, i) => String(i + 1)));
  assert.equal((await out("shuf -i 1-6 -n 2")).split("\n").length, 2);
  assert.deepEqual((await out("shuf -e a b c")).split("\n").sort(), ["a", "b", "c"]);
  // 固定随机数时结果确定：Fisher–Yates 每一步都从剩下的里取
  assert.deepEqual(shuffle([1, 2, 3], () => 0), [2, 3, 1]);
  assert.match((await run("shuf -i 6-1")).error!, /invalid input range/);
});

test("factor 的输出格式、大数和报错", async () => {
  assert.equal(await out("factor 12 1001"), "12: 2 2 3\n1001: 7 11 13");
  assert.equal(await out("echo 600851475143 | factor"), "600851475143: 71 839 1471 6857");
  assert.equal(await out("factor 1"), "1:");
  // 2^64 + 1，超出 Number 的精度，得靠 BigInt
  assert.deepEqual(factorize(18446744073709551617n), [274177n, 67280421310721n]);
  // 梅森素数 2^127 - 1：Miller–Rabin 要能直接认出来，别去分解
  assert.deepEqual(factorize(2n ** 127n - 1n), [2n ** 127n - 1n]);
  assert.equal((await run("factor -3")).error, "factor: ‘-3’ is not a valid positive integer");
  assert.equal((await run("factor abc", "zh")).error, 'factor: "abc" 不是有效的正整数');
});

// ---------- cal / ddate（apt 装的程序包）----------
// 下面两段期望值是从 macOS 的 cal 原样抓的：它和 Ubuntu 的 ncal 是同一份 FreeBSD 代码

const SEPT_1752 = [
    "   September 1752     ",
    "Su Mo Tu We Th Fr Sa  ",
    "       1  2 14 15 16  ",
    "17 18 19 20 21 22 23  ",
    "24 25 26 27 28 29 30  ",
    "                      ",
    "                      ",
    "                      ",
  ].join("\n");

test("cal 9 1752 少了 11 天，和真 cal 逐字一致", async () => {
  assert.equal(calMonth(1752, 9, "en"), SEPT_1752);
  assert.deepEqual(monthDays(1752, 9).slice(0, 3), [1, 2, 14]);
  // 1700 年按儒略历是闰年，按格里高利历不是。换历之前的年份得按儒略历算
  assert.equal(monthDays(1700, 2).length, 29);
  assert.equal(monthDays(1900, 2).length, 28);
});

test("cal -y 和真 cal 逐字一致", () => {
  assert.equal(calYear(2026, "en"), [
    "                            2026",
    "      January               February               March          ",
    "Su Mo Tu We Th Fr Sa  Su Mo Tu We Th Fr Sa  Su Mo Tu We Th Fr Sa  ",
    "             1  2  3   1  2  3  4  5  6  7   1  2  3  4  5  6  7  ",
    " 4  5  6  7  8  9 10   8  9 10 11 12 13 14   8  9 10 11 12 13 14  ",
    "11 12 13 14 15 16 17  15 16 17 18 19 20 21  15 16 17 18 19 20 21  ",
    "18 19 20 21 22 23 24  22 23 24 25 26 27 28  22 23 24 25 26 27 28  ",
    "25 26 27 28 29 30 31                        29 30 31              ",
    "                                                                  ",
    "",
    "       April                  May                   June          ",
    "Su Mo Tu We Th Fr Sa  Su Mo Tu We Th Fr Sa  Su Mo Tu We Th Fr Sa  ",
    "          1  2  3  4                  1  2      1  2  3  4  5  6  ",
    " 5  6  7  8  9 10 11   3  4  5  6  7  8  9   7  8  9 10 11 12 13  ",
    "12 13 14 15 16 17 18  10 11 12 13 14 15 16  14 15 16 17 18 19 20  ",
    "19 20 21 22 23 24 25  17 18 19 20 21 22 23  21 22 23 24 25 26 27  ",
    "26 27 28 29 30        24 25 26 27 28 29 30  28 29 30              ",
    "                      31                                          ",
    "",
    "        July                 August              September        ",
    "Su Mo Tu We Th Fr Sa  Su Mo Tu We Th Fr Sa  Su Mo Tu We Th Fr Sa  ",
    "          1  2  3  4                     1         1  2  3  4  5  ",
    " 5  6  7  8  9 10 11   2  3  4  5  6  7  8   6  7  8  9 10 11 12  ",
    "12 13 14 15 16 17 18   9 10 11 12 13 14 15  13 14 15 16 17 18 19  ",
    "19 20 21 22 23 24 25  16 17 18 19 20 21 22  20 21 22 23 24 25 26  ",
    "26 27 28 29 30 31     23 24 25 26 27 28 29  27 28 29 30           ",
    "                      30 31                                       ",
    "",
    "      October               November              December        ",
    "Su Mo Tu We Th Fr Sa  Su Mo Tu We Th Fr Sa  Su Mo Tu We Th Fr Sa  ",
    "             1  2  3   1  2  3  4  5  6  7         1  2  3  4  5  ",
    " 4  5  6  7  8  9 10   8  9 10 11 12 13 14   6  7  8  9 10 11 12  ",
    "11 12 13 14 15 16 17  15 16 17 18 19 20 21  13 14 15 16 17 18 19  ",
    "18 19 20 21 22 23 24  22 23 24 25 26 27 28  20 21 22 23 24 25 26  ",
    "25 26 27 28 29 30 31  29 30                 27 28 29 30 31        ",
    "                                                                  ",
  ].join("\n"));
});

test("cal 的中文月份名是 glibc 的写法，星期一个字", () => {
  const zh = calMonth(2026, 11, "zh").split("\n");
  assert.equal(zh[0].trim(), "十一月 2026");
  assert.equal(zh[1], "日 一 二 三 四 五 六  ");
});

test("cal 要先装 ncal，装了才有", async () => {
  const r = await run("cal");
  assert.equal(r.error, "Command 'cal' not found, but can be installed with:\nsudo apt install ncal");
  const ctx = ctxOf(ROOT, at(), [], "en", new Map([["ncal", "12.1.8"]]));
  assert.equal((await execute("cal 9 1752", ctx)).output, SEPT_1752);
  assert.equal((await execute("cal 13 2026", ctx)).error, "cal: 13 is neither a month number (1..12) nor a name");
  assert.equal((await execute("cal 1 0", ctx)).error, "cal: year `0' not in range 1..9999");
  // 管道：cal 的输出是普通文本
  assert.match((await execute("cal 9 1752 | grep 14", ctx)).output as string, /1  2 14 15 16/);
});

test("ddate 的换算：季、日、星期、节日和 St. Tib's Day", () => {
  const d = (...a: string[]) => ddate(a, new Date(2026, 10, 29));
  // 11 月 29 日是一年里第 333 天：第 5 季第 41 天，332 % 5 = 2 是 Pungenday
  assert.equal(d(), "Today is Pungenday, the 41st day of The Aftermath in the YOLD 3192");
  assert.equal(d("29", "11", "2026"), "Pungenday, The Aftermath 41, 3192 YOLD");
  assert.equal(d("29", "2", "2024"), "St. Tib's Day, 3190 YOLD");
  // St. Tib's Day 不占位置，所以 3 月 1 日永远是 Chaos 60
  assert.equal(d("1", "3", "2024"), "Setting Orange, Chaos 60, 3190 YOLD");
  assert.equal(d("31", "12", "2024"), "Setting Orange, The Aftermath 73, 3190 YOLD");
  // 每季第 5 天是节日，immediate 格式里才会多一行 Celebrate
  assert.equal(
    d("+%{%A, the %e day of %B%} in the YOLD %Y%N%nCelebrate %H", "5", "1", "2026"),
    "Setting Orange, the 5th day of Chaos in the YOLD 3192\nCelebrate Mungday"
  );
  assert.equal(ddate([], new Date(2024, 1, 29)), "Today is St. Tib's Day in the YOLD 3190");
  assert.throws(() => d("30", "2", "2026"), /Invalid date -- out of range/);
  assert.throws(() => d("1", "2"), /usage: ddate \[\+format\] \[day month year\]/);
});

// ---------- apt moo / apt 帮助页 / make / sudo ----------
// 文字全部取自源码：apt 2.7.14 的 private-moo.cc 和 zh_CN.po、make 4.3、sudo 1.9.15

const NORMAL_DAY = new Date(2026, 10, 29, 12, 0, 0);

test("apt moo 每多一个 moo 换一头牛，牛按台词长度往右挪", () => {
  // 台词连同换行 30 个字符，30 / 4 = 7 个空格
  assert.equal(
    aptMoo(0, 0, NORMAL_DAY),
    [
      "                (__) ",
      "                (oo) ",
      "          /------\\/ ",
      "         / |    ||   ",
      "        *  /\\---/\\ ",
      "           ~~   ~~   ",
      '..."Have you mooed today?"...',
    ].join("\n")
  );
  assert.match(aptMoo(1, 0, NORMAL_DAY), /_______~\(\.\.\)~/);
  // 第三头：地面那一行是 1 + 24 + (30 - 28) = 27 个字符
  assert.match(aptMoo(2, 0, NORMAL_DAY), /\n_{10}\|_\|_\|_{12}\n/);
  assert.equal(aptMoo(0, 2, NORMAL_DAY), "Have you mooed today?", "-qq 只说那句话");
});

test("apt moo 的台词看日期，4 月 1 日换成另一头", () => {
  assert.match(aptMoo(0, 0, new Date(2026, 11, 25)), /Happy package management day!/);
  assert.match(aptMoo(0, 0, new Date(2026, 7, 16)), /Three moos for Debian!/);
  assert.match(aptMoo(0, 0, new Date(2026, 1, 18)), /It's Super Cow!/);
  assert.match(aptMoo(5, 0, new Date(2026, 3, 1)), /Have you smashed some milk today\?/);
});

test("apt 不带命令是帮助页，最后一行是超级牛力", async () => {
  const help = (await out("apt")).split("\n");
  assert.equal(help[0], "apt 2.7.14 (all)");
  assert.equal(help.at(-1), " ".repeat(40) + "This APT has Super Cow Powers.");
  assert.equal(await out("apt help"), help.join("\n"));
  assert.equal(await out("apt -v"), "apt 2.7.14 (all)");
  // setw 数字节：中文那行 29 个字节，所以前面是 41 个空格，比英文多一格
  const zh = ((await run("apt", "zh")).output as string).split("\n");
  assert.equal(zh.at(-1), " ".repeat(41) + "本 APT 具有超级牛力。");
  assert.ok(zh.includes("  autoremove - 卸载所有自动安装且不再使用的软件包"), "要用 2.7.14 的译文，不是 main 分支的");
});

test("make 要先装；装了之后 make love 没有规则", async () => {
  assert.equal(
    (await run("make love")).error,
    "Command 'make' not found, but can be installed with:\nsudo apt install make"
  );
  const ctx = (lang: "zh" | "en") => ctxOf(ROOT, at(), [], lang, new Map([["make", "4.3-4.1build2"]]));
  assert.equal((await execute("make love", ctx("en"))).error, "make: *** No rule to make target 'love'.  Stop.");
  assert.equal((await execute("make", ctx("en"))).error, "make: *** No targets specified and no makefile found.  Stop.");
  assert.equal((await execute("make love", ctx("zh"))).error, "make: *** 没有规则可制作目标“love”。 停止。");
});

test("sudo 的拒绝照 1.9.15：没有\"此事将被报告\"", async () => {
  assert.equal((await run("sudo ls")).error, "heimnad is not in the sudoers file.");
  assert.equal((await run("sudo ls", "zh")).error, "heimnad 未出现在 sudoers 文件中。");
});

// ---------- cowsay / fortune ----------

const withPkg = (name: string, body: string, lang: "zh" | "en" = "en") =>
  ctxOf(ROOT, at(), [], lang, new Map([[name, body]]));

test("cowsay 的默认牛和真 cowsay 一模一样", () => {
  assert.equal(
    cowsay(["hello"], null),
    [
      " _______",
      "< hello >",
      " -------",
      "        \\   ^__^",
      "         \\  (oo)\\_______",
      "            (__)\\       )\\/\\",
      "                ||----w |",
      "                ||     ||",
    ].join("\n")
  );
});

test("cowsay 多行用 / | \\ 框，折到 39 个字符，按显示宽度补齐", () => {
  const out = cowsay(["The quick brown fox jumps over the lazy dog and keeps on running"], null).split("\n");
  // 前一行正好 39 个字符，放得下
  assert.equal(out[1], "/ The quick brown fox jumps over the lazy \\");
  assert.equal(out[2], "\\ dog and keeps on running                /");
  // 中文一个字占两格：气泡宽度按显示宽度算
  assert.equal(cowsay(["你好"], null).split("\n").slice(0, 3).join("\n"), " ______\n< 你好 >\n ------");
});

test("cowthink 用圆括号，牛头上冒 o", () => {
  const out = cowsay(["hmm"], null, true).split("\n");
  assert.equal(out[1], "( hmm )");
  assert.equal(out[3], "        o   ^__^");
});

test("cowsay 的选项：-d 死掉，-e 自定眼睛，-f 换动物，-l 列出 47 头", () => {
  assert.match(cowsay(["-d", "x"], null), /\(xx\)\\_______\n {12}\(__\)\\ {7}\)\\\/\\\n {13}U /);
  assert.match(cowsay(["-e", "^^", "x"], null), /\(\^\^\)/);
  assert.match(cowsay(["-f", "tux", "x"], null), /\|o_o \|/);
  const list = cowsay(["-l"], null).split("\n");
  assert.equal(list[0], "Cow files in /usr/share/cowsay/cows:");
  assert.equal(list.slice(1).join(" ").trim().split(/\s+/).length, 47);
  assert.throws(() => cowsay(["-f", "nope", "x"], null), /cowsay: Could not find nope cowfile!/);
});

test("cowsay 的牛是 Perl heredoc：three-eyes 先跑两行代码，calvin 被 $. 吞掉一行", () => {
  // $extra = chop($eyes); $eyes .= ($extra x 2);  于是 oo 变成 ooo
  assert.match(cowsay(["-f", "three-eyes", "x"], null), /\(ooo\)/);
  // 原文是 "@9@mmBmmmmmQM$" 换行再 "..MMMMMMMMMMMQzna,"：@ 开头的被当成空数组，
  // 行尾的 $ 越过换行和空格把下一行的第一个 . 读成了特殊变量 $.
  const calvin = cowsay(["-f", "calvin", "x"], null);
  assert.ok(calvin.includes("\n             .MMMMMMMMMMMQzna,\n"));
  assert.ok(!calvin.includes("@9"));
});

test("cowsay 要先装，装了能接管道", async () => {
  assert.match((await run("cowsay hi")).error!, /sudo apt install cowsay/);
  const ctx = withPkg("cowsay", "3.03+dfsg2-8");
  assert.match((await execute("whoami | cowsay", ctx)).output as string, /< heimnad >/);
  assert.match((await execute("cowthink -y hi", ctx)).output as string, /\(\.\.\)/);
});

const FILES = { fortunes: "one\n%\ntwo two\n%\n", riddles: "Q: why?\nA: because\n%\n" };

test("fortune 按条数加权挑文件，-c 说出处，-f 列出概率", () => {
  // random 依次返回 0（挑第一个文件）和 0.99（挑最后一条）
  const seq = (...xs: number[]) => () => xs.shift()!;
  assert.equal(fortune([], FILES, seq(0, 0.99)), "two two");
  assert.equal(fortune(["-c"], FILES, seq(0.99, 0)), "(riddles)\n%\nQ: why?\nA: because");
  assert.equal(fortune(["-f"], FILES), "100.00% /usr/share/games/fortunes\n    66.67% fortunes\n    33.33% riddles");
  // 长度按字节算，连末尾的换行：one 是 4
  assert.equal(fortune(["-s", "-n", "4"], FILES, seq(0, 0)), "one", "-n 4 时只有 one 够短");
  assert.throws(() => fortune(["-s", "-n", "1"], FILES), /No fortunes found/);
});

test("fortune 用的是真实的 fortunes-min 数据", async () => {
  const data = await readFile("public/apt/pool/universe/f/fortune-mod/fortunes-min_1.99.1-7.3build1.json", "utf8");
  const files = JSON.parse(data) as Record<string, string>;
  assert.deepEqual(Object.keys(files).sort(), ["fortunes", "literature", "riddles"]);
  assert.deepEqual([cookies(files.fortunes).length, cookies(files.literature).length, cookies(files.riddles).length], [431, 262, 128]);
  const ctx = withPkg("fortune-mod", data);
  const out = (await execute("fortune -c | head -n 1", ctx)).output as string;
  assert.match(out, /^\((fortunes|literature|riddles)\)$/);
  assert.match((await execute("fortune | cowsay", { ...ctx, pkgs: new Map([...ctx.pkgs, ["cowsay", "x"]]) })).output as string, /\^__\^/);
});

// ---------- lolcat / cmatrix ----------

test("lolcat 的颜色是三条错开 120° 的正弦波，小数截掉", () => {
  // i = 0：sin(0)=0 → 128；sin(2π/3)≈0.866 → 237.98 截成 237；sin(4π/3)≈-0.866 → 18.0 截成 18
  assert.equal(rainbow(0.1, 0), "#80ED12");
  const p = paint("ab\nc", { spread: 3, freq: 0.1, seed: 0, animate: false, duration: 12, speed: 20, invert: false, force: false }, 10);
  assert.deepEqual(p.lines, ["ab", "c"]);
  // 每读一行 os 加 1：第一行从 11 起，第二行从 12 起；同一行里每个字往后挪 1/spread
  assert.deepEqual(p.frames[0][0], [rainbow(0.1, 11), rainbow(0.1, 11 + 1 / 3)]);
  assert.deepEqual(p.frames[1][0], [rainbow(0.1, 12)]);
});

test("lolcat -a 每行刷 duration 帧，tab 换成 8 个空格", () => {
  const o = { spread: 3, freq: 0.1, seed: 0, animate: true, duration: 4, speed: 20, invert: false, force: false };
  const p = paint("x\ty", o, 0);
  assert.equal(p.lines[0], "x        y");
  assert.equal(p.frames[0].length, 4);
  // 第 k 帧的相位多加 k 个 spread
  assert.equal(p.frames[0][3][0], rainbow(0.1, 1 + 4 * 3));
});

test("lolcat 接在管道中间不上色，最后一环才出彩虹", async () => {
  const ctx = ctxOf(ROOT, at(), [], "en", new Map([["lolcat", "100.0.1-3"]]));
  assert.equal((await execute("echo hi | lolcat | cat", ctx)).output, "hi");
  const v = (await execute("echo hi | lolcat", ctx)).output as { render: string; lines: string[] };
  assert.equal(v.render, "lolcat");
  assert.deepEqual(v.lines, ["hi"]);
  assert.equal((await execute("lolcat -v", ctx)).output, "lolcat 100.0.1 (c)2011 moe@busyloop.net");
  assert.match((await execute("lolcat -x", ctx)).error!, /^Error: unknown argument '-x'\.\nTry --help for help\.$/);
  // 帮助页也是一段彩虹，左列按 optimist 的算法补齐
  const help = (await execute("lolcat -h", ctx)).output as { lines: string[] };
  assert.ok(help.lines.includes("  -d, --duration=<i>    Animation duration (default: 12)"));
  assert.ok(help.lines.includes("  -a, --animate         Enable psychedelics"));
});

test("cmatrix 的参数、按键和每一帧", async () => {
  assert.match((parseCmatrix(["-V"]) as { text: string }).text, /CMatrix version 2\.0 \(compiled 11:42:14, Sep  8 2023\)/);
  assert.match((parseCmatrix(["-h"]) as { text: string }).text, /^ Usage: cmatrix -\[abBcfhlsmVx\]/);
  assert.throws(() => parseCmatrix(["-C", "pink"]), /Invalid color selection/);
  const { opts } = parseCmatrix(["-B", "-u", "2", "-C", "red"]) as { opts: MatrixOpts };
  assert.deepEqual([opts.bold, opts.update, opts.color], [2, 2, "red"]);

  // 固定随机数，跑一阵之后：只有偶数列有字，每列最多一个头，头都是白的
  let seed = 1;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let m = openMatrix(20, 30, (parseCmatrix([]) as { opts: MatrixOpts }).opts, random);
  for (let i = 0; i < 60; i++) m = matrixStep(m, random);
  const rows = matrixView(m, random);
  assert.equal(rows.length, 20);
  for (const runs of rows) assert.equal(runs.reduce((n, r) => n + [...r.text].length, 0), 30, "每行正好 30 列");
  assert.ok(rows.some((runs) => runs.some((r) => r.color === "white")), "得有头");
  assert.ok(rows.some((runs) => runs.some((r) => r.color === "green")), "得有拖尾");
  for (let j = 1; j < 30; j += 2) for (let i = 0; i <= 20; i++) assert.equal(m.cells[i][j].val, -1, "奇数列不画");

  assert.equal(matrixKey(m, "q"), null);
  assert.equal(matrixKey(m, "c", true), null, "Ctrl+C 退出");
  assert.equal(matrixKey(m, "7")!.opts.update, 7);
  assert.equal(matrixKey(m, "!")!.opts.color, "red");
  assert.equal(matrixKey({ ...m, opts: { ...m.opts, screensaver: true } }, "x"), null, "-s 任意键退出");
});

test("cmatrix 要先装，装了之后交给整屏", async () => {
  assert.match((await run("cmatrix")).error!, /sudo apt install cmatrix/);
  const matrices: unknown[] = [];
  const ctx = {
    ...ctxOf(ROOT, at(), [], "en", new Map([["cmatrix", "2.0-6"]])),
    matrix: (o: MatrixOpts) => void matrices.push(o),
  };
  assert.equal((await execute("cmatrix -C blue", ctx)).output, undefined);
  assert.equal((matrices[0] as MatrixOpts).color, "blue");
});

// ---------- yes / 流式管道 / 重定向 / pv ----------

test("yes | head：head 拿够就停，yes 跟着结束", async () => {
  assert.equal(await out("yes | head -n 3"), "y\ny\ny");
  assert.equal(await out("yes hello world | head -2"), "hello world\nhello world");
  // 单独跑 yes 交给终端的是一个流，不是字符串
  assert.ok(isStream((await run("yes")).output));
});

test("流式的 seq：十亿个数也能接 head，大的照样能 sort", async () => {
  assert.equal(await out("seq 1000000000 | head -n 3"), "1\n2\n3");
  assert.equal(await out("seq 200000 | tail -n 1"), "200000");
  assert.equal(await out("seq 200000 | wc -l"), "200000", "流式 wc 和整段文本的行数算法一致");
  assert.equal(await out("seq 5 | wc -l"), "     5");
  assert.equal(seqNums([3], 0, { sep: "," }), "1,2,3");
});

test("Ctrl+C 打断跑不完的管道", async () => {
  const ac = new AbortController();
  const ctx = { ...ctxOf(ROOT, at()), signal: ac.signal };
  setTimeout(() => ac.abort(), 30);
  const r = await execute("yes | wc -l", ctx);
  assert.equal(r.interrupted, true);
  assert.equal(r.error, undefined, "^C 不是报错");
});

test("> /dev/null 吞掉输出，别的文件只读", async () => {
  assert.deepEqual(await run("echo hi > /dev/null"), {});
  assert.equal((await run("echo hi > a.txt")).error, "hnsh: a.txt: Read-only file system");
  assert.equal((await run("echo hi >> a.txt", "zh")).error, "hnsh: a.txt: 只读文件系统");
  assert.equal(await out('echo ">"'), ">", "引号里的 > 是普通字符");
  assert.match((await run("echo hi >")).error!, /syntax error near unexpected token `newline'/);
});

test("pv 的数字和状态行照 pv 1.8.5 排", () => {
  assert.equal(sizestr(0, "B"), "0.00  B");
  assert.equal(sizestr(1536, "B"), "1.50KiB");
  assert.equal(sizestr(12 * 1024 ** 3, "B"), "12.0GiB", "%#g 保留末尾的 0");
  assert.equal(sizestr(123456789, "B/s"), " 117MiB/s", "超过 99.9 只留整数");
  assert.equal(timer(5), "0:00:05");
  assert.equal(timer(90061), "1:01:01:01");
  const line = pvLine(0, 0, 0, 0, 80);
  assert.equal(line.length, 80, "正好占满一行");
  assert.ok(line.startsWith("0.00  B 0:00:00 [0.00  B/s] [<=>"));
  // 过了 100 往回走：102 和 98 在同一个位置
  assert.equal(pvLine(0, 0, 0, 102, 80), pvLine(0, 0, 0, 98, 80));
});

test("pv 原样往下传，结束时刷最后一行", async () => {
  const progress: string[] = [];
  const ctx = {
    ...ctxOf(ROOT, at(), [], "en", new Map([["pv", "1.8.5-2build1"]])),
    progress: (render: (cols: number) => string) => void progress.push(render(80)),
  };
  assert.equal((await execute("seq 3 | pv | tac", ctx)).output, "3\n2\n1");
  assert.match(progress.at(-1)!, /^5\.00  B 0:00:00 \[/);
  assert.match((await run("yes | pv")).error!, /sudo apt install pv/);
});

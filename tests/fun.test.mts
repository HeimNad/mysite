// rev / tac / seq / shuf / factor。输出格式照 GNU coreutils，
// 报错的中文取自 coreutils 的 zh_CN.po，英文取自源码
import { test } from "node:test";
import assert from "node:assert/strict";
import { execute } from "../lib/terminal/shell.ts";
import { factorize, revText, seqNums, shuffle, tacText } from "../lib/terminal/textutils.ts";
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

// sort / uniq / cut / tr 的实现。纯函数，node --test 直接跑。
//
// 这个站最能打的地方是"管道是真的"，但管道两头能接的东西一直太少。
// 这四个是 coreutils 里最常出现在管道中间的，加上之后这句真的能跑：
//   cat skills.txt | cut -d: -f1 | sort | uniq -c
//
// 行为照抄真命令，尤其 uniq —— 它只合并**相邻**的重复行，
// 这正是"为什么要先 sort 再 uniq"的原因。做成全局去重就把这个道理弄丢了

export type SortOpts = { numeric?: boolean; reverse?: boolean; unique?: boolean };

export function sortLines(lines: string[], o: SortOpts = {}): string[] {
  const cmp = o.numeric
    ? (a: string, b: string) => (parseFloat(a) || 0) - (parseFloat(b) || 0)
    : (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  const out = [...lines].sort((a, b) => (o.reverse ? -cmp(a, b) : cmp(a, b)));
  // -u 在排序之后去重，所以它去的是全局重复 —— 和 uniq 不一样
  return o.unique ? out.filter((l, i) => i === 0 || l !== out[i - 1]) : out;
}

export type UniqOpts = { count?: boolean; onlyDup?: boolean; onlyUniq?: boolean };

/** 只合并**相邻**的重复行 —— 真 uniq 就是这样，所以才要先 sort */
export function uniqLines(lines: string[], o: UniqOpts = {}): string[] {
  const runs: { line: string; n: number }[] = [];
  for (const line of lines) {
    const last = runs[runs.length - 1];
    if (last && last.line === line) last.n++;
    else runs.push({ line, n: 1 });
  }
  return runs
    .filter((r) => (o.onlyDup ? r.n > 1 : o.onlyUniq ? r.n === 1 : true))
    .map((r) => (o.count ? `${String(r.n).padStart(7)} ${r.line}` : r.line));
}

/** "1,3-5" → [1,3,4,5]。编号从 1 开始，和 cut 一致 */
export function parseRanges(spec: string): number[] {
  const out = new Set<number>();
  for (const part of spec.split(",")) {
    const m = /^(\d*)-(\d*)$/.exec(part);
    if (m) {
      const from = m[1] ? Number(m[1]) : 1;
      const to = m[2] ? Number(m[2]) : 200; // 开区间给个上限，别去猜行长
      for (let i = from; i <= to; i++) out.add(i);
    } else if (/^\d+$/.test(part)) out.add(Number(part));
  }
  return [...out].sort((a, b) => a - b);
}

export type CutOpts = { delim?: string; fields?: string; chars?: string };

export function cutLine(line: string, o: CutOpts): string {
  if (o.chars) {
    // 按字符数不是码元数 —— 中文一个字算一个
    const cs = [...line];
    return parseRanges(o.chars)
      .map((i) => cs[i - 1] ?? "")
      .join("");
  }
  const delim = o.delim ?? "\t";
  // 真 cut 遇到不含分隔符的行会整行输出，除非给了 -s
  if (!line.includes(delim)) return line;
  const parts = line.split(delim);
  return parseRanges(o.fields ?? "1")
    .map((i) => parts[i - 1])
    .filter((p) => p !== undefined)
    .join(delim);
}

/** tr 的集合：a-z 展开，\n \t \\ 认转义 */
export function expandSet(spec: string): string[] {
  const chars: string[] = [];
  const src = [...spec];
  for (let i = 0; i < src.length; i++) {
    if (src[i] === "\\" && i + 1 < src.length) {
      const esc = src[++i];
      chars.push(esc === "n" ? "\n" : esc === "t" ? "\t" : esc);
      continue;
    }
    // a-z 这种区间，两边都得是单个字符
    if (src[i + 1] === "-" && src[i + 2] !== undefined && src[i + 2] !== "\\") {
      const from = src[i].codePointAt(0)!;
      const to = src[i + 2].codePointAt(0)!;
      if (from <= to) {
        for (let c = from; c <= to; c++) chars.push(String.fromCodePoint(c));
        i += 2;
        continue;
      }
    }
    chars.push(src[i]);
  }
  return chars;
}

export type TrOpts = { delete?: boolean; squeeze?: boolean };

export function trText(text: string, set1: string, set2: string, o: TrOpts = {}): string {
  const from = expandSet(set1);
  const to = expandSet(set2);
  const out: string[] = [];
  let lastMapped = "";

  for (const ch of text) {
    const i = from.indexOf(ch);
    if (i < 0) {
      out.push(ch);
      lastMapped = "";
      continue;
    }
    if (o.delete) continue;
    // set2 比 set1 短时，多出来的都映射到 set2 最后一个字符 —— 和真 tr 一样
    const mapped = to.length ? (to[i] ?? to[to.length - 1]) : ch;
    if (o.squeeze && mapped === lastMapped) continue;
    out.push(mapped);
    lastMapped = mapped;
  }
  return out.join("");
}

// ---------- rev / tac / seq / shuf / factor ----------

/** 按行反转字符。按码点切，中文和 emoji 不会被拆坏 */
export function revText(text: string): string {
  return text
    .split("\n")
    .map((l) => [...l].reverse().join(""))
    .join("\n");
}

/** 行倒序。末尾的换行不算一行，不然输出会以空行开头 */
export function tacText(text: string): string {
  const trailing = text.endsWith("\n");
  const lines = (trailing ? text.slice(0, -1) : text).split("\n").reverse();
  return lines.join("\n") + (trailing ? "\n" : "");
}

/** shuf -i 一次要把整段区间放进内存，太大就不做了 */
export const SHUF_MAX = 1_000_000;

/** 多于这么多个数时 seq 改成流式输出，边算边给，Ctrl+C 停得下来 */
export const SEQ_STREAM = 100_000;

export type SeqOpts = { sep?: string; equalWidth?: boolean };

/** 首项、步长、末项，以及一共几个数。步长为 0 时抛 */
function seqPlan(nums: number[]) {
  const [first, incr, last] =
    nums.length === 1 ? [1, 1, nums[0]] : nums.length === 2 ? [nums[0], 1, nums[1]] : nums;
  if (incr === 0) throw new Error("seq: invalid Zero increment value: '0'");
  // 用下标乘步长，别累加 —— 0.1 加十次不等于 1
  const count = Math.max(0, Math.floor((last - first) / incr + 1e-9) + 1);
  return { first, incr, count };
}

/** 一共要输出几个数 */
export const seqCount = (nums: number[]) => seqPlan(nums).count;

/**
 * seq LAST / seq FIRST LAST / seq FIRST INCR LAST，和 GNU 一致：
 * 小数位数取三个参数里最多的那个，所以 seq 0 0.5 2 输出 0.0 0.5 1.0 1.5 2.0。
 * 生成器：一次给一批，数量大时 shell 当流处理
 */
export function* seqChunks(nums: number[], decimals: number, o: SeqOpts = {}, batch = 4096): Generator<string> {
  const { first, incr, count } = seqPlan(nums);
  const fmt = (i: number) => (first + i * incr).toFixed(decimals);
  // -w：宽度看首尾两个数就够，中间的不会更宽
  const width = count ? Math.max(fmt(0).replace("-", "").length, fmt(count - 1).replace("-", "").length) : 0;
  const pad = (s: string) =>
    !o.equalWidth ? s : s.startsWith("-") ? "-" + s.slice(1).padStart(width, "0") : s.padStart(width, "0");
  const sep = o.sep ?? "\n";
  for (let i = 0; i < count; i += batch) {
    const part: string[] = [];
    for (let k = i; k < Math.min(count, i + batch); k++) part.push(pad(fmt(k)));
    yield (i ? sep : "") + part.join(sep);
  }
}

export function seqNums(nums: number[], decimals: number, o: SeqOpts = {}): string {
  return [...seqChunks(nums, decimals, o)].join("");
}

/** Fisher–Yates。random 可注入，测试里给固定序列 */
export function shuffle<T>(items: T[], random: () => number = Math.random): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const modpow = (b: bigint, e: bigint, m: bigint): bigint => {
  let r = 1n;
  b %= m;
  for (; e > 0n; e >>= 1n, b = (b * b) % m) if (e & 1n) r = (r * b) % m;
  return r;
};

/** Miller–Rabin。这组底数对 3.3e24 以下是确定性的，再往上是概率性的（错判率低于 4^-12） */
function isPrime(n: bigint): boolean {
  if (n < 2n) return false;
  const bases = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n, 41n];
  for (const p of bases) if (n % p === 0n) return n === p;
  let d = n - 1n;
  let s = 0;
  while (!(d & 1n)) {
    d >>= 1n;
    s++;
  }
  outer: for (const a of bases) {
    let x = modpow(a, d, n);
    if (x === 1n || x === n - 1n) continue;
    for (let i = 1; i < s; i++) {
      x = (x * x) % n;
      if (x === n - 1n) continue outer;
    }
    return false;
  }
  return true;
}

const gcd = (a: bigint, b: bigint): bigint => {
  while (b) [a, b] = [b, a % b];
  return a < 0n ? -a : a;
};

/** Pollard rho（Brent 的变体）找一个非平凡因子。n 必须是合数 */
function rho(n: bigint): bigint {
  if (!(n & 1n)) return 2n;
  for (let c = 1n; ; c++) {
    const f = (x: bigint) => (x * x + c) % n;
    let x = 2n, y = 2n, d = 1n;
    while (d === 1n) {
      x = f(x);
      y = f(f(y));
      d = gcd(x - y, n);
    }
    if (d !== n) return d;
  }
}

/** 质因数分解，从小到大。GNU factor 就是这个输出顺序 */
export function factorize(n: bigint): bigint[] {
  const out: bigint[] = [];
  // 小因子先试除，rho 对它们反而慢
  for (const p of [2n, 3n, 5n, 7n, 11n, 13n])
    while (n % p === 0n) {
      out.push(p);
      n /= p;
    }
  const stack = n > 1n ? [n] : [];
  while (stack.length) {
    const m = stack.pop()!;
    if (isPrime(m)) out.push(m);
    else {
      const d = rho(m);
      stack.push(d, m / d);
    }
  }
  return out.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

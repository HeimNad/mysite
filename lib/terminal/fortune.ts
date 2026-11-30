// fortune 的选取逻辑是自己写的，按仓库的 MIT 许可发布。
// 装包时下载的格言数据（public/apt/pool/universe/f/fortune-mod/ 下的 JSON）取自 fortune-mod，
// 按 BSD 许可发布，版权声明照许可要求保留在这里：
//
//   Copyright (c) 1991 The Regents of the University of California.
//   All rights reserved.
//   （条款见 LICENSES/BSD-3-Clause.txt；原文第 3 条按伯克利的说明已删除）
//
// fortune（fortune-mod 1.99.1）。装包时下载的是 fortunes-min 那三个格言文件：
// fortunes、literature、riddles，原文取自 Debian 的 fortune-mod 源码包，BSD 许可。
//
// 真 apt install fortune-mod 会把 fortunes-min 作为依赖一起装上，这里的 apt 不做依赖，
// 就把两样合成一个包，解压后大小是两个包相加。
//
// 选文件的概率按条数算（-e 改成每个文件一样），和 fortune.c 的 pick_child 一致。
// -s / -l 以 160 个字符为界，选到不合要求的就重抽。

const FORTDIR = "/usr/share/games/fortunes";
const SLEN = 160;

/** strfile 的切法：只有一个 % 的行是分隔符，空条目不算 */
export function cookies(text: string): string[] {
  return text.split(/^%\n/m).filter((c) => c.trim() !== "");
}

const USAGE = "Usage: fortune [-acefilosw] [-n length] [ -m pattern] [[n%] file/dir/all]";

export function fortune(args: string[], files: Record<string, string>, random: () => number = Math.random): string {
  let short = false, long = false, equal = false, showFile = false, list = false;
  let slen = SLEN;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (!a.startsWith("-")) throw new Error(`No fortunes found`); // 这台机器上只有 fortunes-min 那三个
    for (let j = 1; j < a.length; j++) {
      const f = a[j];
      if (f === "s") short = true;
      else if (f === "l") long = true;
      else if (f === "e") equal = true;
      else if (f === "c") showFile = true;
      else if (f === "f") list = true;
      else if (f === "n") {
        const v = a.slice(j + 1) || args[++i];
        slen = Number(v);
        if (!Number.isFinite(slen)) throw new Error(USAGE);
        break;
      } else throw new Error(`fortune: invalid option -- '${f}'\n${USAGE}`);
    }
  }

  const names = Object.keys(files).sort();
  const table = names.map((name) => ({ name, items: cookies(files[name]) }));
  const total = table.reduce((n, t) => n + t.items.length, 0);

  // fortune -f 打到 stderr，这里当普通输出给
  if (list)
    return [
      `100.00% ${FORTDIR}`,
      ...table.map((t) => `    ${(equal ? 100 / table.length : (100 * t.items.length) / total).toFixed(2)}% ${t.name}`),
    ].join("\n");

  // fortlen() 的算法：字节数，连同末尾的换行
  const len = (c: string) => new TextEncoder().encode(c).length;
  const fits = (c: string) => (short ? len(c) <= slen : long ? len(c) > slen : true);
  const pool = table
    .map((t) => ({ name: t.name, all: t.items.length, items: t.items.filter(fits) }))
    .filter((t) => t.items.length);
  if (!pool.length) throw new Error("No fortunes found");

  // 原版是"挑文件、挑一条、不合要求就整个重来"，等价于按每个文件里合格的条数加权；
  // -e 时每个文件先等概率，再乘上合格的比例
  const weights = pool.map((t) => (equal ? t.items.length / t.all : t.items.length));
  let r = random() * weights.reduce((a, b) => a + b, 0);
  let k = 0;
  while (k < pool.length - 1 && r >= weights[k]) r -= weights[k++];
  const file = pool[k];
  const text = file.items[Math.floor(random() * file.items.length)].replace(/\n$/, "");
  return showFile ? `(${file.name})\n%\n${text}` : text;
}

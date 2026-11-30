// 可以 apt install 的包。纯数据 —— 装的动作在 Ctx.install 里，这里只描述装什么。
//
// url 是真地址：apt 输出里 Get:1 那一行显示它，浏览器能直接打开，站内
// curl 也取得到。所以"下载了 30 kB"不是编的，是那个文件真实的大小
import type { Msg } from "../site/i18n.ts";

export type Pkg = {
  version: string;
  /**
   * 载荷在本站的路径。真的会被 fetch，浏览器和 curl 都打得开。
   * 数据包是原始文件（字体），程序包是 npm run apt 编出来的独立 ES 模块
   */
  path: string;
  /** apt 输出里的"解压后占用" */
  installedSize: number;
  desc: Msg;
  /** 程序包的源码入口，npm run apt 从这里编出 path。数据包没有这一项 */
  entry?: string;
};

export const PACKAGES: Record<string, Pkg> = {
  // 分包的标准就一条：真 Ubuntu 装不装。coreutils（sort/cut/tr/uniq）和 less
  // 每台机器都有，做成包反而不像真的；vim 和 htop 恰恰是装完系统第一批要敲
  // apt install 的东西
  vim: {
    version: "2:9.1.0016-1",
    path: "/apt/pool/universe/v/vim/vim_9.1.0016.js",
    entry: "lib/terminal/vim.ts",
    installedSize: 3_500_000,
    desc: { zh: "Vi IMproved 文本编辑器", en: "Vi IMproved - enhanced vi editor" },
  },
  htop: {
    version: "3.3.0-4",
    path: "/apt/pool/universe/h/htop/htop_3.3.0.js",
    entry: "lib/terminal/htop.ts",
    installedSize: 350_000,
    desc: { zh: "交互式进程查看器", en: "interactive processes viewer" },
  },
  figlet: {
    version: "2.2.5-3",
    path: "/apt/pool/universe/f/figlet/figlet_2.2.5-3.flf",
    installedSize: 61440,
    desc: {
      zh: "把普通文本变成大号字符画",
      en: "make large letters out of ordinary text",
    },
  },
  // 版本号和解压后大小取自 packages.ubuntu.com 的 noble（24.04）页面
  ncal: {
    version: "12.1.8",
    path: "/apt/pool/universe/n/ncal/ncal_12.1.8.js",
    entry: "lib/terminal/cal.ts",
    installedSize: 58_000,
    desc: { zh: "显示日历和复活节日期", en: "display a calendar and the date of Easter" },
  },
  ddate: {
    version: "0.2.2-1build1",
    path: "/apt/pool/universe/d/ddate/ddate_0.2.2-1build1.js",
    entry: "lib/terminal/ddate.ts",
    installedSize: 34_000,
    desc: { zh: "把公历日期换算成 Discordian 历", en: "convert Gregorian dates to Discordian dates" },
  },
  make: {
    version: "4.3-4.1build2",
    path: "/apt/pool/main/m/make-dfsg/make_4.3-4.1build2.js",
    entry: "lib/terminal/make.ts",
    installedSize: 404_000,
    desc: { zh: "控制编译过程的工具", en: "utility for directing compilation" },
  },
  cowsay: {
    version: "3.03+dfsg2-8",
    path: "/apt/pool/universe/c/cowsay/cowsay_3.03+dfsg2-8.js",
    entry: "lib/terminal/cowsay.ts",
    installedSize: 91_000,
    desc: { zh: "会说话的牛，可以换成别的动物", en: "configurable talking cow" },
  },
  // 真 apt 会把 fortunes-min 当依赖一起装；这里不做依赖，两个包合成一个，大小相加（110 + 140 kB）
  "fortune-mod": {
    version: "1:1.99.1-7.3build1",
    path: "/apt/pool/universe/f/fortune-mod/fortunes-min_1.99.1-7.3build1.json",
    installedSize: 250_000,
    desc: { zh: "随机给你一句格言", en: "provides fortune cookies on demand" },
  },
  lolcat: {
    version: "100.0.1-3",
    path: "/apt/pool/universe/l/lolcat/lolcat_100.0.1-3.js",
    entry: "lib/terminal/lolcat.ts",
    installedSize: 44_000,
    desc: { zh: "彩虹色的 cat", en: "colorful `cat`" },
  },
  cmatrix: {
    version: "2.0-6",
    path: "/apt/pool/universe/c/cmatrix/cmatrix_2.0-6.js",
    entry: "lib/terminal/cmatrix.ts",
    installedSize: 74_000,
    desc: { zh: "模拟《黑客帝国》里的字符雨", en: 'simulates the display from "The Matrix"' },
  },
  pv: {
    version: "1.8.5-2build1",
    path: "/apt/pool/universe/p/pv/pv_1.8.5-2build1.js",
    entry: "lib/terminal/pv.ts",
    installedSize: 184_000,
    desc: { zh: "看管道里过了多少数据", en: "Shell pipeline element to meter data passing through" },
  },
};

/** apt 的字节数格式：30740 → "30.7 kB"，和 apt 一样用 kB 不是 KiB */
export function aptSize(bytes: number): string {
  return bytes < 1000 ? `${bytes} B` : `${(bytes / 1000).toFixed(1)} kB`;
}

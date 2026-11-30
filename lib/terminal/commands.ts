// 命令注册表。这个文件基本上是一张表 —— 逻辑在 command-utils.ts。
// 纯数据无 JSX、不碰 DOM，所以 node --test 能直接跑（见 shell.test.mts）
import { absPath, getNode, HOME, isDir, resolvePath, type StatDir, type StatMap } from "./fs.ts";
import { ME, OS_NAME, SHELL_NAME, VERSION } from "../site/me.ts";
import { LANGS, pick, type Lang, type Msg } from "../site/i18n.ts";
import { displayWidth, padCols } from "./text.ts";
import { aptSize, PACKAGES } from "./packages.ts";
import { aptMoo } from "./moo.ts";
import { fortune } from "./fortune.ts";
import type { MatrixOpts } from "./cmatrix.ts";
import { pump, type Stream } from "./stream.ts";
import { getFont, renderFiglet } from "./figlet.ts";
import { INIT_PID, psTable, type Proc } from "./procs.ts";
import { dfTable, freeTable, unameLine, type Machine } from "./procfs.ts";
import { formatWeather, parseWttr } from "./weather.ts";
import {
  cutLine,
  factorize,
  revText,
  SEQ_STREAM,
  SHUF_MAX,
  seqChunks,
  seqCount,
  seqNums,
  shuffle,
  sortLines,
  tacText,
  trText,
  uniqLines,
} from "./textutils.ts";
import gitlog from "../site/gitlog.json" with { type: "json" };
import { SITE_URL } from "../site/me.ts";
import {
  entries,
  fsUsage,
  homeFile,
  humanSize,
  longLine,
  loginDate,
  readInput,
  takeNum,
  treeLines,
} from "./command-utils.ts";

/**
 * 需要图形化渲染的输出，由 UI 层认领。
 * 文字在这里算好（所以双语和"防漏译"测试都覆盖得到），UI 只负责摆字符画
 */
export type Visual =
  | { render: "neofetch"; info: string[] }
  | { render: "sl" }
  | { render: "donut" }
  /** lolcat：每行的字符和每一帧的颜色，只有 -a 时才有多帧 */
  | { render: "lolcat"; lines: string[]; frames: string[][][]; invert: boolean; fps: number };

/** 文章元数据。故意不含 body —— 正文按需从 /api/fs 取，别传两份 */
export type PostMeta = {
  slug: string;
  title: string;
  date: string;
  lang: Lang;
  tags: string[];
};

/**
 * 命令能做的一切副作用都从这里走 —— 这个文件保持纯逻辑，不碰 window/document，
 * 所以 node --test 能直接跑它，UI 层怎么实现这些回调与逻辑无关
 */
export type Ctx = {
  /** 只有目录结构，文件内容不在里面 */
  root: StatDir;
  cwd: string[];
  setCwd: (segs: string[]) => void;
  clear: () => void;
  openUrl: (url: string) => void;
  toggleTheme: () => void;
  /** 按需取文件内容（客户端走 fetch + 缓存）。路径必须已确认是文件 */
  read: (segs: string[]) => Promise<string>;
  /** 取一个地址的响应体，curl 和 wttr 用。站内路径或 http(s) 绝对地址；非 2xx 会抛 */
  http: (url: string) => Promise<string>;
  lang: Lang;
  setLang: (lang: Lang) => void;
  /** 就地选译文：ctx.t("中文", "English") */
  t: (zh: string, en: string) => string;
  history: string[];
  posts: PostMeta[];
  /** ls -l 的大小和时间，键是绝对路径去掉开头的 / */
  stats: StatMap;
  /** 真 ls 的行为取决于输出是不是管道，我们照抄 */
  piped: boolean;
  /** 已装的包 → 它的内容。带 pkg 的命令要装了才查得到 */
  pkgs: Map<string, string>;
  /** 真去下载一个包，返回真实的字节数和耗时 —— apt 的输出不编数字 */
  install: (name: string) => Promise<{ bytes: number; ms: number }>;
  /** 真的卸掉：命令从 help 和补全里消失，刷新之后也还是没有 */
  uninstall: (name: string) => void;
  /** 只有 sudo 转交过来的时候才是 true */
  asRoot: boolean;
  /** 这台机器上真在跑的东西 —— 动画的定时器，不是编的列表 */
  procs: Proc[];
  /** 真的停掉那个定时器 */
  kill: (pid: number) => void;
  /** 单调时钟，ELAPSED 用。浏览器和 Node 都有 performance，属于跨运行时 */
  now: () => number;
  /** 内核 panic：整个终端崩掉，交给 error.tsx */
  panic: (message: string) => void;
  /** 访客自己机器的真实参数。拿不到的字段是 null，不是编的默认值 */
  machine: () => Promise<Machine>;
  /** 写进访客的剪贴板。真的写，不是显示"已复制" */
  clipboard: (text: string) => Promise<void>;
  /** 对本站发一次请求，返回真实往返毫秒数 */
  probe: (path: string) => Promise<number>;
  /** 把文本交给分页器。键盘从此归 less，直到用户按 q */
  page: (text: string, name: string) => void;
  /** 把文本交给编辑器。键盘从此归 vim，直到 :q */
  edit: (text: string, name: string) => void;
  /** 打开 htop。键盘从此归它，直到 q */
  monitor: () => void;
  /**
   * 程序包装好之后的模块，比如 ctx.mod("ncal")。命令被 pkg 门禁挡着，走到这里时
   * 模块必然已加载。用的时候配 typeof import 断言类型 —— 静态 import 会把它拽回主包
   */
  mod: (name: string) => unknown;
  /** 打开 cmatrix。整屏接管，键盘归它，直到 q 或 Ctrl+C */
  matrix: (opts: MatrixOpts) => void;
  /** Ctrl+C。跑不完的命令（yes）要看着它停 */
  signal: AbortSignal;
  /**
   * 写 stderr 的状态行，原地刷新（pv 的进度）。命令结束时最后一版留在屏幕上。
   * 给的是一个按列数排版的函数 —— 命令层不知道终端有多宽
   */
  progress: (render: (cols: number) => string) => void;
};

/**
 * 命令别名。和真 shell 一样在查命令之前展开，只认第一个词。
 * 想加就往这里加一行，help 和 Tab 补全会自己带上
 */
export const ALIASES: Record<string, string> = {
  ll: "ls -l",
  la: "ls -la",
  l: "ls",
  ".": "pwd",
  h: "history",
  cls: "clear",
};

export type Cmd = {
  desc: Msg;
  usage?: Msg;
  /** man 的 DESCRIPTION 段；缺省则用 desc */
  man?: Msg;
  /** 彩蛋：不出现在 help 和 Tab 补全里 */
  hidden?: boolean;
  /** 属于某个包：装了才查得到，也才出现在 help 和 Tab 补全里 */
  pkg?: string;
  /** 返回 string 才能进管道；Visual 只能是最后一环；void 表示无输出。
   *  要读文件内容的命令返回 Promise —— 只看结构的（ls/cd/tree…）保持同步 */
  run: (
    args: string[],
    stdin: string | null,
    ctx: Ctx
  ) => string | Visual | Stream | void | Promise<string | Visual | Stream | void>;
  /**
   * 上游给的是流时走这里（yes | head）。没有这一项的命令由 shell 先把流收成字符串，
   * 所以只有真能边读边处理的命令才需要写它
   */
  pipe?: (args: string[], stdin: Stream, ctx: Ctx) => string | Stream | Promise<string | Stream>;
};

export const COMMANDS: Record<string, Cmd> = {
  help: {
    desc: { zh: "显示本帮助", en: "show this help" },
    run(_args, _stdin, ctx) {
      const cmds = Object.entries(COMMANDS)
        .filter(([, c]) => !c.hidden && available(c, ctx.pkgs))
        .sort(([a], [b]) => a.localeCompare(b));
      const w = Math.max(...cmds.map(([n]) => n.length));
      return [
        ctx.t(
          "可用命令（man <命令> 看详细用法）:",
          "Available commands (man <command> for details):"
        ),
        ...cmds.map(([n, c]) => `  ${n.padEnd(w)}  ${pick(c.desc, ctx.lang)}`),
        "",
        ctx.t(
          "管道: cat skills.txt | cut -d: -f1 | sort | uniq -c",
          "Pipes: cat skills.txt | cut -d: -f1 | sort | uniq -c"
        ),
        ctx.t(
          "Tab 补全，↑↓ 翻历史，Ctrl+R 搜历史，!! 重跑上一条，Ctrl+L 清屏。文件系统里藏了点东西。",
          "Tab completes, ↑↓ walks history, Ctrl+R searches it, !! reruns the last one, Ctrl+L clears. The filesystem hides a few things."
        ),
      ].join("\n");
    },
  },

  man: {
    desc: { zh: "查看命令手册", en: "display a command's manual page" },
    usage: { zh: "man <命令>", en: "man <command>" },
    run(args, _stdin, ctx) {
      const name = args[0];
      if (!name)
        throw new Error(
          ctx.t("你想读哪一页？用法: man <命令>", "What manual page do you want? Usage: man <command>")
        );
      // hasOwn：man constructor 走原型链会取到 Object 构造函数，然后读 desc.zh 炸掉
      const cmd = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : undefined;
      if (!cmd) throw new Error(ctx.t(`没有 ${name} 的手册页`, `No manual entry for ${name}`));
      return [
        "NAME",
        `    ${name} - ${pick(cmd.desc, ctx.lang)}`,
        "",
        "SYNOPSIS",
        `    ${cmd.usage ? pick(cmd.usage, ctx.lang) : name}`,
        "",
        "DESCRIPTION",
        ...pick(cmd.man ?? cmd.desc, ctx.lang)
          .split("\n")
          .map((l) => "    " + l),
      ].join("\n");
    },
  },

  lang: {
    desc: { zh: "切换语言 (zh/en)", en: "switch language (zh/en)" },
    usage: { zh: "lang [zh|en]", en: "lang [zh|en]" },
    man: {
      zh: "不带参数显示当前语言。\n首次访问按浏览器语言选择，之后记住。\n只影响系统提示，文章不翻译。",
      en: "With no argument, prints the current language.\nThe first visit follows your browser; after that the choice is remembered.\nAffects system messages only; articles are not translated.",
    },
    run(args, _stdin, ctx) {
      const want = args[0];
      if (!want)
        return ctx.t(
          `当前语言: ${ctx.lang}。可选: ${LANGS.join(" ")}。用 lang en 切换。`,
          `Current language: ${ctx.lang}. Available: ${LANGS.join(" ")}. Use "lang zh" to switch.`
        );
      if (!LANGS.includes(want as Lang))
        throw new Error(
          ctx.t(
            `lang: 不支持 ${want}。可选: ${LANGS.join(" ")}`,
            `lang: unsupported locale ${want}. Available: ${LANGS.join(" ")}`
          )
        );
      const next = want as Lang;
      ctx.setLang(next);
      // 用目标语言回话，切换才有确认感
      return next === "zh" ? "语言已切换为中文。" : "Language switched to English.";
    },
  },

  ls: {
    desc: { zh: "列出目录内容", en: "list directory contents" },
    usage: { zh: "ls [-al] [路径...]", en: "ls [-al] [path...]" },
    man: {
      zh: "默认隐藏以 . 开头的文件。-a 全部列出，-l 长格式。\n输出接管道时一行一个。\n文件系统只读，所以没有 w 位。",
      en: "Hides dotfiles by default. -a lists everything, -l uses the long format.\nOne entry per line when the output is a pipe.\nThe filesystem is read-only, so nothing carries a w bit.",
    },
    run(args, _stdin, ctx) {
      // 只认短 flag，-al / -la 这种组合照样认。以前是把所有 - 开头的拼起来找 a 和 l，
      // 于是 --all 里那两个字母都被当成 flag，ls --all 会连长格式一起打开
      const opts = args.filter((a) => a.startsWith("-"));
      const bad = opts.find((o) => !/^-[al]+$/.test(o));
      if (bad)
        throw new Error(
          ctx.t(`ls: 无法识别的选项 '${bad}'`, `ls: unrecognized option '${bad}'`)
        );
      const flags = opts.join("");
      const showAll = flags.includes("a");
      const long = flags.includes("l");
      const paths = args.filter((a) => !a.startsWith("-"));
      const targets: (string | undefined)[] = paths.length ? paths : [undefined];
      return targets
        .map((p) => {
          const segs = resolvePath(ctx.cwd, p);
          const node = getNode(ctx.root, segs);
          if (node === undefined)
            throw new Error(
              ctx.t(
                `ls: 无法访问 '${p}': 没有那个文件或目录`,
                `ls: cannot access '${p}': No such file or directory`
              )
            );
          // 参数是文件时 -l 一样要给长格式，真 ls 就是这样
          if (!isDir(node))
            return long ? longLine(p!, node, ctx.stats[segs.join("/")]) : p!;
          const names = entries(node, showAll);
          const listed = names.map((n) => n + (isDir(node[n]) ? "/" : ""));
          const body = long
            ? [
                `total ${names.length}`,
                ...names.map((n) => longLine(n, node[n], ctx.stats[[...segs, n].join("/")])),
              ].join("\n")
            : listed.join(ctx.piped ? "\n" : "  ");
          return targets.length > 1 ? `${p}:\n${body}` : body;
        })
        .join("\n\n");
    },
  },

  motd: {
    desc: { zh: "显示登录横幅", en: "print the login banner" },
    man: {
      zh: "登录时打印的那段。随时可以再看一次。",
      en: "The block printed at login. Run it again whenever you like.",
    },
    run(_args, _stdin, ctx) {
      const { files, bytes } = fsUsage(ctx.root, ctx.stats);
      const aliases = Object.keys(ALIASES).length;
      const cmds = Object.keys(COMMANDS).filter((n) => !COMMANDS[n].hidden).length;

      // 两列排版。标签一律英文 —— 和 neofetch 一个道理，没人把 Uptime 叫"运行"
      const row = (a: string, av: string, b: string, bv: string) =>
        "  " + padCols(a, 14) + padCols(av, 24) + padCols(b, 14) + bv;

      return [
        ctx.t(
          `欢迎来到 ${OS_NAME} ${VERSION}`,
          `Welcome to ${OS_NAME} ${VERSION}`
        ),
        "",
        ` * Manual:   man <${ctx.t("命令", "command")}>`,
        ` * Articles: posts`,
        ` * Contact:  contact`,
        ` * Source:   ${ME.repo}`,
        "",
        `  System information as of ${loginDate(new Date())}`,
        "",
        // 不放 Uptime —— 登录时它永远是 0，什么也没说。想看去敲 neofetch
        row("Filesystem:", `${humanSize(bytes)} in ${files} files`, "Articles:", String(ctx.posts.length)),
        row("Commands:", `${cmds} (+${aliases} aliases)`, "Locale:", ctx.lang),
        "",
        ctx.t("help 看能做什么，neofetch 看我长什么样。", "help lists what works. neofetch shows my face."),
      ].join("\n");
    },
  },

  alias: {
    desc: { zh: "显示命令别名", en: "show command aliases" },
    man: {
      zh: "别名在查命令之前展开，只作用于第一个词。ll 执行的是 ls -l。",
      en: "Aliases expand before the command is looked up, and only on the first word. ll runs ls -l.",
    },
    run: () =>
      Object.entries(ALIASES)
        .map(([k, v]) => `alias ${k}='${v}'`)
        .join("\n"),
  },

  cd: {
    desc: { zh: "切换当前目录", en: "change the working directory" },
    usage: { zh: "cd [路径]", en: "cd [path]" },
    man: {
      zh: `不带参数回到 ~（/home/${ME.user}）。支持 .. 和绝对路径。`,
      en: `With no argument, returns to ~ (/home/${ME.user}). Understands .. and absolute paths.`,
    },
    run(args, _stdin, ctx) {
      const segs = args[0] ? resolvePath(ctx.cwd, args[0]) : [...HOME];
      const node = getNode(ctx.root, segs);
      if (node === undefined)
        throw new Error(
          ctx.t(`cd: ${args[0]}: 没有那个文件或目录`, `cd: ${args[0]}: No such file or directory`)
        );
      if (!isDir(node))
        throw new Error(ctx.t(`cd: ${args[0]}: 不是目录`, `cd: ${args[0]}: Not a directory`));
      ctx.setCwd(segs);
    },
  },

  pwd: {
    desc: { zh: "显示当前目录", en: "print the working directory" },
    run: (_a, _s, ctx) => absPath(ctx.cwd),
  },

  cat: {
    desc: { zh: "查看文件内容", en: "concatenate files and print" },
    usage: { zh: "cat [文件...]", en: "cat [file...]" },
    man: {
      zh: "输出文件内容。没给文件名就读标准输入。",
      en: "Prints file contents. With no file, reads standard input.",
    },
    run: (args, stdin, ctx) => readInput(args, stdin, ctx, "cat"),
    // 没给文件就原样往下传，yes | cat 和 yes 一样停不下来
    pipe: (args, stdin, ctx) => (args.some((a) => !a.startsWith("-")) ? readInput(args, null, ctx, "cat") : stdin),
  },

  less: {
    desc: { zh: "分页查看", en: "page through text" },
    usage: { zh: "less [文件]", en: "less [file]" },
    man: {
      zh:
        "一屏一屏地看，长文不会一次糊出来。没给文件就读标准输入，\n" +
        "所以 cat posts/xxx.md | less 和 man ls | less 都成立。\n" +
        "\n" +
        "  空格 / f       下一屏          b       上一屏\n" +
        "  j / ↓          下一行          k / ↑   上一行\n" +
        "  d / u          翻半屏          g / G   开头 / 结尾\n" +
        "  /              搜索            n / N   下一个 / 上一个\n" +
        "  q              退出\n" +
        "\n" +
        "less 开着的时候键盘归它，q 才还给提示符 —— 和真终端一样。\n"
        + "搜索支持中文：/ 之后按键交回输入框，输入法照常合成。",
      en:
        "One screenful at a time, so long files stop flooding the screen.\n" +
        "With no file it reads standard input, so cat posts/x.md | less works,\n" +
        "and so does man ls | less.\n" +
        "\n" +
        "  Space / f      next screen     b       previous screen\n" +
        "  j / Down       next line       k / Up  previous line\n" +
        "  d / u          half screen     g / G   start / end\n" +
        "  /              search          n / N   next / previous match\n" +
        "  q              quit\n" +
        "\n" +
        "While less is open the keyboard belongs to it; q gives it back.\n"
        + "Search accepts CJK: after / the keys go back to the input, so an IME composes normally.",
    },
    async run(args, stdin, ctx) {
      const text = await readInput(args, stdin, ctx, "less");
      const file = args.find((a) => !a.startsWith("-"));
      ctx.page(text, file ?? "(stdin)");
    },
  },

  tree: {
    desc: { zh: "树状列出当前目录", en: "list the current directory as a tree" },
    usage: { zh: "tree [-a] [路径]", en: "tree [-a] [path]" },
    man: {
      zh: "从当前目录往下画。tree / 是整棵。",
      en: "Draws downward from the current directory. tree / covers the whole thing.",
    },
    run(args, _stdin, ctx) {
      const path = args.find((a) => !a.startsWith("-"));
      const segs = resolvePath(ctx.cwd, path);
      const node = getNode(ctx.root, segs);
      if (node === undefined)
        throw new Error(
          ctx.t(`tree: ${path}: 没有那个文件或目录`, `tree: ${path}: No such file or directory`)
        );
      if (!isDir(node))
        throw new Error(ctx.t(`tree: ${path}: 不是目录`, `tree: ${path}: Not a directory`));
      return [absPath(segs), ...treeLines(node, args.includes("-a"))].join("\n");
    },
  },

  grep: {
    desc: { zh: "按模式筛选行", en: "print lines matching a pattern" },
    usage: { zh: "grep [-i] <模式> [文件...]", en: "grep [-i] <pattern> [file...]" },
    man: {
      zh: "输出匹配的行。-i 忽略大小写。没给文件名就读标准输入。\n模式按正则处理，非法正则按普通文本匹配。",
      en: "Prints matching lines. -i ignores case. With no file, reads standard input.\nThe pattern is a regex; an invalid one is matched as plain text.",
    },
    async run(args, stdin, ctx) {
      const ignoreCase = args.includes("-i");
      const rest = args.filter((a) => !a.startsWith("-"));
      const pattern = rest[0];
      if (!pattern)
        throw new Error(
          ctx.t(
            "grep: 用法: grep [-i] <模式> [文件...]",
            "grep: usage: grep [-i] <pattern> [file...]"
          )
        );
      const lines = (await readInput(rest.slice(1), stdin, ctx, "grep")).split("\n");
      let match: (line: string) => boolean;
      try {
        const re = new RegExp(pattern, ignoreCase ? "i" : "");
        match = (l) => re.test(l);
      } catch {
        // 非法正则退化成纯文本匹配，别让访客看见 SyntaxError
        const needle = ignoreCase ? pattern.toLowerCase() : pattern;
        match = (l) => (ignoreCase ? l.toLowerCase() : l).includes(needle);
      }
      return lines.filter(match).join("\n");
    },
  },

  wc: {
    desc: { zh: "统计行数/词数/字符数", en: "count lines, words and characters" },
    usage: { zh: "wc [-l|-w|-c] [文件...]", en: "wc [-l|-w|-c] [file...]" },
    man: {
      zh: "不带选项时依次输出行数、词数、字符数。",
      en: "With no option, print lines, words and characters in that order.",
    },
    async run(args, stdin, ctx) {
      const text = await readInput(args, stdin, ctx, "wc");
      const counts = {
        "-l": text === "" ? 0 : text.split("\n").length,
        "-w": text.split(/\s+/).filter(Boolean).length,
        "-c": text.length,
      };
      const picked = (["-l", "-w", "-c"] as const).filter((f) => args.includes(f));
      const show = picked.length ? picked : (["-l", "-w", "-c"] as const);
      return show.map((f) => String(counts[f]).padStart(6)).join("");
    },
    // 流：边读边数，不存。yes | wc -l 会一直数到 Ctrl+C。
    // 最后一行没有换行也算一行，和上面整段文本的算法一致（这里的命令输出末尾不带换行）
    async pipe(args, stdin, ctx) {
      const counts = { "-l": 0, "-w": 0, "-c": 0 };
      let inWord = false;
      let lastCh = "\n";
      await pump(stdin, ctx.signal, (chunk) => {
        counts["-c"] += chunk.length;
        for (const ch of chunk) {
          if (ch === "\n") counts["-l"]++;
          const space = /\s/.test(ch);
          if (!space && !inWord) counts["-w"]++;
          inWord = !space;
        }
        if (chunk) lastCh = chunk[chunk.length - 1];
      });
      if (lastCh !== "\n") counts["-l"]++;
      const picked = (["-l", "-w", "-c"] as const).filter((f) => args.includes(f));
      const show = picked.length ? picked : (["-l", "-w", "-c"] as const);
      return show.map((f) => String(counts[f]).padStart(6)).join("");
    },
  },

  head: {
    desc: { zh: "显示开头若干行", en: "output the first lines of a file" },
    usage: { zh: "head [-n 行数] [文件...]", en: "head [-n count] [file...]" },
    man: {
      zh: "默认 10 行。-n 5 和 -5 都认。",
      en: "Defaults to 10 lines. Both -n 5 and -5 are accepted.",
    },
    async run(args, stdin, ctx) {
      const { n, rest } = takeNum(args, 10);
      const lines = (await readInput(rest, stdin, ctx, "head")).split("\n");
      return lines.slice(0, n).join("\n");
    },
    // 流：拿够 n 行就不读了，上游的 yes 随之结束 —— 真管道里这一步是 SIGPIPE
    async pipe(args, stdin, ctx) {
      const { n, rest } = takeNum(args, 10);
      if (rest.some((a) => !a.startsWith("-"))) return this.run(args, null, ctx) as Promise<string>;
      const lines: string[] = [];
      let partial = "";
      if (n > 0)
        await pump(stdin, ctx.signal, (chunk) => {
          const parts = (partial + chunk).split("\n");
          partial = parts.pop()!;
          for (const l of parts) if (lines.length < n) lines.push(l);
          return lines.length < n;
        });
      if (lines.length < n && partial) lines.push(partial);
      return lines.join("\n");
    },
  },

  tail: {
    desc: { zh: "显示末尾若干行", en: "output the last lines of a file" },
    usage: { zh: "tail [-n 行数] [文件...]", en: "tail [-n count] [file...]" },
    man: {
      zh: "默认 10 行。-n 5 和 -5 都认。",
      en: "Defaults to 10 lines. Both -n 5 and -5 are accepted.",
    },
    async run(args, stdin, ctx) {
      const { n, rest } = takeNum(args, 10);
      const lines = (await readInput(rest, stdin, ctx, "tail")).split("\n");
      return n <= 0 ? "" : lines.slice(-n).join("\n"); // slice(-0) 会返回全部，得挡一下
    },
  },

  sort: {
    desc: { zh: "把行排序", en: "sort lines" },
    usage: { zh: "sort [-nru] [文件...]", en: "sort [-nru] [file...]" },
    man: {
      zh: "-n 按数值，-r 倒序，-u 去掉重复行。没给文件就读标准输入。",
      en: "-n compares numerically, -r reverses, -u drops duplicates.\nWith no file, reads standard input.",
    },
    async run(args, stdin, ctx) {
      const flags = args.filter((a) => a.startsWith("-")).join("");
      const text = await readInput(args, stdin, ctx, "sort");
      return sortLines(text.split("\n"), {
        numeric: flags.includes("n"),
        reverse: flags.includes("r"),
        unique: flags.includes("u"),
      }).join("\n");
    },
  },

  uniq: {
    desc: { zh: "合并相邻的重复行", en: "collapse adjacent duplicate lines" },
    usage: { zh: "uniq [-cdu] [文件...]", en: "uniq [-cdu] [file...]" },
    man: {
      zh:
        "只合并**相邻**的重复行 —— 所以通常先 sort 再 uniq。\n" +
        "-c 前面加出现次数，-d 只留重复过的，-u 只留没重复的。",
      en:
        "Collapses only ADJACENT duplicates, which is why it usually follows sort.\n" +
        "-c prefixes the count, -d keeps only repeated lines, -u only unrepeated ones.",
    },
    async run(args, stdin, ctx) {
      const flags = args.filter((a) => a.startsWith("-")).join("");
      const text = await readInput(args, stdin, ctx, "uniq");
      return uniqLines(text.split("\n"), {
        count: flags.includes("c"),
        onlyDup: flags.includes("d"),
        onlyUniq: flags.includes("u"),
      }).join("\n");
    },
  },

  cut: {
    desc: { zh: "按列或字段切", en: "cut out selected fields" },
    usage: { zh: "cut -f<列表> [-d<分隔符>] | -c<列表> [文件...]", en: "cut -f<list> [-d<delim>] | -c<list> [file...]" },
    man: {
      zh:
        "-f 取字段，-d 指定分隔符（默认制表符），-c 按字符位置取。\n" +
        "列表可以写 1、1,3、1-3。不含分隔符的行整行输出，和真 cut 一样。\n" +
        "-c 按字符数算，中文一个字算一个。",
      en:
        "-f selects fields, -d sets the delimiter (tab by default), -c selects character positions.\n" +
        "A list may be 1, 1,3 or 1-3. Lines without the delimiter pass through whole, as real cut does.\n" +
        "-c counts characters, so one CJK glyph is one position.",
    },
    async run(args, stdin, ctx) {
      // -d: 和 -d : 都要认，-f1 和 -f 1 同理
      const opt = (letter: string) => {
        const joined = args.find((a) => a.startsWith(`-${letter}`) && a.length > 2);
        if (joined) return joined.slice(2);
        const i = args.indexOf(`-${letter}`);
        return i >= 0 ? args[i + 1] : undefined;
      };
      const fields = opt("f");
      const chars = opt("c");
      if (!fields && !chars)
        throw new Error(ctx.t("cut: 得给 -f 或 -c", "cut: you must specify a list of fields or characters"));

      // 选项的值不是文件名，别让 readInput 去读它
      const consumed = new Set([opt("d"), fields, chars].filter(Boolean) as string[]);
      const rest = args.filter((a) => !a.startsWith("-") && !consumed.has(a));
      const text = await readInput(rest, stdin, ctx, "cut");
      return text
        .split("\n")
        .map((l) => cutLine(l, { delim: opt("d"), fields, chars }))
        .join("\n");
    },
  },

  tr: {
    desc: { zh: "替换或删除字符", en: "translate or delete characters" },
    usage: { zh: "tr [-ds] <集合1> [集合2]", en: "tr [-ds] <set1> [set2]" },
    man: {
      zh:
        "把集合1 里的字符换成集合2 里对应位置的。集合支持 a-z 这种区间。\n" +
        "-d 删掉集合1 里的字符，-s 把连续重复的压成一个。\n" +
        "只读标准输入 —— 和真 tr 一样，它不收文件名。",
      en:
        "Maps characters in set1 to the matching position in set2; ranges like a-z work.\n" +
        "-d deletes the characters in set1, -s squeezes repeats into one.\n" +
        "Reads standard input only — real tr takes no file operands either.",
    },
    run(args, stdin, ctx) {
      const flags = args.filter((a) => a.startsWith("-")).join("");
      const sets = args.filter((a) => !a.startsWith("-"));
      if (!sets.length) throw new Error(ctx.t("tr: 用法: tr [-ds] <集合1> [集合2]", "tr: usage: tr [-ds] <set1> [set2]"));
      if (stdin === null)
        throw new Error(ctx.t("tr: 只读标准输入，用管道喂给它", "tr: reads standard input only — pipe something in"));
      return trText(stdin, sets[0], sets[1] ?? "", {
        delete: flags.includes("d"),
        squeeze: flags.includes("s"),
      });
    },
  },
  rev: {
    desc: { zh: "把每一行的字符倒过来", en: "reverse lines characterwise" },
    usage: { zh: "rev [文件...]", en: "rev [file...]" },
    async run(args, stdin, ctx) {
      return revText(await readInput(args, stdin, ctx, "rev"));
    },
  },
  tac: {
    desc: { zh: "倒序输出行", en: "concatenate and print files in reverse" },
    usage: { zh: "tac [文件...]", en: "tac [file...]" },
    man: { zh: "最后一行先出来。名字就是 cat 倒过来。", en: "Last line first. The name is cat backwards." },
    async run(args, stdin, ctx) {
      return tacText(await readInput(args, stdin, ctx, "tac"));
    },
  },
  seq: {
    desc: { zh: "输出一串数字", en: "print a sequence of numbers" },
    usage: { zh: "seq [-w] [-s 分隔符] [首项 [步长]] 末项", en: "seq [-w] [-s sep] [first [incr]] last" },
    man: {
      zh: "seq 5 输出 1 到 5。seq 2 10 从 2 开始，seq 0 0.5 2 每次加 0.5。\n-w 用 0 补齐宽度，-s 换掉行间的换行。",
      en: "seq 5 prints 1 to 5. seq 2 10 starts at 2, seq 0 0.5 2 steps by 0.5.\n-w pads with zeros to equal width, -s replaces the newline between numbers.",
    },
    run(args, _stdin, ctx) {
      let sep: string | undefined;
      let equalWidth = false;
      const ops: string[] = [];
      for (let i = 0; i < args.length; i++) {
        if (args[i] === "-w") equalWidth = true;
        else if (args[i] === "-s") sep = args[++i];
        else if (args[i].startsWith("-s") && args[i].length > 2) sep = args[i].slice(2);
        else ops.push(args[i]); // -5 这种负数是操作对象，不是选项
      }
      if (!ops.length || ops.length > 3)
        throw new Error(
          ctx.t(
            `seq: ${ops.length ? "额外的操作对象" : "缺少操作对象"}\n请尝试执行 "seq --help" 来获取更多信息。`,
            `seq: ${ops.length ? `extra operand ‘${ops[3]}’` : "missing operand"}\nTry 'seq --help' for more information.`
          )
        );
      const bad = ops.find((o) => !/^[-+]?(\d+\.?\d*|\.\d+)$/.test(o));
      if (bad)
        throw new Error(ctx.t(`seq: 无效的浮点参数："${bad}"`, `seq: invalid floating point argument: ‘${bad}’`));
      const nums = ops.map(Number);
      if (ops.length === 3 && nums[1] === 0)
        throw new Error(ctx.t(`seq: 无效的零增量："${ops[1]}"`, `seq: invalid Zero increment value: ‘${ops[1]}’`));
      const decimals = Math.max(...ops.map((o) => (o.includes(".") ? o.split(".")[1].length : 0)));
      if (seqCount(nums) <= SEQ_STREAM) return seqNums(nums, decimals, { sep, equalWidth });
      // 数太多：边算边给。seq 1000000000 | head 拿够就停，单独跑也能 Ctrl+C
      const chunks = seqChunks(nums, decimals, { sep, equalWidth });
      const { signal } = ctx;
      return (async function* () {
        for (const c of chunks) {
          if (signal.aborted) return;
          yield c;
        }
      })();
    },
  },
  shuf: {
    desc: { zh: "打乱行的顺序", en: "generate random permutations" },
    usage: { zh: "shuf [-n 行数] [-e 参数... | -i 下限-上限 | 文件]", en: "shuf [-n count] [-e args... | -i lo-hi | file]" },
    man: {
      zh: "-n 只取前几行，-e 打乱参数本身，-i 1-6 打乱一段整数。\n所以 shuf -i 1-6 -n 1 就是掷骰子。",
      en: "-n keeps only the first few, -e shuffles the arguments themselves, -i 1-6 shuffles a range.\nSo shuf -i 1-6 -n 1 rolls a die.",
    },
    async run(args, stdin, ctx) {
      const { n, rest } = takeNum(args, Infinity);
      let items: string[];
      if (rest[0] === "-e") items = rest.slice(1);
      else if (rest[0] === "-i") {
        const m = /^(\d+)-(\d+)$/.exec(rest[1] ?? "");
        if (!m || Number(m[1]) > Number(m[2]) + 1)
          throw new Error(ctx.t(`shuf: 无效的输入范围："${rest[1] ?? ""}"`, `shuf: invalid input range: ‘${rest[1] ?? ""}’`));
        const lo = Number(m[1]);
        const hi = Number(m[2]);
        if (hi - lo >= SHUF_MAX) throw new Error("shuf: memory exhausted");
        items = Array.from({ length: hi - lo + 1 }, (_, i) => String(lo + i));
      } else {
        const text = await readInput(rest, stdin, ctx, "shuf");
        items = (text.endsWith("\n") ? text.slice(0, -1) : text).split("\n");
      }
      return shuffle(items).slice(0, n).join("\n");
    },
  },
  factor: {
    desc: { zh: "分解质因数", en: "print prime factors" },
    usage: { zh: "factor [数字...]", en: "factor [number...]" },
    man: {
      zh: "没给数字就从标准输入读。多大的数都行，用的是 BigInt 和 Pollard rho。",
      en: "With no numbers, reads them from standard input. Any size works: it uses BigInt and Pollard's rho.",
    },
    run(args, stdin, ctx) {
      const ops = args.length ? args : (stdin ?? "").split(/\s+/).filter(Boolean);
      if (!ops.length)
        throw new Error(ctx.t("factor: 缺少操作对象", "factor: missing operand"));
      return ops
        .map((o) => {
          if (!/^\+?\d+$/.test(o))
            throw new Error(ctx.t(`factor: "${o}" 不是有效的正整数`, `factor: ‘${o}’ is not a valid positive integer`));
          const n = BigInt(o);
          return `${n}:${factorize(n).map((f) => " " + f).join("")}`;
        })
        .join("\n");
    },
  },

  cal: {
    desc: { zh: "显示日历", en: "display a calendar" },
    usage: { zh: "cal [-y] [[月] 年]", en: "cal [-y] [[month] year]" },
    pkg: "ncal",
    man: {
      zh: "cal 显示本月，cal 2026 显示全年，cal 9 1752 显示某年某月。\n1752 年 9 月少了 3 日到 13 日：英国那年从儒略历换成了格里高利历，\ncal 默认按这个日期换历。",
      en: "cal shows this month, cal 2026 the whole year, cal 9 1752 one month.\nSeptember 1752 has no 3rd to 13th: Britain switched from the Julian to\nthe Gregorian calendar that month, and cal uses that switch by default.",
    },
    run(args, _stdin, ctx) {
      return (ctx.mod("ncal") as typeof import("./cal.ts")).cal(args, new Date(), ctx.lang);
    },
  },
  ddate: {
    desc: { zh: "换算成 Discordian 历", en: "convert to the Discordian calendar" },
    usage: { zh: "ddate [+格式] [日 月 年]", en: "ddate [+format] [day month year]" },
    pkg: "ddate",
    man: {
      zh: "Discordian 历一年 5 季，每季 73 天，一周 5 天。\n闰年的 2 月 29 日叫 St. Tib's Day，不属于任何一季。\n格式里 %A 星期，%B 季，%d 日，%Y 年，%. 随机一句，%X 距离 X-Day 的天数。",
      en: "The Discordian year has 5 seasons of 73 days and a 5-day week.\nFebruary 29 is St. Tib's Day, which belongs to no season.\nIn a format, %A is the weekday, %B the season, %d the day, %Y the year,\n%. a random exclamation and %X the days until X-Day.",
    },
    run(args, _stdin, ctx) {
      return (ctx.mod("ddate") as typeof import("./ddate.ts")).ddate(args, new Date());
    },
  },

  make: {
    desc: { zh: "按 Makefile 构建", en: "utility for directing compilation" },
    usage: { zh: "make [目标...]", en: "make [target...]" },
    pkg: "make",
    man: {
      zh: "这台机器上没有 Makefile，所以 make 只会告诉你找不到 makefile，\n或者没有规则能做出你要的目标。可以试试 make love。",
      en: "There is no Makefile on this machine, so make can only tell you it found\nno makefile, or that no rule makes the target you asked for. Try make love.",
    },
    run(args, _stdin, ctx) {
      return (ctx.mod("make") as typeof import("./make.ts")).make(args, ctx.lang);
    },
  },

  cowsay: {
    desc: { zh: "让一头牛替你说话", en: "configurable speaking cow" },
    usage: { zh: "cowsay [-bdgpstwy] [-e 眼睛] [-f 动物] [-l] [-n] [-T 舌头] [-W 列宽] [文字]", en: "cowsay [-bdgpstwy] [-e eyes] [-f cowfile] [-l] [-n] [-T tongue] [-W wrapcolumn] [message]" },
    pkg: "cowsay",
    man: {
      zh: "没给文字就读标准输入，所以 fortune | cowsay 是成立的。\n-l 列出所有动物，-f tux 换成企鹅。-d 死了，-b 博格人，-y 年轻，-e 自己定眼睛。",
      en: "With no message, reads standard input, so fortune | cowsay works.\n-l lists the cows, -f tux picks the penguin. -d is dead, -b borg, -y young,\n-e sets the eyes yourself.",
    },
    run(args, stdin, ctx) {
      return (ctx.mod("cowsay") as typeof import("./cowsay.ts")).cowsay(args, stdin);
    },
  },
  cowthink: {
    desc: { zh: "让一头牛替你想", en: "configurable thinking cow" },
    usage: { zh: "cowthink [选项同 cowsay] [文字]", en: "cowthink [same options as cowsay] [message]" },
    pkg: "cowsay",
    man: {
      zh: "和 cowsay 一样，只是气泡换成了想法泡泡。同一个包里的另一个名字。",
      en: "Same as cowsay, but with a thought bubble. Another name in the same package.",
    },
    run(args, stdin, ctx) {
      return (ctx.mod("cowsay") as typeof import("./cowsay.ts")).cowsay(args, stdin, true);
    },
  },
  fortune: {
    desc: { zh: "随机给你一句格言", en: "print a random, hopefully interesting, adage" },
    usage: { zh: "fortune [-cefls] [-n 长度]", en: "fortune [-cefls] [-n length]" },
    pkg: "fortune-mod",
    man: {
      zh: "格言来自 fortunes、literature、riddles 三个文件，都是英文。\n-s 只要短的（160 个字符以内），-l 只要长的，-c 顺便说是哪个文件，-f 列出文件和概率。",
      en: "Adages come from three files: fortunes, literature and riddles.\n-s keeps short ones (160 characters or fewer), -l long ones,\n-c names the file it came from, -f lists the files and their odds.",
    },
    run(args, _stdin, ctx) {
      return fortune(args, JSON.parse(ctx.pkgs.get("fortune-mod")!) as Record<string, string>);
    },
  },

  lolcat: {
    desc: { zh: "彩虹色的 cat", en: "concatenate files and print them in rainbow colors" },
    usage: { zh: "lolcat [-a] [-p 间距] [-F 频率] [-S 种子] [文件...]", en: "lolcat [-a] [-p spread] [-F freq] [-S seed] [file...]" },
    pkg: "lolcat",
    man: {
      zh: "没给文件就读标准输入，所以 fortune | lolcat 是成立的。\n-a 一行一行地闪，-p 彩虹拉宽，-F 颜色变得更快，-S 固定颜色的起点。\n接在管道中间时不上色，原样往下传 —— 原版看的是输出是不是终端。",
      en: "With no file, reads standard input, so fortune | lolcat works.\n-a animates line by line, -p widens the rainbow, -F speeds up the colors,\n-S fixes where the colors start. In the middle of a pipe it passes text\nthrough uncolored, because the original checks whether stdout is a tty.",
    },
    async run(args, stdin, ctx) {
      const lol = ctx.mod("lolcat") as typeof import("./lolcat.ts");
      const parsed = lol.parseLolcat(args);
      if (parsed.kind === "text") return parsed.text;
      if (parsed.kind === "help") {
        if (ctx.piped) return parsed.text;
        return { render: "lolcat", ...lol.paint(parsed.text, parsed.opts, parsed.opts.seed), invert: false, fps: 20 };
      }
      const { opts, files } = parsed;
      const named = files.filter((f) => f !== "-");
      const text = named.length ? await readInput(named, stdin, ctx, "lolcat") : (stdin ?? "");
      // 原版：输出不是终端就原样复制。-f 会强行上色，但那样下游拿到的是转义序列，这里的终端不解析它
      if (ctx.piped) return text;
      const seed = opts.seed === 0 ? Math.floor(Math.random() * 256) : opts.seed;
      return { render: "lolcat", ...lol.paint(text, opts, seed), invert: opts.invert, fps: opts.speed };
    },
  },
  cmatrix: {
    desc: { zh: "黑客帝国式的字符雨", en: "simulates the display from \"The Matrix\"" },
    usage: { zh: "cmatrix [-abBnrms] [-u 延迟] [-C 颜色]", en: "cmatrix [-abBnrms] [-u delay] [-C color]" },
    pkg: "cmatrix",
    man: {
      zh: "q 或 Ctrl+C 退出。数字键 0-9 调速度，!@#$%^& 换颜色，r 彩虹，m 全换成 λ，p 暂停。\n-s 屏保模式，按任意键就退出。手机上点屏幕下方的 q。",
      en: "q or Ctrl+C quits. Keys 0-9 set the speed, !@#$%^& change the color,\nr is rainbow, m turns every character into a lambda, p pauses.\n-s is screensaver mode: any key quits. On a phone, tap the q below.",
    },
    run(args, _stdin, ctx) {
      const parsed = (ctx.mod("cmatrix") as typeof import("./cmatrix.ts")).parseCmatrix(args);
      if ("text" in parsed) return parsed.text;
      ctx.matrix(parsed.opts);
    },
  },

  yes: {
    desc: { zh: "不停地输出 y", en: "output a string repeatedly until killed" },
    usage: { zh: "yes [文字]", en: "yes [string]" },
    man: {
      zh:
        "一直输出 y（或你给的文字），直到 Ctrl+C。\n" +
        "和 GNU yes 一样，先把这一行重复填满 8 KiB 的缓冲区，每次交出一整块。\n" +
        "接 head 时，head 拿够了就不再要，yes 跟着停。\n" +
        "yes | pv > /dev/null 量的是这个页面里一块块交接数据有多快。\n" +
        "每次交的是同一段字符串，中间不拷贝字节，和真管道经过内核拷贝不是一回事。",
      en:
        "Prints y (or the string you give) until Ctrl+C.\n" +
        "Like GNU yes, it fills an 8 KiB buffer with copies of the line and hands\n" +
        "over a whole buffer each time. Piped into head, it stops once head has enough.\n" +
        "yes | pv > /dev/null measures how fast this page hands chunks along a pipe.\n" +
        "Every chunk is the same string and no bytes are copied, unlike a real pipe,\n" +
        "which copies through the kernel.",
    },
    run(args, _stdin, ctx): Stream {
      const line = (args.length ? args.join(" ") : "y") + "\n";
      const chunk = line.repeat(Math.max(1, Math.floor(8192 / line.length)));
      const { signal } = ctx;
      return (async function* () {
        while (!signal.aborted) yield chunk;
      })();
    },
  },
  pv: {
    desc: { zh: "看管道里过了多少数据", en: "monitor the progress of data through a pipe" },
    usage: { zh: "pv [文件...]", en: "pv [file...]" },
    pkg: "pv",
    man: {
      zh:
        "原样传数据，同时在下面一行显示传了多少、用了多久、现在多快。每秒刷新一次。\n" +
        "总量不知道的时候（从管道读），进度条换成来回走的 <=>。\n" +
        "试试 yes | pv > /dev/null，Ctrl+C 停下。",
      en:
        "Passes data through unchanged while a status line shows how much has gone by,\n" +
        "for how long, and how fast. It refreshes once a second. With no known size\n" +
        "(reading a pipe), the bar becomes a bouncing <=>.\n" +
        "Try yes | pv > /dev/null, then Ctrl+C.",
    },
    async run(args, stdin, ctx) {
      const text = await readInput(args, stdin, ctx, "pv");
      return (ctx.mod("pv") as typeof import("./pv.ts")).meter(
        (async function* () {
          yield text;
        })(),
        ctx
      );
    },
    pipe(_args, stdin, ctx) {
      return (ctx.mod("pv") as typeof import("./pv.ts")).meter(stdin, ctx);
    },
  },

  posts: {
    desc: { zh: "列出所有文章", en: "list all articles" },
    usage: { zh: "posts [标签]", en: "posts [tag]" },
    man: {
      zh: "列出文章的标题、日期和标签，按时间倒序。\n给一个标签就只列带那个标签的。\nopen posts/<文件> 打开渲染版。",
      en: "Lists article titles, dates and tags, newest first.\nPass a tag to list only the articles carrying it.\nopen posts/<file> for the rendered version.",
    },
    run(args, _stdin, ctx) {
      if (!ctx.posts.length)
        return ctx.t(
          "还没有文章。往 content/posts/ 里丢一个 .md 就有了。",
          "No articles yet. Drop a .md into content/posts/ and one appears."
        );

      const wanted = args[0]?.toLowerCase();
      const shown = wanted
        ? ctx.posts.filter((p) => p.tags.some((t) => t.toLowerCase() === wanted))
        : ctx.posts;

      if (!shown.length) {
        const all = [...new Set(ctx.posts.flatMap((p) => p.tags))].sort();
        throw new Error(
          ctx.t(
            `posts: 没有标签为 ${args[0]} 的文章。` +
              (all.length ? `现有标签: ${all.join(" ")}` : "还没有任何标签。"),
            `posts: no articles tagged ${args[0]}. ` +
              (all.length ? `Tags in use: ${all.join(" ")}` : "No tags are in use yet.")
          )
        );
      }

      const dateW = Math.max(...shown.map((p) => p.date.length));
      // 标题按显示列数补齐，中文标题后面的列才对得齐
      const titleW = Math.max(...shown.map((p) => displayWidth(p.title)));
      const rows = shown.map((p) => {
        // 路径要留着 —— 那是你接下来要 cat 或 open 的东西
        const head = `${p.date.padEnd(dateW)}  ${padCols(p.title, titleW)}  (posts/${p.slug}.md)`;
        // 文章语言和界面语言不一致时标出来，免得点进去发现读不懂
        const lang = p.lang !== ctx.lang ? `  <${p.lang}>` : "";
        const tags = p.tags.length ? `  [${p.tags.join(" ")}]` : "";
        return head + lang + tags;
      });

      return [
        ...rows,
        "",
        ctx.t("open posts/<文件> 打开渲染版。", "open posts/<file> for the rendered version."),
      ].join("\n");
    },
  },

  open: {
    desc: { zh: "在浏览器里打开文章的渲染版", en: "open an article's rendered page in a new tab" },
    usage: { zh: "open posts/<文章>.md", en: "open posts/<article>.md" },
    man: {
      zh: "在新标签打开文章的渲染版。cat 给的是 markdown 源码。\n只有 posts/ 下的 .md 有渲染版。",
      en: "Opens an article's rendered page in a new tab. cat gives you the markdown source.\nOnly .md files under posts/ have one.",
    },
    run(args, _stdin, ctx) {
      if (!args[0])
        throw new Error(
          ctx.t("open: 用法: open posts/<文章>.md", "open: usage: open posts/<article>.md")
        );
      const segs = resolvePath(ctx.cwd, args[0]);
      const node = getNode(ctx.root, segs);
      if (node === undefined)
        throw new Error(
          ctx.t(`open: ${args[0]}: 没有那个文件或目录`, `open: ${args[0]}: No such file or directory`)
        );
      const inPostsDir =
        segs.length === HOME.length + 2 &&
        [...HOME, "posts"].every((s, i) => segs[i] === s) &&
        segs[segs.length - 1].endsWith(".md");
      if (!inPostsDir)
        throw new Error(
          ctx.t(
            `open: ${args[0]}: 只有 ~/posts/ 里的文章有渲染页`,
            `open: ${args[0]}: only articles under ~/posts/ have a rendered page`
          )
        );
      const url = `/posts/${segs[segs.length - 1].replace(/\.md$/, "")}`;
      ctx.openUrl(url);
      return ctx.t(`已在新标签打开 ${url}`, `Opened ${url} in a new tab`);
    },
  },

  curl: {
    desc: { zh: "取一个 URL 的内容", en: "transfer data from a URL" },
    usage: { zh: "curl <路径>", en: "curl <path>" },
    man: {
      zh:
        "本站的接口：\n" +
        "  curl /api/me                     我的信息\n" +
        "  curl /api/posts                  文章列表\n" +
        "  curl /api/fs/<路径>              任意一个文件\n" +
        "  curl /feed.xml                   RSS\n" +
        "\n" +
        "外站也真的会去请求，但读不读得到不由这台机器决定：浏览器只允许读\n" +
        "那些明确发了 Access-Control-Allow-Origin 的站点。所以\n" +
        "  curl https://wttr.in/tokyo?format=j1     能读（对方放行了）\n" +
        "  curl https://example.com                 读不到（对方没放行）\n" +
        "失败时浏览器不会告诉脚本具体原因，只知道请求没能完成。\n" +
        "输出可以进管道。",
      en:
        "This site's own endpoints:\n" +
        "  curl /api/me                     who I am\n" +
        "  curl /api/posts                  the article list\n" +
        "  curl /api/fs/<path>              any file\n" +
        "  curl /feed.xml                   the RSS feed\n" +
        "\n" +
        "Outside hosts are really requested, but whether the response can be read\n" +
        "is not this machine's call: a browser only lets a page read hosts that\n" +
        "send Access-Control-Allow-Origin. So\n" +
        "  curl https://wttr.in/tokyo?format=j1     works (that host allows it)\n" +
        "  curl https://example.com                 does not (it doesn't)\n" +
        "On failure the browser never tells a script why — only that it failed.\n" +
        "The output pipes.",
    },
    run(args, _stdin, ctx) {
      const target = args.find((a) => !a.startsWith("-"));
      if (!target)
        throw new Error(ctx.t("curl: 用法: curl <地址>", "curl: usage: curl <url>"));
      // 只认 http(s) 和站内绝对路径。file:// 之类浏览器本来也会拒，早点说清楚
      if (!/^https?:\/\//i.test(target) && !target.startsWith("/"))
        throw new Error(`curl: (3) URL rejected: Bad hostname`);
      return ctx.http(target);
    },
  },

  wttr: {
    desc: { zh: "查天气", en: "check the weather" },
    usage: { zh: "wttr [城市]", en: "wttr [city]" },
    man: {
      zh:
        "不给城市就按你的 IP 定位。\n" +
        "\n" +
        "这是本站唯一一条会往站外发请求的命令 —— 它去 wttr.in 取数据，\n" +
        "所以你的 IP 会被那台服务器看到。不想被看到就别敲，或者给一个城市名。\n" +
        "\n" +
        "取回来的是 JSON，排版是这台机器自己做的：wttr.in 的字符画只发给\n" +
        "curl 那类客户端，浏览器去要会得到一整页 HTML。",
      en:
        "With no city, wttr.in locates you by IP.\n" +
        "\n" +
        "This is the only command here that talks to anything outside this site.\n" +
        "It fetches from wttr.in, so that server sees your IP. Pass a city name\n" +
        "if you would rather it didn't, or skip the command.\n" +
        "\n" +
        "The JSON comes from wttr.in; the layout is this machine's own, because\n" +
        "wttr.in only serves its ASCII art to curl-like clients — a browser asking\n" +
        "for it gets a full HTML page.",
    },
    async run(args, _stdin, ctx) {
      const city = args.filter((a) => !a.startsWith("-")).join(" ");
      const url = `https://wttr.in/${encodeURIComponent(city)}?format=j1`;
      let body: string;
      try {
        body = await ctx.http(url);
      } catch {
        throw new Error(
          ctx.t(
            `wttr: 没能拿到 ${city || "你所在位置"} 的天气。地名写错了，或者 wttr.in 这会儿不通。`,
            `wttr: could not get the weather for ${city || "your location"}. Bad place name, or wttr.in is down.`
          )
        );
      }
      try {
        return formatWeather(parseWttr(body), ctx.t, city === "");
      } catch (e) {
        // 地名查不到时 wttr 回的是一行纯文本，原样转达比自己编好
        throw new Error(`wttr: ${e instanceof Error ? e.message : String(e)}`);
      }
    },
  },

  neofetch: {
    desc: { zh: "显示系统信息和头像", en: "show system info and avatar" },
    run(_args, _stdin, ctx): Visual {
      const uptime = Math.floor(performance.now() / 1000);
      // 字段名保持 neofetch 原本的英文 —— 中国开发者的终端里也没人把 Shell 叫"外壳"。
      // 界面动词用英文、叙述用中文，本来就是真实终端的样子。只有值跟着语言走
      const pad = (label: string) => label.padEnd(10);
      return {
        render: "neofetch",
        info: [
          `${ME.user}@${ME.host}`,
          "─".repeat(ME.user.length + ME.host.length + 1),
          pad("OS:") + `${OS_NAME} ${VERSION} ` + ctx.t("(浏览器里的假 Linux)", "(a fake Linux in a browser tab)"),
          pad("Host:") + `${ME.name} — ${pick(ME.title, ctx.lang)}`,
          pad("Shell:") + `${SHELL_NAME} ${VERSION}`,
          pad("Uptime:") + `${uptime}s`,
          pad("Locale:") + `${ctx.lang} ${ctx.t("(lang en 切英文)", "(lang zh for Chinese)")}`,
          pad("Email:") + ME.email,
          pad("GitHub:") + ME.github,
        ],
      };
    },
  },

  // 这两个从家目录读，不管当前 cwd 在哪
  about: {
    desc: { zh: "关于我", en: "about me" },
    run: (_a, _s, ctx) => homeFile(ctx, "about.txt"),
  },
  contact: {
    desc: { zh: "联系方式", en: "how to reach me" },
    run: (_a, _s, ctx) => homeFile(ctx, "contact.txt"),
  },
  whoami: {
    desc: { zh: "显示当前用户", en: "print the current user" },
    run: () => ME.user,
  },
  date: {
    desc: { zh: "显示当前时间", en: "print the current date and time" },
    run: () => new Date().toString(),
  },
  echo: {
    desc: { zh: "回显文本", en: "write arguments to standard output" },
    usage: { zh: "echo <文本...>", en: "echo <text...>" },
    run: (args) => args.join(" "),
  },

  history: {
    desc: { zh: "显示命令历史", en: "show command history" },
    man: {
      zh:
        "编号是给 !n 用的。\n" +
        "  !!        重跑上一条\n" +
        "  !3        重跑第 3 条\n" +
        "  !-2       重跑倒数第 2 条\n" +
        "  !cat      重跑最近一条以 cat 开头的\n" +
        "  Ctrl+R    往回搜历史，再按一次找更早的，Esc 放弃\n" +
        "展开后的命令会照实回显出来 —— 跑的是哪条得看得见。",
      en:
        "The numbers are what !n refers to.\n" +
        "  !!        rerun the last command\n" +
        "  !3        rerun number 3\n" +
        "  !-2       rerun the second from last\n" +
        "  !cat      rerun the most recent one starting with cat\n" +
        "  Ctrl+R    search backwards; press again for an older match, Esc cancels\n" +
        "An expanded command is echoed as expanded — you should see what actually ran.",
    },
    run: (_a, _s, ctx) => ctx.history.map((h, i) => `  ${i + 1}  ${h}`).join("\n"),
  },

  theme: {
    desc: { zh: "切换配色（绿/琥珀）", en: "toggle the color scheme (green/amber)" },
    run: (_a, _s, ctx) => {
      ctx.toggleTheme();
      return ctx.t("主题已切换。", "Theme switched.");
    },
  },

  clear: {
    desc: { zh: "清屏（等同 Ctrl+L）", en: "clear the screen (same as Ctrl+L)" },
    run: (_a, _s, ctx) => ctx.clear(),
  },

  uname: {
    desc: { zh: "显示系统信息", en: "print system information" },
    usage: { zh: "uname [-a]", en: "uname [-a]" },
    man: {
      zh: "版本号是这份代码的 commit hash，不是编的。",
      en: "The version is this code's commit hash, not a made-up number.",
    },
    async run(args, _stdin, ctx) {
      return unameLine(await ctx.machine(), args.includes("-a"));
    },
  },

  free: {
    desc: { zh: "显示内存用量", en: "show memory usage" },
    man: {
      zh:
        "Mem 来自 navigator.deviceMemory，Heap 来自 performance.memory。\n" +
        "这两个只有 Chromium 系的浏览器肯说，Safari 上会是 null ——\n" +
        "写 null 而不是填一个看着合理的数字，因为后者是编的。",
      en:
        "Mem comes from navigator.deviceMemory, Heap from performance.memory.\n" +
        "Only Chromium-based browsers report either, so Safari shows null.\n" +
        "Null rather than a plausible-looking number, because that would be invented.",
    },
    run: async (_a, _s, ctx) => freeTable(await ctx.machine()),
  },

  df: {
    desc: { zh: "显示磁盘用量", en: "report filesystem disk space usage" },
    usage: { zh: "df [-h]", en: "df [-h]" },
    man: {
      zh:
        "这台机器只有一块盘：浏览器分给本站的存储配额。\n" +
        "命令历史、语言、主题和装过的包都在上面，所以 Used 会随你的使用变。\n" +
        "配额各家不同 —— 实测 Chrome 3 G、Safari 1 G。",
      en:
        "This machine has one disk: the storage quota the browser grants this site.\n" +
        "Command history, language, theme and installed packages live on it, so Used moves.\n" +
        "The quota differs by browser — measured 3 G on Chrome, 1 G on Safari.",
    },
    run: async (_a, _s, ctx) => dfTable(await ctx.machine(), absPath(HOME)),
  },

  htop: {
    desc: { zh: "交互式进程查看器", en: "interactive process viewer" },
    pkg: "htop",
    man: {
      zh:
        "ps 的活图版，每秒刷新。列出的还是那些真在跑的定时器 ——\n" +
        "敲 sl 或 donut 之后在这儿看得到它们出现，跑完自己消失。\n" +
        "\n" +
        "  ↑↓ / jk   选进程     F9 / K    杀掉选中的\n" +
        "  q / F10   退出\n" +
        "\n" +
        "少了几列是故意的：每进程 CPU%、VIRT/RES、load average、swap\n" +
        "浏览器都给不了，填上去的任何数字都是编的。\n" +
        "CPU 那条量的是主线程的事件循环延迟 —— 那是这里唯一量得到的「忙」。",
      en:
        "ps as a live picture, refreshed every second. The entries are still the\n" +
        "timers that are really running: start sl or donut and watch them appear\n" +
        "here and leave on their own.\n" +
        "\n" +
        "  Up/Down, jk   select      F9 / K    kill the selected process\n" +
        "  q / F10       quit\n" +
        "\n" +
        "Several columns are missing on purpose. Per-process CPU%, VIRT/RES, load\n" +
        "average and swap are things a browser does not report, so any number there\n" +
        "would be invented. The CPU bar measures event-loop lag on the main thread,\n" +
        "which is the only kind of busy that is measurable here.",
    },
    run: (_a, _s, ctx) => ctx.monitor(),
  },

  git: {
    desc: { zh: "看这个站自己的提交历史", en: "this site's own commit history" },
    usage: { zh: "git log [-n 条数]", en: "git log [-n count]" },
    man: {
      zh:
        "只有 log 一个子命令 —— 这里没有工作区，别的子命令没有意义。\n" +
        "列的是你正在看的这个站真实的提交，从 GitHub API 取的。\n" +
        "数据停在 npm run github 那一刻，不会自己更新，所以末尾写了抓取日期。",
      en:
        "log is the only subcommand — there is no working tree here, so the rest\n" +
        "would be meaningless. The commits are the real history of the site you are\n" +
        "looking at, from the GitHub API. It is frozen at the moment npm run github\n" +
        "ran, which is why the fetch date is printed at the end.",
    },
    run(args, _stdin, ctx) {
      if (args[0] !== "log")
        throw new Error(
          ctx.t(`git: '${args[0] ?? ""}' 不是这里支持的命令，只有 log`, `git: '${args[0] ?? ""}' is not a command here; only log`)
        );
      const { n } = takeNum(args.slice(1), 10);
      const shown = gitlog.commits.slice(0, Math.max(1, n));
      // 作者列按最长的那个撑开 —— 写死宽度会被 dependabot[bot] 顶爆
      const w = Math.max(...shown.map((c) => displayWidth(c.author))) + 2;
      const rows = shown.map(
        (c) => `${c.sha}  ${c.date}  ${padCols(c.author, w)}${c.subject}`
      );
      return [
        ...rows,
        "",
        ctx.t(
          `抓取于 ${gitlog.fetchedAt.slice(0, 10)} · 数据来自 GitHub API`,
          `Fetched ${gitlog.fetchedAt.slice(0, 10)} · from the GitHub API`
        ),
      ].join("\n");
    },
  },

  pbcopy: {
    desc: { zh: "把标准输入复制到剪贴板", en: "copy standard input to the clipboard" },
    man: {
      zh:
        "真的写进你的剪贴板，不是显示一句「已复制」。\n" +
        "  cat contact.txt | pbcopy\n" +
        "浏览器可能会拦（需要页面处于前台且是你主动触发的），拦了会照实说。",
      en:
        "Really writes your clipboard rather than printing a copied line.\n" +
        "  cat contact.txt | pbcopy\n" +
        "Browsers can refuse — the page must be focused and the action yours. If it\n" +
        "is refused, that is what you get told.",
    },
    async run(_args, stdin, ctx) {
      if (stdin === null)
        throw new Error(ctx.t("pbcopy: 用管道喂给它", "pbcopy: pipe something into it"));
      await ctx.clipboard(stdin);
      return ctx.t(`已复制 ${[...stdin].length} 个字符到剪贴板。`, `Copied ${[...stdin].length} characters to the clipboard.`);
    },
  },

  ping: {
    desc: { zh: "测到本站的往返时延", en: "measure the round trip to this site" },
    usage: { zh: "ping [次数]", en: "ping [count]" },
    man: {
      zh:
        "量的是 HTTP 往返，不是 ICMP —— 浏览器发不了 ICMP 包，说成 ping 只是借个名字。\n" +
        "只能测本站：跨站请求的时间浏览器不让脚本看。\n" +
        "数字是 performance.now() 前后差出来的，真的。",
      en:
        "This measures an HTTP round trip, not ICMP — a browser cannot send ICMP, so\n" +
        "the name is borrowed. Only this site can be measured; timings for other\n" +
        "origins are not visible to a script.\n" +
        "The numbers come from performance.now() around the request, so they are real.",
    },
    async run(args, _stdin, ctx) {
      const count = Math.max(1, Math.min(10, Number(args[0]) || 4));
      const times: number[] = [];
      for (let i = 0; i < count; i++) times.push(await ctx.probe("/api/me"));
      const lines = times.map(
        (ms, i) => `64 bytes from ${ME.host} (127.0.0.1): icmp_seq=${i + 1} time=${ms.toFixed(1)} ms`
      );
      const min = Math.min(...times);
      const max = Math.max(...times);
      const avg = times.reduce((a, b) => a + b, 0) / times.length;
      return [
        `PING ${ME.host} (127.0.0.1): 56 data bytes`,
        ...lines,
        "",
        `--- ${ME.host} ping statistics ---`,
        `${count} packets transmitted, ${count} received, 0% packet loss`,
        `round-trip min/avg/max = ${min.toFixed(1)}/${avg.toFixed(1)}/${max.toFixed(1)} ms`,
      ].join("\n");
    },
  },

  ps: {
    desc: { zh: "列出正在运行的进程", en: "list running processes" },
    man: {
      zh:
        "这台机器上真在跑的东西：1 号是 shell 自己，其余是动画的定时器。\n" +
        "敲 sl 或 donut 之后再看一次，它们会出现在这里 —— 然后可以 kill 掉。\n" +
        "ELAPSED 是真实运行时长；不显示 TIME，因为 CPU 时间在浏览器里量不到。",
      en:
        "What is actually running here: PID 1 is the shell itself, the rest are\n" +
        "animation timers. Run sl or donut and look again — they show up, and\n" +
        "they can be killed.\n" +
        "ELAPSED is real. TIME is absent because CPU time is not measurable here.",
    },
    run: (_a, _s, ctx) => psTable(ctx.procs, ctx.now()),
  },

  kill: {
    desc: { zh: "终止一个进程", en: "terminate a process" },
    usage: { zh: "kill [-9] <pid>", en: "kill [-9] <pid>" },
    man: {
      zh:
        "真的把那个定时器停掉 —— 火车会当场停住，圆环会停止旋转。\n" +
        "1 号进程杀不掉，除非 -9。那样的话后果自负。",
      en:
        "Really stops that timer — the train halts, the torus stops turning.\n" +
        "PID 1 refuses to die unless you insist with -9. That goes how you would expect.",
    },
    run(args, _stdin, ctx) {
      const force = args.includes("-9");
      const target = args.find((a) => !a.startsWith("-"));
      if (!target) throw new Error(ctx.t("kill: 用法: kill [-9] <pid>", "kill: usage: kill [-9] <pid>"));

      const pid = Number(target);
      if (!Number.isInteger(pid))
        throw new Error(`kill: ${target}: ${ctx.t("参数必须是进程号", "arguments must be process IDs")}`);

      // 真 Linux 里 init 杀不掉；硬来的话内核会 panic，那就照做
      if (pid === INIT_PID) {
        if (!force) throw new Error(`kill: (${pid}) - ${ctx.t("不允许的操作", "Operation not permitted")}`);
        ctx.panic("Kernel panic - not syncing: Attempted to kill init!");
        return;
      }

      if (!ctx.procs.some((p) => p.pid === pid))
        throw new Error(`kill: (${pid}) - ${ctx.t("没有那个进程", "No such process")}`);
      ctx.kill(pid);
    },
  },

  apt: {
    desc: { zh: "包管理器", en: "package manager" },
    usage: {
      zh: "apt <list|install|remove|purge> [包名]",
      en: "apt <list|install|remove|purge> [package]",
    },
    man: {
      zh:
        "装东西要 root，所以是 sudo apt install <包>。\n" +
        "装的是真东西：获取: 那一行的地址浏览器能打开，curl 也取得到，\n" +
        "字节数就是那个文件的大小。程序包本身就是一个 ES 模块，装它 = 取它。\n" +
        "装完命令才会出现在 help 和 Tab 补全里，remove 之后它们真的又消失。\n" +
        "输出跟着站点语言走 —— 真 apt 也是 gettext 本地化的，译文取自 Debian 的 zh_CN.po。\n" +
        "没有 uninstall 这个子命令，真 apt 也没有。",
      en:
        "Installing needs root, so it is sudo apt install <package>.\n" +
        "The download is real: the Get: address opens in a browser, curl reaches it,\n" +
        "and the byte count is that file's size. A program package IS an ES module,\n" +
        "so installing it and fetching it are the same act.\n" +
        "A package's commands appear in help and Tab completion only once it is\n" +
        "installed, and genuinely disappear again after remove.\n" +
        "Output follows the site language: real apt is gettext-localized too.",
    },
    async run(args, _stdin, ctx) {
      const [sub, name] = args.filter((a) => !a.startsWith("-"));
      const { t } = ctx;
      const flags = args.filter((a) => a.startsWith("-"));

      // 不带命令、apt help、-h 都是帮助页；-v 只打第一行。照 apt 2.7.14 的 ShowCommonHelp
      if (flags.includes("-v") || flags.includes("--version")) return aptVersion();
      if (!sub || sub === "help" || flags.includes("-h") || flags.includes("--help"))
        return aptHelp(ctx.lang);

      if (sub === "moo") {
        const moos = args.slice(args.indexOf("moo") + 1).filter((a) => a.toLowerCase() === "moo").length;
        // -q 一次加一级，-qq 两级，--quiet 一级
        const quiet = flags.reduce((n, f) => n + (f === "--quiet" ? 1 : /^-q+$/.test(f) ? f.length - 1 : 0), 0);
        return aptMoo(moos, quiet, new Date());
      }

      if (sub === "list") {
        return [
          t("正在列表... 完成", "Listing... Done"),
          ...Object.entries(PACKAGES).map(
            ([n, p]) =>
              `${n}/stable ${p.version} all` +
              (ctx.pkgs.has(n) ? t(" [已安装]", " [installed]") : "") +
              `\n  ${pick(p.desc, ctx.lang)}`
          ),
        ].join("\n");
      }

      // 真 apt 对不认识的子命令就这一行 —— 所以 apt uninstall 会得到
      // "无效的操作 uninstall"，因为 uninstall 本来就不是 apt 的词
      const removing = sub === "remove" || sub === "purge";
      if (sub !== "install" && !removing)
        throw new Error(t(`E: 无效的操作 ${sub ?? ""}`, `E: Invalid operation ${sub ?? ""}`));

      if (!name)
        throw new Error(
          t(
            `E: 必须为 ${sub} 命令明确给出至少一个软件包`,
            `E: Must specify at least one package to ${sub}`
          )
        );
      if (!Object.hasOwn(PACKAGES, name))
        throw new Error(t(`E: 无法定位软件包 ${name}`, `E: Unable to locate package ${name}`));

      // 真 apt 拿不到 dpkg 锁就是这两行。它同时也在教你下次加 sudo
      if (!ctx.asRoot)
        throw new Error(
          t(
            "E: 无法打开锁文件 /var/lib/dpkg/lock-frontend - open (13: 权限不够)\n" +
              "E: 无法获取 dpkg 前端锁 (/var/lib/dpkg/lock-frontend)，请查看您是否正以 root 用户运行？",
            "E: Could not open lock file /var/lib/dpkg/lock-frontend - open (13: Permission denied)\n" +
              "E: Unable to acquire the dpkg frontend lock (/var/lib/dpkg/lock-frontend), are you root?"
          )
        );

      const pkg = PACKAGES[name];
      const head = [
        t("正在读取软件包列表... 完成", "Reading package lists... Done"),
        t("正在分析软件包的依赖关系树... 完成", "Building dependency tree... Done"),
        t("正在读取状态信息... 完成", "Reading state information... Done"),
      ];
      /** apt 的统计行由两个片段拼出来，照它的拼法来 */
      const tally = (add: number, del: number) =>
        t(
          `升级了 0 个软件包，新安装了 ${add} 个软件包，要卸载 ${del} 个软件包，有 0 个软件包未被升级。`,
          `0 upgraded, ${add} newly installed, ${del} to remove and 0 not upgraded.`
        );

      if (removing) {
        if (!ctx.pkgs.has(name))
          return [
            ...head,
            t(`软件包 ${name} 未安装，所以不会被卸载`, `Package '${name}' is not installed, so not removed`),
            tally(0, 0),
          ].join("\n");

        ctx.uninstall(name);
        return [
          ...head,
          t("下列软件包将被【卸载】：", "The following packages will be REMOVED:"),
          `  ${name}`,
          tally(0, 1),
          t(
            `解压缩后将会空出 ${aptSize(pkg.installedSize)} 的空间。`,
            `After this operation, ${aptSize(pkg.installedSize)} disk space will be freed.`
          ),
          t(`正在卸载 ${name} (${pkg.version}) ...`, `Removing ${name} (${pkg.version}) ...`),
        ].join("\n");
      }

      if (ctx.pkgs.has(name))
        return [
          t(`${name} 已经是最新版 (${pkg.version})。`, `${name} is already the newest version (${pkg.version}).`),
          tally(0, 0),
        ].join("\n");

      const { bytes, ms } = await ctx.install(name);
      // 速率是真算的：0 毫秒时按 1 毫秒算，免得除出 Infinity
      const rate = Math.round(bytes / Math.max(ms, 1));
      const file = pkg.path.split("/").pop();
      const size = aptSize(bytes);

      return [
        ...head,
        t("下列【新】软件包将被安装：", "The following NEW packages will be installed:"),
        `  ${name}`,
        tally(1, 0),
        t(`需要下载 ${size} 的归档。`, `Need to get ${size} of archives.`),
        t(
          `解压缩后会消耗 ${aptSize(pkg.installedSize)} 的额外空间。`,
          `After this operation, ${aptSize(pkg.installedSize)} of additional disk space will be used.`
        ),
        `${t("获取", "Get")}:1 ${SITE_URL}${pkg.path} ${name} all ${pkg.version} [${size}]`,
        t(
          `已下载 ${size}，耗时 ${(ms / 1000).toFixed(0)}秒 (${rate.toLocaleString("en-US")} kB/s)`,
          `Fetched ${size} in ${(ms / 1000).toFixed(0)}s (${rate.toLocaleString("en-US")} kB/s)`
        ),
        t(`正在选中未选择的软件包 ${name}。`, `Selecting previously unselected package ${name}.`),
        t(`准备解压 .../${file}  ...`, `Preparing to unpack .../${file} ...`),
        t(`正在解压 ${name} (${pkg.version}) ...`, `Unpacking ${name} (${pkg.version}) ...`),
        t(`正在设置 ${name} (${pkg.version}) ...`, `Setting up ${name} (${pkg.version}) ...`),
      ].join("\n");
    },
  },

  figlet: {
    desc: { zh: "把文本变成大号字符画", en: "make large letters out of ordinary text" },
    usage: { zh: "figlet <文本...>", en: "figlet <text...>" },
    pkg: "figlet",
    man: {
      zh: "没给文本就读标准输入，所以 whoami | figlet 是成立的。\n字体是装包时下载的那个 .flf，渲染和真 figlet 逐字符一致。",
      en: "With no text, reads standard input — so whoami | figlet works.\nThe font is the .flf downloaded at install time; output matches real figlet exactly.",
    },
    run(args, stdin, ctx) {
      const text = args.length ? args.join(" ") : (stdin ?? "").trim();
      if (!text)
        throw new Error(
          ctx.t("figlet: 给点文字（或用管道喂给它）", "figlet: give it some text (or pipe something in)")
        );
      return renderFiglet(text, getFont(ctx.pkgs.get("figlet")!));
    },
  },

  // ---------- 彩蛋 ----------
  donut: {
    desc: { zh: "转一个甜甜圈", en: "spin a donut" },
    hidden: true,
    man: {
      zh: "一个三维圆环，投影成字符。旋转、透视、明暗、遮挡都是真算的，\n没有用任何图形库。转十几秒停住。",
      en: "A three-dimensional torus projected onto characters. The rotation,\nperspective, shading and occlusion are all computed; no graphics library\nis involved. It spins for a few seconds and then holds still.",
    },
    run: (): Visual => ({ render: "donut" }),
  },

  sl: {
    desc: { zh: "一列火车经过", en: "a steam locomotive passes by" },
    hidden: true,
    man: {
      zh: "把 ls 打成 sl 的时候会看到它。没有别的用途。",
      en: "What you get for typing sl instead of ls. It has no other purpose.",
    },
    run: (): Visual => ({ render: "sl" }),
  },
  sudo: {
    desc: { zh: "以另一个用户身份执行命令", en: "execute a command as another user" },
    hidden: true,
    run(args, stdin, ctx) {
      if (args.join(" ").includes("rm -rf"))
        throw new Error(
          ctx.t("nice try. 这个网站可是我一行行写的。", "nice try. I wrote this site line by line.")
        );
      // apt 是唯一借得到 root 的命令 —— 装包本来就该要权限，其余照旧不在 sudoers 里
      const [name, ...rest] = args;
      if (name === "apt") return COMMANDS.apt.run(rest, stdin, { ...ctx, asRoot: true });
      // sudo 1.9.15（noble 的版本）已经去掉了"此事将被报告"。中文取自 sudoers 的 zh_CN.po。
      // 真 sudo 在这之前会先问密码；Debian 编译时关掉了 lecture，所以没有那段"三条守则"
      throw new Error(
        ctx.t(`${ME.user} 未出现在 sudoers 文件中。`, `${ME.user} is not in the sudoers file.`)
      );
    },
  },
  vim: {
    desc: { zh: "文本编辑器", en: "text editor" },
    usage: { zh: "vim [文件]", en: "vim [file]" },
    pkg: "vim",
    man: {
      zh:
        "真的能编辑，但保存不了 —— 这台机器的文件系统是只读的，:w 会给你\n" +
        "E45，和真 vim 打开只读文件时一模一样。改归改，落不了盘。\n" +
        "\n" +
        "  h j k l   移动          w / b     按词前后跳\n" +
        "  0 / $     行首 / 行尾   gg / G    文件头 / 文件尾\n" +
        "  i a I A   进插入模式    o / O     下方 / 上方开新行\n" +
        "  x / dd    删字符 / 删行 u         撤销\n" +
        "  Esc       回普通模式    :q :q!    退出\n" +
        "\n" +
        "插入模式支持输入法，中文照常打。",
      en:
        "It really edits, and it really cannot save: the filesystem here is\n" +
        "read-only, so :w answers E45 exactly as vim does on a read-only file.\n" +
        "Changes are real; they just never reach a disk.\n" +
        "\n" +
        "  h j k l   move          w / b     word forward / back\n" +
        "  0 / $     line ends     gg / G    top / bottom\n" +
        "  i a I A   insert mode   o / O     open line below / above\n" +
        "  x / dd    delete        u         undo\n" +
        "  Esc       normal mode   :q :q!    quit\n" +
        "\n" +
        "Insert mode accepts IME input.",
    },
    async run(args, stdin, ctx) {
      const file = args.find((a) => !a.startsWith("-"));
      // 没给文件也没有 stdin 时开一个空缓冲区，和真 vim 一样
      const text = file || stdin !== null ? await readInput(args, stdin, ctx, "vim") : "";
      ctx.edit(text, file ?? "[No Name]");
    },
  },
  ":q": {
    desc: { zh: "退出 vim", en: "quit vim" },
    hidden: true,
    run: (_a, _s, ctx) => ctx.t("好孩子。", "Good. You are free."),
  },
  exit: {
    desc: { zh: "退出 shell", en: "exit the shell" },
    hidden: true,
    run: (_a, _s, ctx) =>
      ctx.t(
        "这是浏览器，关不掉的。试试 Cmd+W？(别真关啊)",
        "This is a browser. There is no exit. Try Cmd+W — actually, please don't."
      ),
  },
  rm: {
    desc: { zh: "删除文件", en: "remove files" },
    hidden: true,
    run: (_a, _s, ctx) => {
      throw new Error(
        ctx.t(
          "rm: 权限不够。这里的一切都是只读的回忆。",
          "rm: Permission denied. Everything here is a read-only memory."
        )
      );
    },
  },
};

/** 没装的包里的命令等于不存在：查不到、help 里没有、Tab 也补不出来 */
export function available(cmd: Cmd, pkgs: Map<string, string>): boolean {
  return !cmd.pkg || pkgs.has(cmd.pkg);
}

/** 补全用：非隐藏且已可用的命令名 + 别名。别名也该能 Tab 补出来，否则等于没有 */
export function visibleCommands(pkgs: Map<string, string>): string[] {
  return [
    ...Object.keys(COMMANDS).filter((n) => !COMMANDS[n].hidden && available(COMMANDS[n], pkgs)),
    ...Object.keys(ALIASES),
  ].sort();
}

/** apt -v。架构写 all：这个站上的包全是架构无关的，apt list 里也是 all */
const aptVersion = () => "apt 2.7.14 (all)";

/**
 * apt 不带命令时的帮助页。结构照 apt 2.7.14 的 ShowCommonHelp，中文逐句取自同版本的 zh_CN.po。
 * 最后一行用 std::setw(70) 右对齐，setw 数的是字节 —— 中文那行一个汉字算 3，所以会比英文那行更靠右
 */
function aptHelp(lang: Lang): string {
  const zh = lang === "zh";
  const cmds: [string, string, string][] = [
    ["list", "list packages based on package names", "根据名称列出软件包"],
    ["search", "search in package descriptions", "搜索软件包描述"],
    ["show", "show package details", "显示软件包细节"],
    ["install", "install packages", "安装软件包"],
    ["reinstall", "reinstall packages", "重新安装软件包"],
    ["remove", "remove packages", "移除软件包"],
    ["autoremove", "automatically remove all unused packages", "卸载所有自动安装且不再使用的软件包"],
    ["update", "update list of available packages", "更新可用软件包列表"],
    ["upgrade", "upgrade the system by installing/upgrading packages", "通过 安装/升级 软件来更新系统"],
    ["full-upgrade", "upgrade the system by removing/installing/upgrading packages", "通过 卸载/安装/升级 来更新系统"],
    ["edit-sources", "edit the source information file", "编辑软件源信息文件"],
    ["satisfy", "satisfy dependency strings", "使系统满足依赖关系字符串"],
  ];
  const usage = zh
    ? "用法： apt [选项] 命令\n\n命令行软件包管理器 apt 提供软件包搜索，管理和信息查询等功能。\n它提供的功能与其他 APT 工具相同（像 apt-get 和 apt-cache），\n但是默认情况下被设置得更适合交互。"
    : "Usage: apt [options] command\n\napt is a commandline package manager and provides commands for\nsearching and managing as well as querying information about packages.\nIt provides the same functionality as the specialized APT tools,\nlike apt-get and apt-cache, but enables options more suitable for\ninteractive use by default.";
  const see = zh ? "参见 apt(8) 以获取更多关于可用命令的信息。" : "See apt(8) for more information about the available commands.";
  const conf = zh
    ? "程序配置选项及语法都已经在 apt.conf(5) 中阐明。\n欲知如何配置软件源，请参阅 sources.list(5)。\n软件包及其版本偏好可以通过 apt_preferences(5) 来设置。\n关于安全方面的细节可以参考 apt-secure(8)."
    : "Configuration options and syntax is detailed in apt.conf(5).\nInformation about how to configure sources can be found in sources.list(5).\nPackage and version choices can be expressed via apt_preferences(5).\nSecurity details are available in apt-secure(8).";
  const cow = zh ? "本 APT 具有超级牛力。" : "This APT has Super Cow Powers.";
  const bytes = new TextEncoder().encode(cow).length;
  return [
    aptVersion(),
    usage,
    "",
    zh ? "常用命令：" : "Most used commands:",
    ...cmds.map(([c, en, z]) => `  ${c} - ${zh ? z : en}`),
    "",
    see,
    conf,
    " ".repeat(70 - bytes) + cow,
  ].join("\n");
}

// 管道执行器：把 "a | b | c" 串起来跑。纯逻辑，见 shell.test.mts
import { ALIASES, available, COMMANDS, type Ctx, type Visual } from "./commands.ts";
import { collect, drain, Interrupt, isStream, type Stream } from "./stream.ts";
import { resolvePath } from "./fs.ts";
import { SHELL_NAME } from "../site/me.ts";

export type ExecResult = {
  /** string 可进管道；Visual 只能是最后一环；Stream 由终端边读边显示；undefined 表示无输出 */
  output?: string | Visual | Stream;
  error?: string;
  /** 按了 Ctrl+C */
  interrupted?: boolean;
};

/** 没被引号包住的 >。和引号里的 ">" 区分开，echo ">" 照样能打出一个大于号 */
export const REDIRECT = "\u0000>";

/**
 * 把整行切成若干阶段，每阶段一组 token。引号里的空格和 | 都不算分隔符。
 *
 * 以前是 split("|") 再 split(/\s+/)，于是 cut -d\' \' 和 tr \' \' \'\\n\' 这类
 * 最常见的用法根本表达不了 —— 空格分隔符写不出来。加了 cut/tr 之后
 * 引号从"可以不做"变成了必须做
 */
export function tokenize(input: string): string[][] {
  const stages: string[][] = [];
  let tokens: string[] = [];
  let cur = "";
  let started = false; // 认得出 \'\' 这种空参数
  let quote: '"' | "'" | null = null;

  const endToken = () => {
    if (started) tokens.push(cur);
    cur = "";
    started = false;
  };

  for (const ch of input) {
    if (quote) {
      if (ch === quote) quote = null;
      else cur += ch;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      started = true;
      continue;
    }
    if (ch === "|") {
      endToken();
      stages.push(tokens);
      tokens = [];
      continue;
    }
    if (ch === ">") {
      // >> 和 > 在这里是一回事：文件系统只读，追加和覆盖都写不进去
      if (tokens[tokens.length - 1] !== REDIRECT || started) {
        endToken();
        tokens.push(REDIRECT);
      }
      continue;
    }
    if (/\s/.test(ch)) {
      endToken();
      continue;
    }
    cur += ch;
    started = true;
  }
  endToken();
  stages.push(tokens);
  return stages;
}

export async function execute(input: string, ctx: Omit<Ctx, "piped">): Promise<ExecResult> {
  const stages = tokenize(input);
  let stdin: string | Stream | null = null;
  let output: string | Visual | Stream | undefined;

  try {
    // 重定向只认最后一段末尾的 > 文件。bash 先打开文件再跑命令，所以打不开就一条都不跑
    const last = stages[stages.length - 1];
    const at = last.indexOf(REDIRECT);
    let toNull = false;
    if (at >= 0) {
      const target = last[at + 1];
      if (target === undefined)
        throw new Error(ctx.t(`${SHELL_NAME}: 未预期的记号 "newline" 附近有语法错误`, `${SHELL_NAME}: syntax error near unexpected token \`newline'`));
      if (resolvePath(ctx.cwd, target).join("/") !== "dev/null")
        throw new Error(ctx.t(`${SHELL_NAME}: ${target}: 只读文件系统`, `${SHELL_NAME}: ${target}: Read-only file system`));
      toNull = true;
      last.splice(at, 2);
    }

    for (let i = 0; i < stages.length; i++) {
      // 别名在查命令之前展开，只认第一个词 —— 和真 shell 一样。
      // 所以 ll 会变成 ls -l，再和用户自己给的参数拼起来
      // 查表一律用 hasOwn：`ALIASES["__proto__"]` 走原型链会取到 Object.prototype，
      // 再 .split 就抛一个泄漏内部实现的 TypeError，而不是"未找到命令"
      const tokens = [...stages[i]];
      if (tokens[0] && Object.hasOwn(ALIASES, tokens[0]))
        tokens.splice(0, 1, ...ALIASES[tokens[0]].split(/\s+/));

      const [name, ...args] = tokens;
      if (!name)
        throw new Error(ctx.t("语法错误：管道旁边缺少命令", "syntax error: missing command near |"));
      const found = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : undefined;
      const cmd = found && available(found, ctx.pkgs) ? found : undefined;
      if (!cmd) {
        // 命令存在但包没装 —— 照抄 Ubuntu 的 command-not-found（23.04.0），
        // 它顺带就是这套包管理的发现机制，不需要在 help 里另外打广告。
        // 它走 gettext，中文取自它自带的 zh_CN.po；两行之间没有空行
        if (found?.pkg)
          throw new Error(
            ctx.t(
              `找不到命令 “${name}”，但可以通过以下软件包安装它：`,
              `Command '${name}' not found, but can be installed with:`
            ) + `\nsudo apt install ${found.pkg}`
          );
        throw new Error(
          ctx.t(
            `${name}: 未找到命令。输入 help 查看可用命令。`,
            `${name}: command not found. Type help to see what works.`
          )
        );
      }

      const isLast = i === stages.length - 1;
      // 输出进了 /dev/null 也不是终端，lolcat 这类命令看的就是这个
      const sub = { ...ctx, piped: !isLast || toNull };
      // 上游给的是流：读得了流的命令直接接，读不了的先收成字符串
      if (isStream(stdin) && !cmd.pipe) stdin = await collect(stdin, ctx.signal, name);
      // 读文件的命令是 async，只看结构的是同步 —— await 对两者都成立
      output =
        (await (isStream(stdin) ? cmd.pipe!(args, stdin, sub) : cmd.run(args, stdin, sub))) ?? undefined;

      if (!isLast) {
        if (typeof output !== "string" && !isStream(output))
          throw new Error(
            ctx.t(`${name}: 输出不是文本，不能接管道`, `${name}: output is not text, cannot pipe it`)
          );
        stdin = output;
      }
    }
    if (toNull) {
      if (isStream(output)) await drain(output, ctx.signal);
      return {};
    }
    return { output };
  } catch (e) {
    if (e instanceof Interrupt) return { interrupted: true };
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

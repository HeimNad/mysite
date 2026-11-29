// make 包。Ubuntu 桌面版默认不装 make，所以这里也得先 apt install make。
//
// 这台机器上没有 Makefile（文件系统只读，content/ 里也没有），所以 make 能做的
// 只有两件事：什么都不给就说找不到 makefile，给了目标就说没有规则。
// make love 的笑话就是第二种。
//
// 格式照 make 4.3 的 fatal()："make: *** " + 消息 + ".  Stop."
// 中文取自 make 4.2.93（4.3 的候选版）的 zh_CN.po，4.3 发布时带的就是这份译文

import type { Lang } from "../site/i18n.ts";

const MSG = {
  en: {
    noTargets: "No targets specified and no makefile found",
    noRule: (t: string) => `No rule to make target '${t}'`,
    stop: ".  Stop.",
  },
  zh: {
    noTargets: "没有指明目标并且找不到 makefile",
    noRule: (t: string) => `没有规则可制作目标“${t}”`,
    stop: "。 停止。",
  },
};

/** make 失败时退出码是 2，这里用抛错表示，终端会把它打成红色 */
export function make(args: string[], lang: Lang): never {
  const m = MSG[lang];
  // 选项先跳过，第一个不以 - 开头的就是目标
  const target = args.find((a) => !a.startsWith("-"));
  throw new Error(`make: *** ${target === undefined ? m.noTargets : m.noRule(target)}${m.stop}`);
}

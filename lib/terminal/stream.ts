// 流式管道。大多数命令一次性返回整段文本，但 yes 这种停不下来的、seq 1000000000
// 这种太大的，只能一块一块地给，下游要多少取多少。
//
// head 拿够了行就不再要，生成器随之结束 —— 这就是真管道里的 SIGPIPE。
// 读不了流的命令（sort、grep……）由 shell 先把流收成字符串再交给它们。
//
// 跑满 8ms 就让出一次主线程。不让的话整个页面卡死，连 Ctrl+C 的按键都收不到

export type Stream = AsyncIterable<string>;

/** Ctrl+C。shell 和终端看到它就打一个 ^C，不当成报错 */
export class Interrupt extends Error {
  constructor() {
    super("^C");
  }
}

export const isStream = (x: unknown): x is Stream =>
  typeof x === "object" && x !== null && Symbol.asyncIterator in x;

/** 返回一个函数：距上次让出超过 8ms 才真的让一次，否则立刻返回 */
export function pacer(): () => Promise<void> {
  let last = performance.now();
  return async () => {
    if (performance.now() - last < 8) return;
    await new Promise((r) => setTimeout(r, 0));
    last = performance.now();
  };
}

/**
 * 逐块读流。each 返回 false 表示够了，读到这里就停，上游生成器跟着结束。
 * 中途按了 Ctrl+C 就抛 Interrupt
 */
export async function pump(s: Stream, signal: AbortSignal, each: (chunk: string) => boolean | void): Promise<void> {
  const breathe = pacer();
  for await (const chunk of s) {
    if (signal.aborted) throw new Interrupt();
    if (each(chunk) === false) return;
    await breathe();
    if (signal.aborted) throw new Interrupt();
  }
}

/** 收成字符串的上限。超过之后接着读（真命令也会一直读下去），但不再存 */
const CAP = 16 * 1024 * 1024;

/**
 * 给读不了流的命令用。有限的流照常收完；无限的（yes）会一直读到 Ctrl+C，
 * 和真的 yes | sort 一样永远等不到输出。读完了却超过上限，就照 GNU 的说法报内存耗尽
 */
export async function collect(s: Stream, signal: AbortSignal, name: string): Promise<string> {
  const parts: string[] = [];
  let size = 0;
  let over = false;
  await pump(s, signal, (chunk) => {
    if (over) return;
    size += chunk.length;
    if (size > CAP) over = true;
    else parts.push(chunk);
  });
  if (over) throw new Error(`${name}: memory exhausted`);
  return parts.join("");
}

/** 丢进 /dev/null：读完（或读到 Ctrl+C），什么都不留 */
export const drain = (s: Stream, signal: AbortSignal) => pump(s, signal, () => {});

---
title: 管道是怎么实现的
date: 2026-07-29
tags: 终端, Next.js
---

# 管道是怎么实现的

这个站的终端支持管道：

```
heimnad@web:~$ cat skills.txt | grep Language | wc -l
3
```

每条命令的 `run` 返回一段文本，不直接写到屏幕上。shell 把输入按 `|` 切成几段，依次执行，上一段的返回值就是下一段的 stdin：

```ts
for (let i = 0; i < stages.length; i++) {
  const [name, ...args] = stages[i];
  const isLast = i === stages.length - 1;
  output = await COMMANDS[name].run(args, stdin, { ...ctx, piped: !isLast });
  if (!isLast) stdin = output;
}
```

这是简化过的版本。`lib/terminal/shell.ts` 里的完整代码还处理了别名展开、未安装的软件包和报错。

`piped` 告诉命令它的输出会不会交给下一条。`ls` 用它决定排版：接管道时一行一个文件，直接显示时排成一行。

`neofetch` 这类命令输出的是图形，不是文本，放在管道中间会报错：

```
heimnad@web:~$ neofetch | wc -l
neofetch: 输出不是文本，不能接管道
```

文章是 `content/posts/` 下的 markdown 文件。在终端里执行 `cat posts/why-a-terminal.md` 可以看到这篇的源文件。

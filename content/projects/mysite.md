# mysite

这个网站。源码在 {{repo}}。

用 Next.js 写的，终端部分没有用 xterm.js 或其他终端库。

- 头像字符画在构建期生成。sharp 把头像缩到 40 列，每个像素按亮度换成 `@%#*+=-:. ` 中的一个字符
- 命令层是纯 TypeScript，不含 JSX，也不访问 DOM，所以单元测试直接用 `node --test` 跑
- 客户端先拿到目录结构，文件内容在后台一次取回。`cat` 到还没取回的文件时，再单独请求这一个
- `ls` 的输出接管道时一行一个，直接显示时排成一行

---

# mysite (English)

This site. The source is at {{repo}}.

Built with Next.js. The terminal uses no xterm.js and no other terminal library.

- The ASCII avatar is generated at build time. sharp scales the photo down to 40 columns, and each pixel becomes one character of `@%#*+=-:. ` by brightness
- The command layer is plain TypeScript with no JSX and no DOM access, so the unit tests run under `node --test` directly
- The client gets the directory structure first, and the file contents arrive in one background request. If `cat` reaches a file that hasn't arrived yet, it requests that one file
- `ls` prints one entry per line when piped, and a single row otherwise

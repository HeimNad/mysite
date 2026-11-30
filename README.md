[![CI](https://github.com/HeimNad/mysite/actions/workflows/ci.yml/badge.svg)](https://github.com/HeimNad/mysite/actions/workflows/ci.yml)

中文 · [English](README.en.md)

mysite 是个人网站 [heimnad.com](https://heimnad.com) 的源代码。

网站首页是一个在浏览器中运行的命令行界面，支持管道、Tab 补全、命令历史和 `man` 手册。文章可以在终端里用 `cat` 阅读，也可以在 `/posts` 下以网页形式阅读。

基于 [Next.js](https://nextjs.org) 构建，部署在 [Vercel](https://vercel.com)。

> [!IMPORTANT]
> 本 README 只做基本介绍。修改内容、添加命令和软件包，请参阅 [docs/customizing.md](docs/customizing.md)。代码分层和设计决策，请参阅 [docs/architecture.md](docs/architecture.md)。

# 目录
- [工作原理](#工作原理)
  - [命令](#命令)
  - [文件系统](#文件系统)
  - [软件包](#软件包)
  - [文章](#文章)
  - [语言](#语言)
- [本地运行](#本地运行)
  - [安装依赖](#安装依赖)
  - [启动开发服务器](#启动开发服务器)
  - [运行测试](#运行测试)
- [自定义](#自定义)
- [部署](#部署)
- [问题反馈](#问题反馈)
- [更新记录](#更新记录)
- [许可](#许可)

# 工作原理

## 命令
每条命令接收文本、返回文本，所以命令之间可以用 `|` 连接：

```
heimnad@web:~$ cat skills.txt | grep Language | wc -l
3
```

> [!TIP]
> 执行 `help` 查看所有命令，执行 `man <命令>` 查看某条命令的用法。

## 文件系统
`content/` 目录对应终端里的家目录 `~`。`/etc`、`/bin` 和 `/proc` 由代码生成，其中 `/proc` 显示的是访客自己设备的信息。

> [!NOTE]
> 文件系统是只读的。`vim` 可以编辑文件，但 `:w` 会报 `E45: 'readonly' option is set`。

## 软件包
`vim`、`htop` 和 `figlet` 需要先用 `apt` 安装：

```
heimnad@web:~$ figlet hi
找不到命令 “figlet”，但可以通过以下软件包安装它：
sudo apt install figlet
```

安装时会从 `/apt/pool/` 下载对应的文件。已安装的软件包记录在浏览器里，刷新后仍然有效。执行 `apt list` 查看全部软件包，`apt remove` 卸载。

## 文章
文章是 `content/posts/` 下的 markdown 文件。终端里 `cat` 显示源文件，`/posts/<slug>` 显示排版后的网页。RSS 地址是 `/feed.xml`。

## 语言
界面支持中文和英文。首次访问时跟随浏览器语言，之后可以用 `lang zh` 或 `lang en` 切换。

# 本地运行

## 安装依赖
CI 使用 Node.js 24。克隆仓库后，在根目录执行：

```bash
npm install
```

## 启动开发服务器

```bash
npm run dev
```

输出中应包含：

```
- Local:         http://localhost:3000
✓ Ready in 252ms
```

> [!TIP]
> 手机和电脑在同一局域网时，可以用输出中 `Network` 一行的地址访问。

## 运行测试
开发服务器会占用当前终端，以下命令请在另一个终端执行：

```bash
npm test          # 类型检查和单元测试
npm run e2e       # Playwright 测试，会先执行生产构建
npx eslint .
```

# 自定义
名字、邮箱和 GitHub 地址在 `lib/site/me.ts` 中修改。终端里的文件和文章放在 `content/` 中。

部分内容由脚本生成，修改后需要重新执行：

```bash
npm run avatar    # 替换 assets/avatar.jpg 之后
npm run github    # 重新获取 GitHub 资料和提交记录
npm run apt       # 修改 vim 或 htop 的代码之后
```

添加命令和软件包的方法，请参阅 [docs/customizing.md](docs/customizing.md)。

# 部署
部署时需要设置环境变量：

```
NEXT_PUBLIC_SITE_URL=https://你的域名
```

> [!WARNING]
> 不设置的话，sitemap、RSS 和 OG 图中的链接会指向 `localhost`。

# 问题反馈
请在 [Issues](https://github.com/HeimNad/mysite/issues) 中提交。

# 更新记录
请参阅 [提交历史](https://github.com/HeimNad/mysite/commits/main)。在网站上执行 `git log` 也能看到同样的记录。

# 许可
代码按 [MIT](LICENSE) 发布，下面这些文件除外。它们移植自别的程序，沿用原程序的许可证，全文在 `LICENSES/` 目录里。

| 文件 | 移植自 | 许可证 |
|---|---|---|
| `lib/terminal/cmatrix.ts` | cmatrix 2.0 | GPL-3.0-or-later |
| `lib/terminal/pv.ts` | pv 1.8.5 | GPL-3.0-or-later |
| `lib/terminal/moo.ts` | apt 2.7.14 | GPL-2.0-or-later |
| `lib/terminal/cowsay.ts`、`lib/terminal/cows.ts` | cowsay 3.03 | Artistic-1.0-Perl |
| `lib/terminal/lolcat.ts` | lolcat 100.0.1 | BSD-3-Clause |
| `lib/terminal/ddate.ts` | ddate 0.2.2 | 公有领域 |

fortune 的格言取自 fortune-mod，按 BSD 许可发布，Copyright (c) 1991 The Regents of the University of California。figlet 的字体是 FIGlet 自带的 Standard，作者和许可写在字体文件开头。

`content/` 和 `assets/` 中的文字和图片归作者所有，使用前需要征得作者同意。

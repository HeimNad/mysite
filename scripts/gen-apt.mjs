// 把程序包编译成独立的 ES 模块，放进 public/apt/ 下面。
// 改了 vim.ts / htop.ts 之后重跑: npm run apt
//
// 为什么不用打包器自己切的 chunk：那个地址是 /_next/static/chunks/<哈希>.js，
// 而 apt 输出里 Get: 那一行应该指向软件源。跳转解决不了 —— import() 的地址
// 是构建期写死在产物里的，我们没有拦截点，摆一个跳转过去的假路径只会让
// 同样的字节下载两遍，日志好看而已。
//
// 所以让 /apt/ 成为真正的来源：模块编译到那儿，运行时 import 那个地址。
// 一次下载，地址是真的，浏览器和 curl 都打得开。
//
// 依赖会被打进包文件（htop 用到 elapsed/human/padCols 共约 35 行）——
// 真的 .deb 也是这样，小工具代码各自带一份
import { build } from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { PACKAGES } from "../lib/terminal/packages.ts";
import { ME } from "../lib/site/me.ts";

/**
 * 移植自别人程序的包（文件以 SPDX 标识开头）要带着许可声明出去：
 * 压缩会删掉所有注释，所以把开头那段注释原样放回产物最前面，再写上源码在哪。
 * GPL 要求分发时附上取得源码的途径，BSD 要求附上版权声明
 */
function licenseBanner(entry) {
  const src = readFileSync(entry, "utf8");
  if (!src.startsWith("// SPDX")) return "";
  const head = [];
  for (const line of src.split("\n")) {
    if (!line.startsWith("//")) break;
    head.push(line);
  }
  return [...head, `// Source: ${ME.repo}/blob/main/${entry}`].join("\n");
}

// 只有登记了 entry 的是程序包。数据包（figlet 的字体）本来就是文件，不用编
for (const pkg of Object.values(PACKAGES)) {
  if (!pkg.entry) continue;
  const entry = pkg.entry;
  const out = "public" + pkg.path;
  const result = await build({
    entryPoints: [entry],
    bundle: true, // 依赖打进来，浏览器只取一个文件
    format: "esm",
    target: "es2022", // 和 tsconfig 的 lib 对齐；Object.hasOwn 要 ES2022
    minify: true,
    banner: { js: licenseBanner(entry) },
    write: false,
    outfile: out,
  });

  const code = result.outputFiles[0].text;
  mkdirSync(dirname(out), { recursive: true }); // 新包的目录第一次编时还不存在
  writeFileSync(out, code);
  console.log(`✓ ${pkg.path}  ${new TextEncoder().encode(code).length} B`);
}

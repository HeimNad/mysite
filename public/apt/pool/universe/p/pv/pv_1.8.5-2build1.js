// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2002-2008, 2010, 2012-2015, 2017, 2021, 2023 Andrew Wood
//
// 这个文件移植自 pv 1.8.5 的 src/pv/display.c 和 loop.c，所以和原程序一样按 GPL 第 3 版或更高版本发布，
// 全文见 LICENSES/GPL-3.0-or-later.txt。仓库里其余代码的 MIT 许可不适用于这个文件。
//
// pv 包（1.8.5）。数据原样往下传，同时在 stderr 上原地刷一行状态。
//
// 照 src/pv/display.c 移植，默认格式是 "%b %t %r %p %e"：
//   已传字节  已用时间  [当前速率]  [进度]  预计剩余
// - 字节按 1024 进位，单位 KiB、MiB；没有前缀时是两个空格，所以 0 字节显示成 "0.00  B"
// - 数字取三位有效数字（%#4.3Lg），超过 99.9 就只留整数（%4ld）
// - 总量未知（从管道读）时进度条是来回走的 <=>，每刷新一次挪 2%，ETA 空着
// - 整行正好占满终端宽度，所以要等终端告诉它有几列才排得出来
// - 第一行在开始后 1 秒出来，之后每秒一次；速率是这一秒里传的量
// - 结束时（读完、下游不要了、Ctrl+C）再刷最后一次，速率换成全程平均
//
// 量的是这个页面里的管道：上游每交出一块，这里数它的字节数再交给下游。
// yes 每次交的是同一个字符串，不发生拷贝，所以速率反映的是交接有多快，不是内存带宽
// Source: https://github.com/HeimNad/mysite/blob/main/lib/terminal/pv.ts
var g="yzafpnum KMGTPEZY";function b(a,e){let t=a,n=g.indexOf(" "),o=" ";if(t>-1e-8&&t<1e-8)o=" ";else{for(;t>993.28&&n+1<g.length;)t/=1024,o=g[++n];for(;t>0&&t<1&&n-1>=0;)t*=1024,o=g[--n]}let s=o+(o===" "?" ":"i");return t=Math.max(-1e5,Math.min(1e5,t)),(t>99.9||t<-99.9?String(Math.trunc(t)).padStart(4):t.toPrecision(3).padStart(4))+s+e}function $(a){let e=Math.floor(Math.min(a,36e7)),t=n=>String(n).padStart(2,"0");return e>86400?`${Math.floor(e/86400)}:${t(Math.floor(e/3600)%24)}:${t(Math.floor(e/60)%60)}:${t(e%60)}`:`${Math.floor(e/3600)}:${t(Math.floor(e/60)%60)}:${t(e%60)}`}function w(a,e,t,n,o){let s=b(a,"B"),c=$(e),r=`[${b(t,"B/s")}]`,l=s.length+c.length+r.length+4,p=Math.max(0,o-l-5),h=n>100?200-n:n,u=Math.floor(p*h/100),i="["+" ".repeat(u)+"<=>"+" ".repeat(Math.max(0,p-u))+"]";return i.length+l>o&&(i=""),`${s} ${c} ${r} ${i} `}function S(a,e){return(async function*(){let t=performance.now(),n=0,o=0,s=t,c=0,r=0,l=t+1e3,p="",h=0,u=new TextEncoder,i=f=>{let m=performance.now(),d=(m-t)/1e3;if(f)c=d>0?n/d:0;else{let M=(m-s)/1e3;M>.01&&(c=o/M),o=0,s=m,r=r+2>199?0:r+2}let x={total:n,elapsed:d,rate:c,pct:r};e.progress(M=>w(x.total,x.elapsed,x.rate,x.pct,M))};try{for await(let f of a){f!==p&&(p=f,h=u.encode(f).length),n+=h,o+=h,yield f;let m=performance.now();m>=l&&(i(!1),l=Math.max(l+1e3,m))}}finally{i(!0)}})()}export{S as meter,w as pvLine,b as sizestr,$ as timer};

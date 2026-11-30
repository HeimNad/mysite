// SPDX-License-Identifier: BSD-3-Clause
//
// 这个文件移植自 lolcat 100.0.1 的 lib/lolcat/lol.rb 和 cat.rb，按原程序的 BSD 许可发布。
// 下面是原文的版权声明和条款，照许可要求原样保留：
//
// Copyright (c) 2016, moe@busyloop.net
// All rights reserved.
//
// Redistribution and use in source and binary forms, with or without
// modification, are permitted provided that the following conditions are met:
//     * Redistributions of source code must retain the above copyright
//       notice, this list of conditions and the following disclaimer.
//     * Redistributions in binary form must reproduce the above copyright
//       notice, this list of conditions and the following disclaimer in the
//       documentation and/or other materials provided with the distribution.
//     * Neither the name of the lolcat nor the
//       names of its contributors may be used to endorse or promote products
//       derived from this software without specific prior written permission.
//
// THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
// ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
// WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
// DISCLAIMED. IN NO EVENT SHALL <COPYRIGHT HOLDER> BE LIABLE FOR ANY
// DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
// (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
// LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND
// ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
// (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
// SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
//
// lolcat 包（100.0.1，Ruby 写的）。照 lib/lolcat/lol.rb 和 cat.rb 移植：
//
// - 每个字符的颜色 = 三条错开 120° 的正弦波，相位是 os + 列号 / spread
// - 每读一行 os 加 1，所以下一行的彩虹往右错一点
// - 种子默认随机（0..255），-S 指定
// - 输出不是终端时（接了管道）原样复制，不上色 —— 原版判断的是 $stdout.tty?
// - 颜色模式看 COLORTERM。Ubuntu 默认的终端设了 truecolor，所以这里直接用 24 位色
//
// -a 的动画：每一行先原地刷 duration 帧（每帧 os 加 spread），刷完才出下一行
// Source: https://github.com/HeimNad/mysite/blob/main/lib/terminal/lolcat.ts
var c="lolcat 100.0.1 (c)2011 moe@busyloop.net",h=`
Usage: lolcat [OPTION]... [FILE]...

Concatenate FILE(s), or standard input, to standard output.
With no FILE, or when FILE is -, read standard input.

  -p, --spread=<f>      Rainbow spread (default: 3.0)
  -F, --freq=<f>        Rainbow frequency (default: 0.1)
  -S, --seed=<i>        Rainbow seed, 0 = random (default: 0)
  -a, --animate         Enable psychedelics
  -d, --duration=<i>    Animation duration (default: 12)
  -s, --speed=<f>       Animation speed (default: 20.0)
  -i, --invert          Invert fg and bg
  -t, --truecolor       24-bit (truecolor)
  -f, --force           Force color even when stdout is not a tty
  -v, --version         Print version and exit
  -h, --help            Show this message

Examples:
  lolcat f - g      Output f's contents, then stdin, then g's contents.
  lolcat            Copy standard input to standard output.
  fortune | lolcat  Display a rainbow cookie.

Report lolcat bugs to <https://github.com/busyloop/lolcat/issues>
lolcat home page: <https://github.com/busyloop/lolcat/>
Report lolcat translation bugs to <http://speaklolcat.com/>
`;function m(a,o){let e=l=>Math.trunc(Math.sin(a*o+l)*127+128).toString(16).toUpperCase().padStart(2,"0");return`#${e(0)}${e(2*Math.PI/3)}${e(4*Math.PI/3)}`}var f={spread:"p",freq:"F",seed:"S",animate:"a",duration:"d",speed:"s",invert:"i",truecolor:"t",force:"f",version:"v",help:"h"};function b(a,o=Math.random){let e={spread:3,freq:.1,seed:0,animate:!1,duration:12,speed:20,invert:!1,force:!1},l=[],d=(i,r)=>{let s=Number(r);if(r===void 0||!Number.isFinite(s))throw new Error(`Error: option '-${i}' needs a parameter.
Try --help for help.`);return s};for(let i=0;i<a.length;i++){let r=a[i];if(r==="-"||!r.startsWith("-")){l.push(r);continue}let s;if(r.startsWith("--")){let[n,t]=r.slice(2).split("=",2);if(!Object.hasOwn(f,n))throw new Error(`Error: unknown argument '--${n}'.
Try --help for help.`);r="-"+f[n],s=t}for(let n=1;n<r.length;n++){let t=r[n];if("pFSds".includes(t)){let u=s??(r.slice(n+1)||a[++i]),p=d(t,u);t==="p"?e.spread=p:t==="F"?e.freq=p:t==="S"?e.seed=p:t==="d"?e.duration=p:e.speed=p;break}if(t==="a")e.animate=!0;else if(t==="i")e.invert=!0;else if(t!=="t")if(t==="f")e.force=!0;else{if(t==="v")return{kind:"text",text:c};if(t==="h")return{kind:"help",text:h,opts:{...e,spread:8,freq:.3,seed:o()*8192}};throw new Error(`Error: unknown argument '-${t}'.
Try --help for help.`)}}}if(e.spread<.1)throw new Error(`Error: argument --spread must be >= 0.1.
Try --help for help.`);if(e.duration<.1)throw new Error(`Error: argument --duration must be >= 0.1.
Try --help for help.`);if(e.speed<.1)throw new Error(`Error: argument --speed must be >= 0.1.
Try --help for help.`);return{kind:"run",opts:e,files:l}}function g(a,o,e){let l=[],d=[],i=a.replace(/\n$/,"").split(`
`);for(let r of i){e+=1;let s=[...r.replaceAll("	","        ")];l.push(s.join(""));let n=t=>s.map((u,p)=>m(o.freq,t+p/o.spread));if(o.animate&&s.length){let t=[];for(let u=1;u<=Math.floor(o.duration);u++)t.push(n(e+u*o.spread));d.push(t)}else d.push([n(e)])}return{lines:l,frames:d}}export{c as VERSION,g as paint,b as parseLolcat,m as rainbow};

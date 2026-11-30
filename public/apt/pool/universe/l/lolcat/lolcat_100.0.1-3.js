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

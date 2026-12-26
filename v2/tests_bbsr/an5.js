const fs=require("fs"),R=f=>fs.readFileSync(f,"utf8").trim().split("\n").map(JSON.parse);
const L=R("res4.jsonl"),N=R("resn.jsonl"),X=R("res5.jsonl"),k=x=>x.trip+x.seed;
const base=L.filter(x=>!x.tag&&x.h==100&&x.jn=="signals"&&x.load==.2),B=new Map(base.map(x=>[k(x),x.took]));
const row=(n,A)=>{const u=A.filter(x=>!x.took).length;A=A.filter(x=>x.took);const g=A.map(x=>100*(1-x.took/B.get(k(x)))),m=g.reduce((a,b)=>a+b)/g.length,s=Math.sqrt(g.reduce((a,b)=>a+(b-m)**2,0)/(g.length-1)/g.length)*2.086;
 const acc={};for(const x of A)for(const q in x.acc){const[kd,,h]=q.split("|"),o=(acc[kd=="bike"?"bike":"other"]??=[0,0,0]);o[0]+=x.acc[q][0];o[1]+=x.acc[q][1];if(h=="1")o[2]+=x.acc[q][0]}
 const tot=acc.bike[0]+acc.other[0];
 console.log(n.padEnd(34),(A.reduce((a,x)=>a+x.took,0)/A.length/60).toFixed(1)+" min",m.toFixed(1)+" ±"+s.toFixed(1),"n"+A.length,"unfinished "+u,"crashes "+A.reduce((a,x)=>a+x.crash,0),"| human share "+(100*(acc.bike[2]+acc.other[2])/tot).toFixed(0)+"%, bikes "+(100*acc.bike[0]/tot).toFixed(0)+"% | bike "+(3.6*acc.bike[1]/acc.bike[0]).toFixed(1)+" other "+(3.6*acc.other[1]/acc.other[0]).toFixed(1)+" km/h")};
const p=(A,jn,h)=>A.filter(x=>(A!==L||!x.tag)&&(A!==N||x.tag=="nolook")&&x.jn==jn&&x.h==h&&x.load==.2);
row("all human, lights",base);row("all human, lights off",p(N,"signals",100));
row("no human, lights",p(L,"signals",0));row("no human, no lights",p(L,"agree",0));
for(const[t,n]of[["bk-keep","human bikes, lights"],["bk-off","human bikes, lights off"],["bk-rule","human bikes, careful rule"]])row(n,X.filter(x=>x.tag==t));
row("70% random human, lights",p(L,"signals",70));row("70% random human, off",p(N,"signals",70));row("70% random human, rule",p(L,"agree",70));

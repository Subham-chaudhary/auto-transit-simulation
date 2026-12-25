// Browser test of the real city. node t_city.js <folder>
const{chromium}=require('playwright'),http=require('http'),fs=require('fs'),path=require('path');const OUT=process.argv[2]||'/tmp/shots';fs.mkdirSync(OUT,{recursive:true});
(async()=>{const s=http.createServer((q,r)=>{const f=path.join(__dirname,decodeURIComponent(q.url.split('?')[0])==='/'?'index.html':q.url.split('?')[0]);if(!fs.existsSync(f)){r.statusCode=404;return r.end()}r.setHeader('content-type',f.endsWith('html')?'text/html':'application/json');r.end(fs.readFileSync(f))}).listen(8124);
const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist']});const er=[];let bad=0;const check=(n,v)=>{console.log((v?'ok   ':'FAIL ')+n);if(!v)bad++};
for(const[tag,o]of[['d',{viewport:{width:1280,height:800}}],['m',{viewport:{width:400,height:800},hasTouch:true,colorScheme:'dark'}]]){const p=await b.newPage(o);p.on('pageerror',e=>er.push(e.stack.slice(0,500)));
 const t=Date.now();await p.goto('http://localhost:8124/');await p.waitForFunction(()=>window.__lab&&document.getElementById('load').hidden,null,{timeout:240000});console.log('ready',Date.now()-t);await p.waitForTimeout(3000);
 const S=n=>p.screenshot({path:OUT+'/'+tag+n+'.png'});await S('0');
 console.log(JSON.stringify(await p.evaluate(()=>{const L=__lab;return{real:L.W.real,cars:L.meso.count,clock:clock.textContent,world:world.value,credit:credit.innerText}})));
 check('real city',await p.evaluate(()=>__lab.W.real==='bhubaneswar'));
 check('no sideways scroll',await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&document.querySelector('aside').scrollWidth<=document.querySelector('aside').clientWidth));
 await p.click('#tabs [data-t=ride]');await p.waitForTimeout(500);await p.selectOption('#btl',{index:4});await p.waitForTimeout(600);await S('1bus');console.log((await p.innerText('#bt')).replace(/\n+/g,' | ').slice(0,400));
 await p.click('#rfind');await p.waitForTimeout(2500);console.log((await p.innerText('#rplans')).replace(/\n+/g,' | ').slice(0,300));
 await p.click('#tabs [data-t=plan]');await p.waitForFunction(()=>!document.getElementById('go').disabled,null,{timeout:60000});await p.waitForTimeout(500);await S('2plan');console.log((await p.innerText('#plan')).replace(/\n+/g,' | ').slice(0,400));
 await p.click('#go');await p.waitForTimeout(12000);await S('3drive');console.log((await p.innerText('#trip')).replace(/\n+/g,' | ').slice(0,400));
 await p.click('[data-x="20"]');await p.waitForTimeout(25000);await S('4drive');console.log((await p.innerText('#trip')).replace(/\n+/g,' | ').slice(0,300),await p.innerText('#rate'));
 if(tag==='d')for(const[n,x,y,z]of[['jaydev',-450,0,1.2],['rasulgarh',4600,-1000,1],['master',2000,3200,1.2],['iter',-2400,5330,1.5]]){await p.evaluate(([x,y,z])=>__lab.look?.(x,y,z),[x,y,z]);await p.waitForTimeout(3500);await S('5'+n)}
 await p.close()}
console.log('page errors',er.length,er.slice(0,4));await b.close();s.close();process.exit(bad||er.length?1:0)})().catch(e=>{console.log('STOP',e.message.slice(0,600));process.exit(1)});

// Screenshots and measurements for render2.js.  node test_render.js [outDir] [view,view...]
const {chromium}=require('playwright'),path=require('path'),fs=require('fs');
const out=process.argv[2]||path.join(__dirname,'shots');fs.mkdirSync(out,{recursive:true});
const only=process.argv[3]&&process.argv[3]!=='world'&&process.argv[3].split(',');
const world=process.argv[3]==='world';
const url='file://'+path.join(__dirname,'demo_render.html');
(async()=>{
 const browser=await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--allow-file-access-from-files']});
 const page=await browser.newPage({viewport:{width:1400,height:880}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')errors.push(m.text())});
 if(world){await worldTest(page,errors);await browser.close();return}
 await page.goto(url+'?shot');await page.waitForFunction('window.__ready',null,{timeout:120000});
 const err=await page.evaluate('window.__err');if(err)throw new Error(err);
 const views=only||['far','mid','flyover','ramps','underpass','underpassNS','interchange','dense','grid','semi','junction'];
 console.log('fixture',JSON.stringify(await page.evaluate(()=>({N:demo.W.N,E:demo.W.E,cars:demo.traffic.n,buildMs:Math.round(demo.R.stats.buildMs)}))));
 for(const theme of['light','dark'])for(const v of views){
  const s=await page.evaluate(([v,t])=>{demo.setTheme(t);demo.setCam(demo.VIEWS[v]);const s=demo.settle();demo.R.gl.finish();return s},[v,theme]);
  await page.screenshot({path:path.join(out,`${v}-${theme}.png`)});
  console.log(v,theme,'draws',s.drawCalls,'tris',Math.round(s.triangles),'cpuMs',s.cpuMs.toFixed(2));
 }
 // picking: the deck must win over the road below it
 console.log('pick',JSON.stringify(await page.evaluate(()=>{const R=demo.R,W=demo.W;demo.setCam({x:0,y:90,z:4});demo.settle();
  const at=(x,y,h)=>{const p=R.toScreen(x,y,h),e=R.pickEdge(p.x,p.y);return e<0?null:{e,h:W.ez0[e],tier:W.etier[e]}};
  const p=R.toScreen(100,200,3),w=R.toWorld(p.x,p.y,3);
  return{deck:at(0,86,6),underDeckAway:at(0,40,0),roundTrip:[Math.round(w.x),Math.round(w.y)],off:[Render2.laneOffset({lanes:2,rev:0},0),Render2.laneOffset({lanes:1,rev:-1},0)]}})));
 if(errors.length)console.log('ERRORS',errors.slice(0,8));
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});

// full-size check against world2.js (if it exists)
async function worldTest(page,errors){
 if(!fs.existsSync(path.join(__dirname,'world2.js')))return console.log('no world2.js');
 await page.goto(url+'?shot&world=2&cars=250000&noroute');await page.waitForFunction('window.__ready',null,{timeout:300000});
 console.log('world',JSON.stringify(await page.evaluate(()=>{const s=demo.R.stats,W=demo.W,R=demo.R;
  return{N:W.N,E:W.E,cars:demo.traffic.n,buildMs:Math.round(s.buildMs),roadVerts:R.mainVerts,gpuMB:Math.round(R.mainVerts*36/1e6)}})));
 // pick views from the data
 const views=await page.evaluate(()=>{const W=demo.W,mid=e=>({x:(W.nx[W.ea[e]]+W.nx[W.eb[e]])/2,y:(W.ny[W.ea[e]]+W.ny[W.eb[e]])/2});
  const find=f=>{for(let e=0;e<W.E;e++)if(f(e))return mid(e)};
  const c=W.cities,u=c.find(c=>c.kind==='organic'),s=c.find(c=>c.kind==='semi');
  return{wfar:{x:34000,y:15000,z:.0165},wcity:{x:c[0].x,y:c[0].y,z:.11},wmid:{x:c[0].x,y:c[0].y,z:.55},
   wfly:{...find(e=>W.ez0[e]>5&&W.ez1[e]>5&&W.etier[e]===2),z:3},wfly5:{...find(e=>W.ez0[e]>5&&W.ez1[e]>5&&W.etier[e]===5),z:1.3},
   wunder:{...find(e=>W.ez0[e]<-4&&W.ez1[e]<-4),z:3},wplanned:{x:c[0].x+400,y:c[0].y+300,z:1.8},wsemi:{x:s.x,y:s.y,z:2},wdense:{x:u.x,y:u.y,z:2.4}}});
 for(const theme of['light','dark'])for(const[v,cam]of Object.entries(views)){
  if(theme==='dark'&&!['wfar','wmid','wfly','wdense'].includes(v))continue;
  const s=await page.evaluate(([cam,t])=>{demo.setTheme(t);demo.setCam(cam);demo.frame(0);const first=demo.R.stats.chunkMs||0;const s=demo.settle();
    // steady state, averaged
    let cpu=0;for(let i=0;i<10;i++){demo.frame(0);cpu+=demo.R.stats.cpuMs}demo.R.gl.finish();return{...s,cpu:cpu/10}},[cam,theme]);
  await page.screenshot({path:path.join(out,`${v}-${theme}.png`)});
  console.log(v,theme,'draws',s.drawCalls,'tris',Math.round(s.triangles),'cpuMs',s.cpu.toFixed(2),'lastChunkMs',s.chunkMs.toFixed(0),'chunks',s.chunksBuilt);
 }
 console.log('tint+pan',JSON.stringify(await page.evaluate(()=>{const R=demo.R,W=demo.W,c=W.cities[1];demo.opts.tint=true;let cpu=0,max=0;
  for(let i=0;i<40;i++){demo.setCam({x:c.x-1500+i*75,y:c.y,z:1.6});demo.frame(0);cpu+=R.stats.cpuMs;max=Math.max(max,R.stats.cpuMs)}
  demo.settle();demo.setCam({x:c.x,y:c.y,z:.3});demo.frame(0);return{panAvgCpuMs:+(cpu/40).toFixed(2),panMaxCpuMs:+max.toFixed(1),tintCpuMs:+R.stats.cpuMs.toFixed(2),chunks:R.chunks.size,detailVerts:R.chunkVerts}})));
 await page.screenshot({path:path.join(out,'wtint.png')});
 if(errors.length)console.log('ERRORS',errors.filter(e=>!/ReadPixels/.test(e)).slice(0,8));
}

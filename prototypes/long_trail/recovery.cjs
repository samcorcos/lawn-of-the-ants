'use strict';
// node recovery.cjs [path/to/The-Long-Trail.html]. Set SHOTS=1 for screenshots.
// A real Wild opening. Only the clock is controlled. Read the visible player state.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const {resolve} = require('node:path');

async function run(browser) {
  const p=await browser.newPage({offline:true,viewport:{width:1440,height:900}});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.stack));
  await p.addInitScript(()=>{
    let frame,clock=0;
    performance.now=()=>clock;
    window.requestAnimationFrame=fn=>frame=fn;
    window.stepFrame=()=>{clock+=1000/30+.001;frame(clock)};
  });
  await p.goto(pathToFileURL(resolve(process.argv[2]||'target/The-Long-Trail.html')).href);
  await p.waitForFunction(()=>typeof s==='object' && s.tick===0,null,{polling:100});
  assert.deepEqual(await p.evaluate(()=>[seed,level]),[2026,1]);
  const key=k=>p.keyboard.press(k);
  const step=n=>p.evaluate(n=>{for(let i=0;i<n;i++)stepFrame()},n);
  const shot=async name=>{if(process.env.SHOTS)await p.screenshot({path:'target/recovery-'+name+'.png'})};
  async function click(point,button='left') {
    const q=await p.evaluate(a=>screen(a.x,a.y),point);
    assert.equal(await p.evaluate(q=>document.elementFromPoint(q.x,q.y)?.id,q),'yard');
    await p.mouse.click(q.x,q.y,{button});
  }
  await click(await p.evaluate(()=>s.food.find(a=>a?.kind===0)));
  await key('m'); await step(1);
  await click(await p.evaluate(()=>s.food.find(a=>a?.kind===2)));
  await step(4);
  assert.equal(await p.evaluate(()=>workers().filter(a=>a.job===2).length),6);
  for(const [keys,n] of [['sd',71],['d',247],['wd',90],['d',92]]) {
    for(const k of keys)await p.keyboard.down(k);
    await step(n);
    for(const k of keys)await p.keyboard.up(k);
  }
  const nest=await p.evaluate(()=>s.nests[1]);
  assert.equal(nest?.hp,100);
  await key('r'); await step(5); await key('h'); await step(1); await key('Space');
  const ids=[4,7,9,1,2]; // Three idle workers and two carriers at home.
  for(const id of ids) {
    await click(await p.evaluate(id=>workers().find(a=>a.id===id),id));
    if(id===ids[0])await p.keyboard.down('Shift');
  }
  await p.keyboard.up('Shift');
  await key('Control+4'); await key('m'); await step(1);
  assert.deepEqual(await p.evaluate(()=>[selection,groups[4],my().length]),[662,662,5]);
  await click(nest,'right');
  assert.deepEqual(await p.evaluate(()=>orders.at(-1)),[511,662,6,nest.x,nest.y,-1]);
  await key('Space'); await step(1); await shot('attack');

  // Worker slot numbers can be recycled. Check the live selection and stored
  // group on every tick, including the gap between the first and final deaths.
  const report=await p.evaluate(ids=>{
    const alive=new Set(ids),lost=[],reused=new Map();
    let closest=Infinity;
    while(alive.size && s.tick<1900 && !s.end) {
      const tick=s.tick;
      stepFrame();
      if(s.tick!==tick+1)throw Error('Clock stopped at '+tick);
      for(const id of ids) {
        const a=workers().find(w=>w.id===id);
        if(!a && alive.delete(id)){
          if(!(s.fallen & (1<<id)))throw Error('Missing loss at '+s.tick);
          lost.push([id,s.tick]);
        }
        if(a && !alive.has(id) && !reused.has(id))reused.set(id,s.tick);
        if(a && alive.has(id))closest=Math.min(closest,D(a,s.nests[1]));
      }
      const mask=Array.from(alive).reduce((n,id)=>n|(1<<id),0);
      if(selection!==mask || (groups[4]||0)!==mask)throw Error('Stale party at '+s.tick);
    }
    return {lost,reused:[...reused],closest:Math.round(closest),home:s.nests[0].hp,red:s.nests[1].hp};
  },ids);
  console.log(report);
  assert.equal(report.lost.length,5);
  assert.deepEqual(report.reused,[[1,1135]],'Fixture must recycle the first lost worker while the party is out');
  assert.equal(report.home,100);
  assert.equal(report.red,-1,'Red nest health should be hidden again');
  const banner=p.locator('#alert');
  const alert=await banner.isVisible()?await banner.innerText():'';
  await shot('loss');
  await key('4');
  assert.deepEqual(await p.evaluate(()=>[selection,groups[4]||0,my().length]),[0,0,0]);
  // A stale attack click must never send the scout alone in place of a lost group.
  const count=await p.evaluate(()=>orders.length);
  await click(nest,'right');
  assert.equal(await p.evaluate(()=>orders.length),count);
  await p.keyboard.down('d'); await step(2); await p.keyboard.up('d');
  assert.equal(await p.evaluate(()=>selection),1,'Steering after group loss must take the scout');
  await key('h'); await step(1);
  assert(await p.evaluate(()=>cam.z>=1 && D(point(innerWidth/2,innerHeight/2),s.nests[0])<300));
  await key('1'); await step(1);
  assert.equal(await p.evaluate(()=>selection),1);
  const before=await p.evaluate(()=>scout().x);
  await click({x:790,y:1290},'right'); await step(30);
  assert(await p.evaluate(x=>scout().x>x+60,before),'Scout failed to move');
  await key('3');
  const crew=await p.evaluate(()=>my().map(a=>[a.id,a.x,a.y]));
  assert(crew.length>=3);
  await click({x:830,y:1210},'right'); await step(30);
  assert(await p.evaluate(start=>my().length===start.length && my().every(a=>{
    const [,x,y]=start.find(([id])=>a.id===id);
    return a.job===5 && Math.hypot(a.x-x,a.y-y)>20;
  }),crew),'Survivors failed to advance');
  await shot('regroup');
  console.log('Scout and',crew.length,'workers responded after the loss.');
  assert.deepEqual(errors,[]);
  assert.match(alert,/lost/i,'No visible loss alert when the last worker fell');
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try {await run(browser)} finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

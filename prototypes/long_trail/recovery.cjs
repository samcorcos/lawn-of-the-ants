'use strict';
// node recovery.cjs [path/to/The-Long-Trail.html]. Set SHOTS=1 for screenshots.
// A real Wild opening. Only the clock is controlled. Read the visible player state.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const {resolve} = require('node:path');

async function run(browser, retreat=false) {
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
  await key('Space'); await step(1); await shot(retreat?'retreat-attack':'attack');

  if (retreat) {
    await saveParty(p,key,click);
    assert.deepEqual(errors,[]);
    return;
  }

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
async function saveParty(p,key,click) {
  // Branch on a visible party warning, before any order changes the state.
  const cue=await p.evaluate(()=>{
    while(s.tick<1900 && !s.end && !/In contact/i.test($('actionText').textContent)){
      const tick=s.tick;
      stepFrame();
      if(s.tick!==tick+1)throw Error('Clock stopped at '+tick);
    }
    return [s.tick,selection,s.lost,$('actionText').textContent];
  });
  assert.match(cue[3],/In contact/i);
  assert.deepEqual(cue.slice(0,3),[603,662,0]);
  await key('r');
  assert.deepEqual(await p.evaluate(()=>orders.at(-1)),[cue[0],662,7,455,1200,-1]);
  const report=await p.evaluate(()=>{
    const returned=[],healed=[],wounded=new Set();
    while(s.tick<3000&&!s.end) {
      const t=s.tick;
      stepFrame();
      if(s.tick!==t+1||selection!==662||groups[4]!==662)throw Error('Party lost or stalled at '+t);
      for(const a of my()){
        if(a.job===0&&!returned.some(([id])=>id===a.id))returned.push([a.id,s.tick,a.hp]);
        if(a.hp<100)wounded.add(a.id);
        if(a.hp===100&&wounded.delete(a.id))healed.push([a.id,s.tick]);
      }
      if(my().every(a=>a.job===0&&a.hp===100))break;
    }
    return {tick:s.tick,returned,healed,lost:s.lost,ready:my().every(a=>a.job===0&&a.hp===100)};
  });
  console.log('Retreat and healing:',report);
  // V2 stranded a laden worker outside the entrance through tick 2569.
  // Require the entire party physically inside, without moving the finish line.
  assert(report.ready);
  assert.equal(report.returned.length,5);
  assert(report.returned.every(([,t])=>t<=860),'Retreat jam at the nest');
  const snapshot=await p.evaluate(()=>{
    const saved=saveObject(),before=JSON.stringify(s);
    restore({...saved,version:2});
    const legacy=workers().find(a=>a.id===2);
    const version=saveObject().version;
    restore(saved);
    return [saved.version,version,legacy.job,legacy.load,JSON.stringify(s)===before];
  });
  assert.deepEqual(snapshot,[3,2,7,1,true],'Replay must preserve each movement version');
  // One visible rival is coming from the bend. Compare sending the five
  // straight back out with posting the other idle workers beside the plum.
  assert(await p.evaluate(()=>s.ants.some(a=>a.side)));
  const checkpoint=await p.evaluate(()=>saveObject());
  // Inspect only what this frame actually draws while the world is paused.
  const liveLabel=await p.evaluate(()=>{
    const labels=[],original=g.fillText;
    g.fillText=function(...args){labels.push(args[0]);return original.apply(this,args)};
    try{stepFrame()}finally{g.fillText=original}
    return labels.filter(t=>/^Red (scout|worker|carrier)/.test(t));
  });
  assert.deepEqual(liveLabel,['Red worker  ·  T']);
  if(process.env.SHOTS)await p.screenshot({path:'target/recovery-decision.png'});
  const unguarded=await nextTrip(p,key,click,false);
  await p.evaluate(data=>restore(data),checkpoint);
  const guarded=await nextTrip(p,key,click,true);
  console.log('Gathering after retreat', {unguarded,guarded});
  assert.equal(guarded.survivors,5,'All five should survive through first delivery');
  assert(guarded.survivors>unguarded.survivors);
  assert(guarded.lost<unguarded.lost);
  assert(guarded.lost>0,'The guards should bear the cost in this encounter');
}
async function nextTrip(p,key,click,guard) {
  const food=await p.evaluate(()=>s.food.filter(a=>a?.stock>0).sort((a,b)=>D(a,s.nests[0])-D(b,s.nests[0]))[0]);
  if(guard){
    await key('2');
    await click({x:food.x-101,y:food.y-44},'right');
    assert.equal(await p.evaluate(()=>orders.at(-1)[2]),5);
    await key('4');
  }
  await click(food,'right');
  assert.deepEqual(await p.evaluate(()=>orders.at(-1).slice(1,3)),[662,2]);
  await key('Space');
  const delivery=await p.evaluate(()=>{
    const pickups={},original=selection;let living=original;
    while(s.tick<4200&&!s.end) {
      const tick=s.tick,crew=my(),total=s.delivered;
      stepFrame();
      living&=~s.fallen;
      if(s.tick!==tick+1||selection!==living||groups[4]!==living)throw Error('Lost track of party at '+tick);
      for(const a of my()) {
        if(a.load)pickups[a.id]??=s.tick;
        const prev=crew.find(b=>b.id===a.id);
        if(prev.load&&!a.load&&D(a,s.nests[0])<82&&s.delivered>=total+prev.load) {
          return {tick:s.tick,id:a.id,survivors:my().length,pickups,load:prev.load,total:s.delivered,lost:s.lost};
        }
      }
    }
  });
  assert(delivery?.load>0);
  return delivery;
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try {await run(browser);await run(browser,true)} finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

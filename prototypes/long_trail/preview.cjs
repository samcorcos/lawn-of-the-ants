'use strict';
// node preview.cjs [path/to/The-Long-Trail.html]
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {resolve}=require('node:path');

async function run(browser) {
  const p=await browser.newPage({offline:true,viewport:{width:1440,height:900}});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.stack));
  await p.addInitScript(()=>{
    let frame,clock=0,paths=[];
    performance.now=()=>clock;
    window.requestAnimationFrame=fn=>frame=fn;
    window.paintFrame=()=>{window.dashed=[];clock+=1000/30;frame(clock)};
    // Record only dashed paths actually stroked on the visible game board.
    const ctx=CanvasRenderingContext2D.prototype;
    for(const name of ['beginPath','moveTo','lineTo','stroke']) {
      const draw=ctx[name];
      ctx[name]=function(...args) {
        if(this.canvas.id==='yard'){
          if(name==='beginPath')paths=[];
          if(name==='moveTo')paths.push([args]);
          if(name==='lineTo')paths.at(-1)?.push(args);
          if(name==='stroke'&&this.globalAlpha>0&&this.getLineDash().length)window.dashed.push(...paths);
        }
        return draw.apply(this,args);
      };
    }
  });
  await p.goto(pathToFileURL(resolve(process.argv[2]||'target/The-Long-Trail.html')).href);
  await p.waitForFunction(()=>typeof s==='object' && s.tick===0,null,{polling:100});
  const key=k=>p.keyboard.press(k);
  const screenAt=a=>p.evaluate(q=>screen(q.x,q.y),a);
  const view=()=>p.evaluate(()=>JSON.stringify([read(),s,orders]));
  const preview=()=>p.evaluate(()=>{
    paintFrame();paintFrame();
    const plan=typeof hoverPlan==='undefined'?null:hoverPlan;
    return {routes:plan?.routes,job:plan?.job,strokes:dashed};
  });
  await key('Space');
  const workers=await p.evaluate(()=>s.ants.filter(a=>!a.side&&a.id));
  assert.equal(workers.length,8);
  const expire=()=>p.evaluate(()=>{for(let i=0;i<56;i++)paintFrame()});
  // Scout clicks send the nearest idle workers, leaving the scout free.
  const clover=await p.evaluate(()=>s.food[0]);
  const food=await screenAt(clover);
  const start=await view();
  await p.mouse.move(food.x,food.y);
  const gather=await preview();
  assert.equal(gather.job,2);
  const distance=a=>Math.hypot(a.x-clover.x,a.y-clover.y);
  const nearest=workers.slice().sort((a,b)=>distance(a)-distance(b)).slice(0,3);
  assert.deepEqual(gather.routes.map(r=>r.id).sort(),nearest.map(a=>a.id).sort());
  assert.equal(await view(),start);
  await p.mouse.click(food.x,food.y);
  assert.deepEqual(await p.evaluate(()=>ping.routes),gather.routes);
  assert.deepEqual(await p.evaluate(()=>[selection,scout().job]),[1,0]);
  await expire();

  // Store a smaller selection to switch groups without moving the mouse.
  for(const a of workers.slice(0,2)) {
    const q=await screenAt(a);
    await p.mouse.click(q.x,q.y);
    if(a===workers[0])await p.keyboard.down('Shift');
  }
  await p.keyboard.up('Shift');await key('Control+4');await key('3');await key('m');
  const q=await screenAt({x:2256,y:1200});
  const pot=await p.evaluate(()=>s.rocks[0]);
  const menu=await p.locator('#menu').boundingBox();
  const leave=()=>p.mouse.move(menu.x+10,menu.y+10);
  for(const shift of [false,true]) {
    const before=await view();
    await p.mouse.move(q.x,q.y);
    const plan=await preview();
    assert.equal(plan.routes?.length,8,'Missing pre-click party preview');
    assert.deepEqual(plan.routes.map(r=>r.id).sort(),workers.map(a=>a.id).sort());
    for(const {path} of plan.routes) assert(plan.strokes.some(line=>JSON.stringify(line)===JSON.stringify(path)));
    const sides=new Set();
    for(const {path} of plan.routes) for(let i=1;i<path.length;i++) {
      const [x,y]=path[i-1], [u,v]=path[i];
      if(x<pot.x && u>=pot.x) sides.add(Math.sign(y+(pot.x-x)*(v-y)/(u-x)-pot.y));
    }
    assert(sides.has(1)&&sides.has(-1),'Show both sides of the planter before dispatch');
    await key('4');
    assert.deepEqual((await preview()).routes?.map(r=>r.id).sort(),workers.slice(0,2).map(a=>a.id).sort());
    await key('3');
    await leave();
    const cleared=await preview();
    assert(!cleared.routes && cleared.strokes.length===0,'Preview remained after leaving the board');
    await p.mouse.move(q.x,q.y);
    if(shift) {
      // Control may still be down after assigning a group. Releasing it
      // must leave Shift active, even when the pointer has not moved.
      await p.keyboard.down('Control');
      await p.keyboard.down('Shift');
      assert.equal((await preview()).job,1,'Control masked Shift in the route preview');
      await p.keyboard.up('Control');
    }
    const pending=await preview();
    assert.equal(pending.routes?.length,8);
    assert.equal(pending.job,shift?1:5,'Shift should update the intent before clicking');
    assert.equal(await view(),before,'Hover changed the world or sent a command');
    await p.mouse.click(q.x,q.y,{button:'right'});
    if(shift)await p.keyboard.up('Shift');
    const issued=await p.evaluate(()=>({routes:ping.routes,order:orders.at(-1),count:orders.length}));
    assert.equal(issued.count,shift?3:2);
    assert.deepEqual(issued.order.slice(0,3),[0,510,shift?1:5]);
    assert.deepEqual(issued.routes,pending.routes,'Preview disagrees with the committed route');
    await leave();
    await expire();
  }
  // The player sees the split and chooses one flank instead. No automation.
  const rim=await screenAt({x:1950,y:755});
  await p.keyboard.down('Shift');
  await p.mouse.move(rim.x,rim.y);
  const flank=await preview();
  assert.equal(flank.routes?.length,8);
  for(const {path} of flank.routes){
    assert(path.at(-1)[0]>pot.x);
    assert(path.every(([x,y])=>x<pot.x||y<pot.y),'North order preview crossed south');
  }
  await p.mouse.click(rim.x,rim.y,{button:'right'});
  await p.keyboard.up('Shift');
  assert.deepEqual(await p.evaluate(()=>ping.routes),flank.routes);
  await key('Space');
  const crossed=await p.evaluate(()=>{
    const seen=new Map();
    for(let i=0;i<480;i++){
      if(i%12===0)paintFrame();else advance();
      for(const a of workers())if(a.x>=s.rocks[0].x&&!seen.has(a.id))seen.set(a.id,a.y);
    }
    return Array.from(seen);
  });
  assert.equal(crossed.length,8,'The party failed to round the planter');
  assert(crossed.every(([,y])=>y<pot.y),'A worker ignored the north route');
  assert.deepEqual(errors,[]);
  console.log('Clover, split, group recall, pointer leave and Shift matched. All eight then took the chosen north route.');
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try {await run(browser)} finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

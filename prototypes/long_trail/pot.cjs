'use strict';
// Run from prototypes/long_trail after building. Optional arguments: HTML width height.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const {resolve} = require('node:path');
const [file='target/The-Long-Trail.html', width=1440, height=900] = process.argv.slice(2);

function passage(points, rocks) {
  const pot = rocks[0];
  let side, clearance = Infinity;
  for (let i=1; i<points.length; i++) {
    const [x,y] = points[i-1], dx = points[i][0]-x, dy = points[i][1]-y;
    for (const r of rocks) {
      const t = Math.max(0, Math.min(1, ((r.x-x)*dx+(r.y-y)*dy)/(dx*dx+dy*dy || 1)));
      clearance = Math.min(clearance, Math.hypot(x+t*dx-r.x, y+t*dy-r.y)-r.r);
    }
    const at = (pot.x-x)/dx;
    if (at>=0 && at<=1) side = y+at*dy < pot.y ? 'north' : 'south';
  }
  assert(side, 'Path must cross the planter longitude');
  assert(clearance>11.85, 'Blocked segment, clearance '+clearance); // Rounded preview vertices.
  return {side,clearance};
}

async function run(browser) {
  const p = await browser.newPage({offline:true,viewport:{width:+width,height:+height}});
  const errors=[];
  p.on('pageerror', e=>errors.push(String(e)));
  await p.addInitScript(()=>{
    let frame,clock=0;
    performance.now=()=>clock;
    window.requestAnimationFrame=fn=>frame=fn;
    window.stepFrame=()=>{clock+=1000/30+.001;frame(clock)};
    // Observe paths actually stroked by the visible board.
    const ctx=CanvasRenderingContext2D.prototype;
    let paths=[];
    for(const name of ['beginPath','moveTo','lineTo','stroke']) {
      const draw=ctx[name];
      ctx[name]=function(...args) {
        if(this.canvas.id==='yard'){
          if(name==='beginPath')paths=[];
          if(name==='moveTo')paths.push([args]);
          if(name==='lineTo')paths.at(-1)?.push(args);
          if(name==='stroke'&&this.getLineDash().length&&paths.length)window.stroked=paths;
        }
        return draw.apply(this,args);
      };
    }
    // Observe the real instanced worker upload. Scouts use a separate one-row texture.
    const send=WebGL2RenderingContext.prototype.texSubImage2D;
    WebGL2RenderingContext.prototype.texSubImage2D=function(...args){
      if(args[4]===46 && args[5]>=8) window.poses=args[8].slice(0,184*8);
      return send.apply(this,args);
    };
  });
  await p.goto(pathToFileURL(resolve(file)).href);
  await p.waitForFunction(()=>typeof s==='object' && s.tick===0,null,{polling:100});
  const key=k=>p.keyboard.press(k);
  const shot=async label=>{if(process.env.SHOTS)await p.screenshot({path:label+'-'+width+'.png'})};
  const frame=()=>p.evaluate(()=>stepFrame());
  await key('3'); await key('Control+4'); await key('m'); await frame();
  for (const [leg,x] of [2256,1352].entries()) {
    const steer=leg?'a':'d';
    await key('4');
    const q=await p.evaluate(x=>screen(x,1200),x);
    await p.keyboard.down('Shift');
    await p.mouse.click(q.x,q.y,{button:'right'});
    await p.keyboard.up('Shift');
    const start=await p.evaluate(()=>({routes:ping.routes,order:orders.at(-1),ants:workers(),scout:scout().x,rocks:s.rocks}));
    assert.deepEqual(start.order.slice(0,3),[leg?495:0,510,1]);
    assert.equal(start.routes?.length,8,'Every worker needs a route');
    assert.equal(new Set(start.routes.map(r=>r.id)).size,8);
    await p.evaluate(()=>{window.stroked=null;stepFrame()});
    assert.deepEqual(await p.evaluate(()=>stroked),start.routes.map(r=>r.path));
    await shot('route-'+leg);
    await p.keyboard.down(steer); await frame();
    assert.equal(await p.evaluate(()=>selection),510,'WASD must preserve worker selection');
    const tracks=start.ants.map(a=>[[a.x,a.y]]);
    let alignment=0;
    async function travel(n) {
      // Advance every simulation tick and render samples throughout the route.
      const batch=await p.evaluate(n=>{
        const frames=[];
        let error=0;
        for (let k=0;k<=n;k++) {
          if(k%9 && k<n) advance();
          else {
            window.poses=null;
            stepFrame();
            if(drawAnts.mode()!=='webgl2'||!poses)throw Error('Missing WebGL worker pass at '+s.tick+' '+workers().length+' '+drawAnts.mode());
            const shown=prev.ants.filter(a=>!a.side&&a.id);
            shown.forEach((a,i)=>{
              // Invert ants.js anatomical offset and compare the interpolated picture.
              const j=i*184, b=workers()[i];
              const X=1.74*(poses[j]-1.74*poses[j+2]), Y=1.74*(poses[j+1]-1.74*poses[j+3]);
              error=Math.max(error,Math.hypot(X-a.x-acc*(b.x-a.x),Y-a.y-acc*(b.y-a.y)));
            });
          }
          frames.push(workers().map(a=>[a.id,a.x,a.y]));
        }
        return {frames,error};
      },n);
      alignment=Math.max(alignment,batch.error);
      for(const row of batch.frames) {
        assert.equal(row.length,8);
        for(const [id,x,y] of row)tracks[id-1].push([x,y]);
      }
    }
    await travel(34);
    assert((await p.evaluate(()=>scout().x)-start.scout)*(leg?-1:1)>120);
    await p.keyboard.up(steer); await frame(); await key('4');
    await travel(leg?137:355); await shot('rim-'+leg);
    await travel(leg?248:100);
    assert.equal(await p.evaluate(()=>selection),510);
    assert(alignment<.03,'WebGL position error '+alignment);
    const north=[];
    for(const {id,path} of start.routes) {
      const ant=start.ants.find(a=>a.id===id);
      assert(Math.hypot(path[0][0]-ant.x,path[0][1]-ant.y)<.2);
      assert(Math.hypot(path.at(-1)[0]-ant.tx,path.at(-1)[1]-ant.ty)<.2);
      const preview=passage(path,start.rocks), actual=passage(tracks[id-1],start.rocks);
      assert.equal(actual.side,preview.side,'Wrong side for worker '+id);
      if(actual.side==='north')north.push(id);
    }
    assert(north.length>0 && north.length<8,'This fixture must exercise both routes');
    console.log({leg,north,alignment});
  }
  assert.deepEqual(errors,[]);
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try {await run(browser)} finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

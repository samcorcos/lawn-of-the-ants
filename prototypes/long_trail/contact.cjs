'use strict';
// node contact.cjs [path/to/The-Long-Trail.html]. Control only the frame clock.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {resolve}=require('node:path');

async function run(browser) {
  const width=Number(process.argv[3]||1440),height=Number(process.argv[4]||900);
  const page=await browser.newPage({offline:true,viewport:{width,height}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
    let now=0,frame;
    performance.now=()=>now;
    window.requestAnimationFrame=fn=>frame=fn;
    window.frames=(n,until)=>{
      for(let i=0;i<n;i++){
        now+=1000/30+.001;frame(now);
        if(until==='live'&&s.ants.some(a=>a.side))break;
        if(until==='fog'&&s.met&&!s.ants.some(a=>a.side))break;
      }
    };
  });
  await page.goto(pathToFileURL(resolve(process.argv[2]||'target/The-Long-Trail.html')).href);
  await page.waitForFunction(()=>typeof s==='object'&&s.tick===0,null,{polling:30});
  const key=k=>page.keyboard.press(k);
  const runFrames=(n=1,until)=>page.evaluate(([n,u])=>frames(n,u),[n,until]);
  async function walk(keys,n,until) {
    for(const k of keys)await page.keyboard.down(k);
    await runFrames(n,until);
    for(const k of keys)await page.keyboard.up(k);
  }
  async function gather(i) {
    const q=await page.evaluate(i=>screen(s.food[i].x,s.food[i].y),i);
    await page.mouse.click(q.x,q.y);
  }
  const alert=()=>page.locator('#alert').innerText();
  const pin=()=>page.evaluate(()=>typeof contactPin==='undefined'?null:contactPin);
  const centered=async target=>{
    const c=await page.evaluate(()=>point(innerWidth/2,innerHeight/2));
    assert(Math.hypot(c.x-target.x,c.y-target.y)<1e-6,'Camera missed the sighting');
  };
  const view=()=>page.evaluate(()=>JSON.stringify([s,orders,selection]));

  await gather(0); await key('m'); await runFrames(); await gather(2); await runFrames(4);
  await walk('sd',71); await walk('d',247,'live');
  assert.match(await alert(),/red scout sighted/i);
  const live=await page.evaluate(()=>s.contact);
  await key('t');
  await centered(live);
  await runFrames();
  await walk('a',90,'fog');
  const last=await page.evaluate(()=>s.contact);
  assert.notDeepEqual(last,live);
  await key('m'); await runFrames(); await key('Space');
  assert(await page.evaluate(()=>frozen&&!s.ants.some(a=>a.side)));
  const paused=await view();
  for(let i=0;i<2;i++){
    await key('t'); await runFrames(2);
    const note=await alert();
    assert(await page.locator('#alert').isVisible());
    assert.match(note,/last sighting/i);
    assert.match(note,/paus/i);
    await centered(last);
    const marker=await pin();
    assert(marker&&Number.isInteger(marker.tick),'Missing last sighting marker');
    assert.deepEqual({x:marker.x,y:marker.y},last);
    assert.equal(marker.tick,await page.evaluate(()=>s.contactTick));
    assert(marker.tick<await page.evaluate(()=>s.tick));
    assert.equal(await view(),paused,'Looking at stale contact changed orders or world');
    if(!i){
      await key('h'); await runFrames(2);
      assert.equal(await pin(),null);
      assert.doesNotMatch(await alert(),/last sighting/i);
    }
  }
  // Sighting time is reconstructed from the order tape, even in fog.
  const remembered=await pin();
  if(process.env.SHOTS)await page.screenshot({path:'target/sighting-'+width+'.png'});
  await page.evaluate(()=>restore(saveObject()));
  assert.equal(await pin(),null);
  await key('t'); await runFrames(2);
  assert.deepEqual(await pin(),remembered);
  assert.equal(await view(),paused);
  await key('Space');
  await walk('d',150,'live');
  assert(await page.evaluate(()=>s.ants.some(a=>a.side)),'Expected red to come back into view');
  assert.equal(await pin(),null,'Marker persisted after contact resumed');
  assert.deepEqual(errors,[]);
  console.log('Live and paused T, last sighting near food, Home and re-acquisition passed.');
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try {await run(browser)} finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

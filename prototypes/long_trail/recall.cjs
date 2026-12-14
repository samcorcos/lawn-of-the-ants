'use strict';
// node recall.cjs [path/to/target/The-Long-Trail.html]. Only the frame clock is controlled.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {resolve}=require('node:path');
const {pathToFileURL}=require('node:url');

async function test(browser){
  const p=await browser.newPage({viewport:{width:1366,height:768},offline:true});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(()=>{
    let frame;
    window.requestAnimationFrame=f=>frame=f;
    window.tick=()=>frame(last+1000/30+.01);
  });
  await p.goto(pathToFileURL(resolve(process.argv[2]||'target/The-Long-Trail.html')).href);
  await p.waitForFunction(()=>typeof s==='object'&&s.tick===0,null,{polling:30});
  const button=id=>p.locator('#'+id);
  const click=id=>button(id).click({force:true});
  const snapshot=()=>p.evaluate(()=>({tick:s.tick,delivered:s.delivered,ants:s.ants.filter(a=>!a.side),selection,orders}));
  const clover=await p.evaluate(()=>screen(s.food[0].x,s.food[0].y));
  await p.mouse.click(clover.x,clover.y);
  await p.keyboard.press('n');
  // Fill the remaining jobs so the recalled ant is the only possible new recruit.
  for(let i=0;i<5;i++)await click('reinforce');
  await p.evaluate(()=>{while(s.tick<120&&workers().filter(a=>a.load).length<3)tick()});
  await click('holdTime');
  const before=await snapshot();
  assert.equal(before.ants.filter(a=>a.patch===0&&a.load===1).length,3);
  await click('less');
  const recalled=await snapshot();
  const worker=recalled.ants.find(a=>a.job===7);
  assert(worker&&worker.load===1&&worker.patch===-1,'Recall must retain cargo and release the trail');
  const others=v=>v.ants.filter(a=>a.id!==worker.id);
  assert.deepEqual(others(recalled),others(before));
  assert.equal(recalled.selection,before.selection);
  assert.equal(recalled.orders.length,before.orders.length+1);
  assert.deepEqual(recalled.orders.at(-1).slice(0,3),[before.tick,1<<worker.id,7]);
  assert.equal(await button('gatherNum').innerText(),'2');
  assert.match(await button('reserves').innerText(),/0 available.*1 returning/);
  assert.match(await button('inbound').innerText(),/3 in transit/);
  for(const id of ['more','reinforce']){
    assert(await button(id).isDisabled());
    const r=await button(id).boundingBox();
    await p.mouse.click(r.x+r.width/2,r.y+r.height/2);
  }
  await p.evaluate(()=>tick());
  assert.deepEqual(await snapshot(),recalled,'Paused or disabled input changed the world');
  await click('holdTime');
  const arrival=await p.evaluate(id=>{
    for(let i=0;i<150;i++){
      const delivered=s.delivered;
      tick();
      const a=workers().find(w=>w.id===id);
      if(a.job===0)return [s.tick,a.load,s.delivered-delivered,D(a,s.nests[0])];
      if(a.job!==7||a.load!==1||!$('more').disabled||!$('reinforce').disabled)throw Error('Released early at '+s.tick);
    }
  },worker.id);
  assert(arrival&&arrival[1]===0&&arrival[2]===1&&arrival[3]<100,'Expected one delivery at home: '+arrival);
  await click('reinforce');
  const final=await snapshot();
  assert.deepEqual(final.orders.at(-1).slice(0,3),[arrival[0],1<<worker.id,5]);
  assert.equal(final.ants.filter(a=>a.patch===0).length,2);
  assert.equal(final.ants.filter(a=>a.job===5).length,6);
  assert.equal(final.ants.find(a=>a.id===0).job,0);
  assert.deepEqual(errors,[]);
  console.log('Recalled worker',worker.id,'at tick',before.tick,'delivered and reassigned at',arrival[0]);
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{await test(browser)}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

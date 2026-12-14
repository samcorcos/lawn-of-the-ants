'use strict';
// node fight.cjs [path/to/The-Long-Trail.html]. Only the frame clock is controlled.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {resolve}=require('node:path');

async function run(browser) {
  const page=await browser.newPage({offline:true,viewport:{width:1440,height:900}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.stack));
  await page.addInitScript(()=>{
    let now=0,frame;
    performance.now=()=>now;
    window.requestAnimationFrame=fn=>frame=fn;
    window.runTicks=(count,event)=>{
      for(let i=0;i<count;i++){
        now+=1000/30+.001;frame(now);
        if(event==='red'&&s.ants.some(a=>a.side))break;
        if(event==='duel'&&my().some(a=>a.duel))break;
      }
    };
  });
  await page.goto(pathToFileURL(resolve(process.argv[2]||'target/The-Long-Trail.html')).href);
  await page.waitForFunction(()=>typeof s==='object'&&s.tick===0,null,{polling:50});
  const step=(n,event)=>page.evaluate(([n,e])=>runTicks(n,e),[n,event]);
  const key=k=>page.keyboard.press(k);
  const action=page.locator('#actionText');
  async function click(point,button='left') {
    const q=await page.evaluate(a=>screen(a.x,a.y),point);
    assert.equal(await page.evaluate(a=>document.elementFromPoint(a.x,a.y)?.id,q),'yard');
    await page.mouse.click(q.x,q.y,{button});
  }
  const cues=[];
  async function command(point,job,n,event) {
    if(job===1)await page.keyboard.down('Shift');
    await click(point,'right');
    if(job===1)await page.keyboard.up('Shift');
    await step(n,event);
    assert.deepEqual(await page.evaluate(()=>my().map(a=>a.job)),[job,job,job]);
    assert(await action.isVisible());
    cues.push(await action.innerText());
  }

  await click(await page.evaluate(()=>s.food[0]));
  await step(30); await key('2');
  assert.equal(await page.evaluate(()=>my().length),5);
  await page.keyboard.down('Shift');
  for(const a of await page.evaluate(()=>my().slice(-2)))await click(a);
  await page.keyboard.up('Shift');
  assert.equal(await page.evaluate(()=>my().length),3);
  await key('m'); await step(1);
  await command({x:1300,y:1480},5,20);
  await command({x:1460,y:1470},1,20);
  await command({x:1750,y:1500},5,540,'red');
  const red=await page.evaluate(()=>s.ants.find(a=>a.side));
  assert(red,'Scout must be visible before targeting it');
  await command(red,6,4);

  // Replace the explicit attack. The guards must engage without another click.
  await command({x:1680,y:1520},5,330,'duel');
  const check=await page.evaluate(()=>{
    const fighters=my().filter(a=>a.duel);
    const onBoard=a=>{const q=screen(a.x,a.y);return document.elementFromPoint(q.x,q.y)===board};
    const visible=fighters.some(a=>onBoard(a)&&s.ants.some(b=>b.side&&D(a,b)<55&&onBoard(b)));
    return {visible,count:fighters.length,tick:s.tick,notice:$('alert').hidden?'':$('alert').innerText};
  });
  console.log(cues,check);
  assert.deepEqual(errors,[]);
  assert(check.visible,'Both the fighting worker and a rival should be visible');
  assert.match(cues[4],/in contact|fighting/i);
  assert.match(cues[4],new RegExp(check.count+' of 3'));
  assert.match(cues[4],/retreat/i);
  assert.match(cues[0],/guard.*auto.?attack/i);
  assert.match(cues[1],/mov.*pass/i);
  assert.match(cues[3],/attack.*engage/i);
  const hint=page.locator('#hint');
  assert(await hint.isVisible());
  assert.match(await hint.innerText(),/auto|retreat/i);
  assert.doesNotMatch(check.notice,/new worker|nest is growing/i);
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try {await run(browser)} finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

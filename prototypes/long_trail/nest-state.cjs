const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path');
(async()=>{
const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try{
const p=await b.newPage({viewport:{width:1440,height:900},offline:true});
const errors=[];p.on('pageerror',e=>errors.push(e.message));
p.setDefaultTimeout(5000);
await p.addInitScript(()=>{let frame;requestAnimationFrame=f=>frame=f;window.step=(n=1)=>{for(let i=0;i<n;i++)frame(last+1000/30+.01)}});
await p.goto(require('node:url').pathToFileURL(path.resolve(process.argv[2]||'target/The-Long-Trail.html')).href);
await p.waitForFunction(()=>typeof s==='object'&&s.tick===0,null,{polling:30});
const ev=code=>p.evaluate(code),k=key=>p.keyboard.press(key),click=id=>p.locator('#'+id).click({force:true});
for(let [width,height] of [[520,720],[720,640],[980,720],[1151,768],[1366,768],[1440,900]]){
 await p.setViewportSize({width,height});
 await p.waitForFunction(()=>board.width===innerWidth,null,{polling:30});
 await ev('step()');
 const gap=await ev("$('toolbar').getBoundingClientRect().left-$('mission').getBoundingClientRect().right");
 assert(gap>0,'surface overlap '+width);
 await k('n');
 const metrics=await ev('[insideNest.scrollWidth-insideNest.clientWidth,insideNest.scrollHeight-insideNest.clientHeight]');
 console.log(width,height,metrics);
 assert(metrics[0]===0,'horizontal scroll '+width);
 await k('n');
}
await k('n');await k('Space');
for(let i=0;i<3;i++)await click('more');
await p.focus('#which');await p.selectOption('#which','2');
await k('Space');assert.equal(await ev('frozen'),false);
await k('Space');assert.equal(await ev('frozen'),true);
await click('more');
assert.match(await p.innerText('#reserves'),/3 gathering elsewhere/);
await ev('step(5)');assert.equal(await ev('s.tick'),0);
await k('Space');await ev('step(10)');await ev('window.early=saveObject()');
const trailId=await ev('crewStatus().carriers[0].id');
const commands=await ev('orders.length');
await click('visit');
assert(await ev('!insideNest.open&&tracking'));
assert.equal(await ev('selection'),1<<trailId);
assert.equal(await ev('orders.length'),commands);
await k('n');
await p.selectOption('#which','0');await ev('step(740)');
assert.equal(await ev('s.food[0].stock'),0);assert(await ev("$('more').disabled"));
await k('n');await ev('restore(early)');await k('n');
assert.equal(await ev('s.tick'),10);assert.equal(await ev('arrivals.length'),0);
assert.equal(await ev('s.delivered'),0);
assert.equal(await ev('s.nests[0].count'),9);
assert(await ev('frozen'));await k('Space');
await ev('step(580)');assert(await ev('s.met'));await click('threat');
assert(await ev('!insideNest.open && Math.abs(cam.x+cam.w/2-s.contact.x)<1'));
// A surface order can interrupt a delivery, even with the cargo attached.
await ev('init()');await k('n');await click('more');await ev('step(60)');
await k('n');await k('3');await k('x');await ev('step(2)');await k('n');
assert.match(await p.innerText('#inbound'),/0 in transit.*1 diverted/);
assert.equal(await ev('crewStatus().idle.length'),7);
await click('findLoad');
assert(await ev('tracking&&my().length===1&&my()[0].load===1'));
await k('r');await ev('step(100)');
assert.equal(await ev('s.delivered'),1);
// A scout can be part of a mixed foraging selection.
await ev('init()');
const worker=await ev('screen(workers()[0].x,workers()[0].y)');
await p.keyboard.down('Shift');await p.mouse.click(worker.x,worker.y);await p.keyboard.up('Shift');
const clover=await ev('screen(s.food[0].x,s.food[0].y)');
await p.mouse.click(clover.x,clover.y);await k('n');await ev('step(67)');
assert.equal(await ev('scout().load'),1);
assert.equal(await ev("Number($('inbound').innerText.match(/(\\d+) in transit/)[1])"),await ev("s.ants.filter(a=>!a.side).reduce((n,a)=>n+a.load,0)"));
// A newer contact across the map must not steal the home alarm.
await ev('init();begin();for(let i=0;i<300;i++)advance();give(1,1,2600,1600);for(let i=0;i<327;i++)advance()');
await k('n');
assert(await ev('homeIntruder() && D(s.contact,homeIntruder())>1000'));
assert.match(await p.innerText('#threat'),/intruder/);
for(const action of [()=>click('threat'),()=>k('t')]){
 if(!await ev('insideNest.open'))await k('n');
 await action();
 assert(await ev('!insideNest.open && D(homeIntruder(),{x:cam.x+cam.w/2,y:cam.y+cam.h/2})<1'));
}
assert.deepEqual(errors,[]);
console.log('PASS two routes, pause, depleted stock, early save, contact button');
}finally{await b.close()}
})().catch(e=>{console.error(e.message.slice(0,260),e.stack?.split('\n').slice(-4));process.exitCode=1})

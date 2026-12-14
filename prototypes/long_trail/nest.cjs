const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path');
(async()=>{
const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try{
const p=await b.newPage({viewport:{width:1366,height:768},offline:true});
const errors=[];p.on('pageerror',e=>{console.error(e.message.slice(0,180));errors.push(e.message)});
p.setDefaultTimeout(4500);
await p.addInitScript(()=>{let tick;requestAnimationFrame=f=>tick=f;window.step=(n=1)=>{for(let i=0;i<n;i++)tick(last+1000/30+.01)}});
await p.goto(require('node:url').pathToFileURL(path.resolve(process.argv[2]||'target/The-Long-Trail.html')).href);
await p.waitForFunction(()=>typeof s==='object'&&s.tick===0,null,{polling:30});
const ev=code=>p.evaluate(code),k=key=>p.keyboard.press(key),click=id=>p.locator('#'+id).click({force:true}),shot=name=>process.env.SHOTS&&p.screenshot({path:'target/nest-'+name+'.jpg',quality:88});
await ev('step()');await shot('surface');await k('n');await shot('start');
assert.equal(await ev('s.tick'),0);assert.equal(await ev('insideNest.open'),true);
await click('more');await click('more');await click('more');await click('reinforce');
await ev('step(232)');
console.log(await p.locator('#colony').innerText());
await shot('loaded');
assert.equal(await ev('crewStatus().guards.length'),1);assert.equal(await ev('crewStatus().carriers.length'),3);
assert(await ev('s.brood>0&&s.delivered>3'));
await k('Space');const tick=await ev('s.tick');
await click('less');await ev('step(10)');
assert.equal(await ev('s.tick'),tick);assert.equal(await ev('crewStatus().carriers.length'),2);
await click('standDown');await k('n');await ev('step(1)');
assert.equal(await ev('insideNest.open'),false);assert.equal(await ev('selection'),1);
await k('Space');await ev('step(10)');
const before=await ev('JSON.stringify(s)');await ev('restore(saveObject())');
assert.equal(await ev('JSON.stringify(s)'),before);
await click('inside');await p.setViewportSize({width:820,height:620});await ev('step()');await shot('small');
await k('Escape');await ev('step(1)');assert.equal(await ev('insideNest.open'),false);
await k('n');await k('Space');await ev('step(360)');assert(await ev('s.met'));await shot('threat');
await k('t');assert.equal(await ev('insideNest.open'),false);
assert.deepEqual(errors,[]);
console.log('PASS assignments, live food, brood, replay, contact return.');
}finally{await b.close()}
})().catch(e=>{console.error(String(e).slice(0,500),e.stack?.split('\n').slice(-4));process.exitCode=1})

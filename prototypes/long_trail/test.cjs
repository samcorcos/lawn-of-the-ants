const {chromium}=require("playwright"),path=require("path"),assert=require('assert').strict;
(async()=>{
const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try{
const p=await b.newPage({viewport:{width:1440,height:900},offline:true});
const errors=[];p.on('pageerror',e=>{errors.push(e);console.log('ERROR',String(e),e.stack.slice(0,420))});p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,180))});
await p.addInitScript(()=>{let step;window.requestAnimationFrame=f=>step=f;window.go=(n)=>{for(let i=0;i<n;i++)step(last+1000/30+.01)}});
await p.goto(require('url').pathToFileURL(path.resolve(process.argv[2]||'target/The-Long-Trail.html')).href);
await p.waitForFunction(()=>typeof s==='object'&&s.tick===0,null,{polling:100,timeout:5000});
const ev=code=>p.evaluate(code), shot=async name=>p.screenshot({path:'target/'+name+'.jpg',quality:85});
await shot('arrive');
console.log(await ev('[drawAnts.mode(),s.tick,cam,s.food[0],s.nests]'));
const key=k=>p.keyboard.press(k);
const at=async (code,button='left')=>{const q=await ev('(()=>{const p='+code+';return screen(p.x,p.y)})()');await p.mouse.click(q.x,q.y,{button})};

// Scout steering is independent of the selected workers and their camera.
const retry=async()=>{await key('Escape');await p.locator('#retry').click();await ev('go(1)')};
const steer=async()=>{await p.keyboard.down('d');await ev('go(12)');await p.keyboard.up('d')};
await key('3');
const crew=await ev('selection'), start=await ev('scout().x');
assert.equal(crew,510);
await key('f');
await steer();
assert.equal(await ev('selection'),crew,'steering replaced the worker selection');
assert(await ev('tracking && Math.abs(cam.y+cam.h/2-my()[0].y)<10'),'lost worker follow');
assert(await ev('scout().x')>start+20);
assert(await ev('workers().every(a=>a.job===0)'));
await at('({x:700,y:1010})','right');
await ev('go(2)');
assert(await ev('workers().every(a=>a.job===5) && scout().job===0'),'guard order went to scout');
await key('1');
await steer();
await at('({x:815,y:1280})','right');
await ev('go(2)');
assert(await ev('scout().job===1 && scout().tx===815 && scout().ty===1280'),'key release canceled the next click');
await retry();

// E rallies six workers. A scout food click can use only the two still idle.
await key('e');
const followers=await ev('bits(workers().filter(a=>a.job===4))');
assert.equal(await ev('workers().filter(a=>a.job===4).length'),6);
await at('s.food[0]');
assert.equal(await ev('bits(workers().filter(a=>a.job===4))'),followers,'food drafted followers');
assert.equal(await ev('workers().filter(a=>a.patch===0).length'),2);
const n=await ev('orders.length');
await at('s.food[0]');
assert.equal(await ev('orders.length'),n,'no idle workers should mean no order');
assert.equal(await ev('scout().job'),0);
assert.match(await p.locator('#alert').innerText(),/No idle workers/);
await key('q');
assert(await ev('workers().every(a=>a.patch===0)'));
const busy=await ev('orders.length');
await at('s.food[0]');
assert.equal(await ev('orders.length'),busy,'food drafted the scout');
await retry();
console.log('PASS independent scout, worker orders, rally and no-idle food click');

await at('s.food[0]');await ev('go(4)');console.log(await ev('[orders,s.ants.map(a=>a.job)]'));
assert.equal(await ev('workers().filter(a=>a.patch===0).length'),3);
await p.keyboard.down("d");await ev('go(86)');await p.keyboard.up("d");await ev('go(2)');await shot('trail');
assert(await ev('tracking && Math.abs(cam.x+cam.w/2-scout().x)<30'),'lost scout follow');
console.log(await ev('[s.tick,scout(),s.delivered,orders.length]'));
await ev('for(let j=0;j<340;j++)advance();go(1)');await key('m');await ev('go(1)');await shot('map');
console.log(await ev('[s.tick,s.met,s.delivered,s.nests]'));
await key('h');await key('3');await ev('go(1)');await at('({x:910,y:1160})','right');await ev('go(7)');await shot('force');
await ev('for(let j=0;j<240;j++)advance();go(1)');
await key('t');
assert(await ev('s.contact && Math.abs(cam.x+cam.w/2-s.contact.x)<1 && Math.abs(cam.y+cam.h/2-s.contact.y)<1'),'T missed the contact');
assert(await ev('s.ants.filter(a=>a.side).every(a=>a.job===-1 && a.patch===-1)'),'rival intent escaped fog');
await ev('go(1)');await shot('enemy');
await key('Escape');await shot('menu');await p.locator('#guideBtn').click({force:true});
await shot('guide');
const expected=await ev('JSON.stringify(s)');await ev('restore(saveObject())');assert.equal(await ev('JSON.stringify(s)'),expected);
console.log('replay ok',await ev('[s.tick,s.met,s.nests]'));assert.equal(errors.length,0);
}finally{await b.close()}
})().catch(e=>{console.error(e);process.exit(1)})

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
await at('s.food[0]');await ev('go(4)');console.log(await ev('[orders,s.ants.map(a=>a.job)]'));
assert.equal(await ev('workers().filter(a=>a.patch===0).length'),3);
await p.keyboard.down("d");await ev('go(86)');await p.keyboard.up("d");await ev('go(2)');await shot('trail');
console.log(await ev('[s.tick,scout(),s.delivered,orders.length]'));
await ev('for(let j=0;j<340;j++)advance();go(1)');await key('m');await ev('go(1)');await shot('map');
console.log(await ev('[s.tick,s.met,s.delivered,s.nests]'));
await key('h');await key('3');await ev('go(1)');await at('({x:910,y:1160})','right');await ev('go(7)');await shot('force');
await ev('for(let j=0;j<240;j++)advance();go(1)');
await key('t');await ev('go(1)');await shot('enemy');
await key('Escape');await shot('menu');await p.locator('#guideBtn').click({force:true});
await shot('guide');
const expected=await ev('JSON.stringify(s)');await ev('restore(saveObject())');assert.equal(await ev('JSON.stringify(s)'),expected);
console.log('replay ok',await ev('[s.tick,s.met,s.nests]'));assert.equal(errors.length,0);
}finally{await b.close()}
})().catch(e=>{console.error(e);process.exit(1)})

// This is a view of the existing simulation. Orders use the same command tape as the yard.
const insideNest=$('colony'), chamber=$('burrow').getContext('2d'), patchPicker=$('which');
let earth, hatchTime=-100, arrivals=[], colHint='', hintEnd=0, lastFrame=-1;
function resetNest(){
 if(insideNest.open)insideNest.close();
 arrivals=[]; hatchTime=-100; colHint=''; hintEnd=0;
 patchPicker.replaceChildren(); lastFrame=-1;
}
function noteNest(a,b){
 if(b.delivered>a.delivered)arrivals.push({at:b.tick,amount:b.delivered-a.delivered});
 if(arrivals.length && b.tick-arrivals[0].at>50)arrivals.shift();
 if(a.brood===1&&!b.brood)hatchTime=b.tick;
}
function enterNest(){
 if(!s||s.end||$('pause').open||insideNest.open)return;
 finishSteering();keys={};drag=hover=hoverPlan=null;
 if(!earth){
  earth=document.createElement('canvas');earth.width=1600;earth.height=640;
  const c=earth.getContext('2d');c.scale(1.6,1.6);paintSoil(c);
 }
 insideNest.showModal();drawNest(true);
}
function leaveNest(){
 insideNest.close();keys={};last=performance.now();hover=hoverPlan=null;
 render(1);hud();
}
function nestPause(){
 frozen=!frozen;notice=null;last=performance.now();drawNest(true);
}
$('inside').onclick=enterNest;$('above').onclick=leaveNest;
insideNest.oncancel=e=>{e.preventDefault();leaveNest()};
$('holdTime').onclick=nestPause;
function homeIntruder(){
 return closest(s.ants.filter(a=>a.side),s.nests[0],320);
}
function viewNestAlarm(){
 const intruder=homeIntruder();
 leaveNest();
 if(!intruder)return showSightingOrHome('t');
 // The latest sighting can be far from the attack the player is responding to.
 contactPin=oldCamera=null;tracking=false;notice=null;
 aim(intruder.x,intruder.y,Math.max(cam.z,1.06));render(1);hud();
}
$('threat').onclick=viewNestAlarm;
patchPicker.onchange=()=>drawNest(true);
// Bridge the two views without cancelling the worker's current assignment.
$('visit').onclick=()=>{
 const {food,carriers}=crewStatus();
 if(!food)return;
 leaveNest();contactPin=oldCamera=null;tracking=false;
 const worker=carriers.find(a=>a.duel)||carriers.find(a=>a.load)||carriers[0];
 if(worker){select(1<<worker.id);track()}
 else aim(food.x,food.y,Math.max(cam.z,1.17));
 render(1);hud();
};
$('findLoad').onclick=()=>{
 const ant=s.ants.find(a=>!a.side&&a.load&&a.job!==3&&a.job!==7);
 if(!ant)return;
 leaveNest();contactPin=oldCamera=null;tracking=false;
 select(1<<ant.id);track();render(1);hud();
};
function crewStatus(){
 const home=s.nests[0], crew=workers(), i=+patchPicker.value;
 const idle=crew.filter(availableWorker);
 const guards=crew.filter(a=>a.job===5&&Math.hypot(a.tx-home.x,a.ty-home.y)<145);
 const carriers=crew.filter(a=>a.patch===i&&[2,3].includes(a.job));
 return {home,crew,idle,guards,carriers,i,food:s.food[i]};
}
function assignOne(gather,add){
 const {home,idle,guards,carriers,i,food}=crewStatus();
 if(add&&gather&&!food?.stock)return;
 const from=add?idle:gather?carriers:guards;
 const target=add&&gather?food:home;
 const worker=from.sort((a,b)=>Number(a.duel)-Number(b.duel)||Number(!!a.load)-Number(!!b.load)||D(a,target)-D(b,target))[0];
 if(!worker)return;
 const mask=1<<worker.id;
 if(!add)give(mask,7,home.x,home.y);
 else if(gather)give(mask,2,food.x,food.y,i);
 else {
  const angle=(worker.id*2.4)%tau;
  give(mask,5,home.x+100*Math.cos(angle),home.y+100*Math.sin(angle));
 }
 colHint='Worker '+worker.id+(!add?' is returning home.':gather?' is heading to the '+kinds[food.kind].toLowerCase()+'.':' is moving to guard the entrance.');
 hintEnd=s.tick+72;drawNest(true);
}
for(const [id,gather,add] of [['more',true,true],['less',true,false],['standDown',false,false],['reinforce',false,true]]){
 $(id).onclick=()=>assignOne(gather,add);
}
function drawNest(force=false){
 if(!insideNest.open||!s)return;
 if(!force&&lastFrame===s.tick)return;
 lastFrame=s.tick;
 const text=(id,v)=>{if($(id).textContent!==String(v))$(id).textContent=v};
 const home=s.nests[0], all=workers(), red=s.ants.filter(a=>a.side);
 const threat=homeIntruder();
 // Never synthesize an unknown cache or disclose its current amount through fog.
 const known=s.food.map((f,i)=>f?i:-1).filter(i=>i>=0);
 if(known.join(',')!==Array.from(patchPicker.options,o=>o.value).join(',')){
  const old=patchPicker.value;
  patchPicker.replaceChildren(...known.map(i=>{
   const f=s.food[i],same=known.filter(k=>s.food[k].kind===f.kind);
   const direction=['E','SE','S','SW','W','NW','N','NE'][(8+Math.round(4*Math.atan2(f.y-home.y,f.x-home.x)/Math.PI))%8];
   const byDistance=same.sort((a,b)=>D(s.food[a],home)-D(s.food[b],home));
   const range=byDistance.indexOf(i)===0?'near':byDistance.at(-1)===i?'far':'mid';
   const name=kinds[f.kind]+(same.length>1?' · '+range+' '+direction:'');
   return new Option(name,String(i));
  }));
  patchPicker.value=known.map(String).includes(old)?old:String(known.find(i=>all.some(a=>a.patch===i))??known[0]);
 }
 const {crew,guards,idle,carriers,food}=crewStatus();
 const returning=crew.filter(a=>a.job===7).length;
 // An interrupted carrier may still hold food after a direct guard order.
 const loaded=s.ants.filter(a=>!a.side&&a.load);
 const incoming=loaded.reduce((n,a)=>n+([3,7].includes(a.job)?a.load:0),0);
 const diverted=loaded.reduce((n,a)=>n+a.load,0)-incoming;
 const onOtherTrails=crew.filter(a=>a.patch>=0&&a.patch!==+patchPicker.value).length;
 const resting=crew.length-idle.length-guards.length-carriers.length-returning-onOtherTrails;
 const full=home.count>=28,ready=home.stock>=3;
 text('nestClock',(frozen?'Paused':!started?'Ready':'Live')+' · '+clock(s.tick));
 text('holdTime',frozen?'Resume':'Pause');
 text('storeTag',home.stock+' food stored');
 text('inbound',s.delivered+' food delivered · '+incoming+' in transit'+(diverted?' · '+diverted+' diverted':''));
 text('broodTag',full?'Nest full':s.brood?'New worker in '+Math.ceil(s.brood/30)+'s':ready?'Worker funded':'Nursery');
 const nursery=full?'At capacity · Spare food can repair the nest':s.brood?(home.count<5?'Brood developing at home':'Your nest spends 3 food per worker'):ready?'Food ready for the next worker':home.count<5?'Emergency brood available':(3-home.stock)+' more food to start a worker';
 text('nurseryLine',nursery);
 text('totalWorkers',crew.length+(crew.length===1?' worker':' workers'));
 text('reserves',[idle.length+' available',onOtherTrails?onOtherTrails+' gathering elsewhere':'',returning?returning+' returning':'',resting?resting+' on other duties':''].filter(Boolean).join(' · '));
 $('findLoad').hidden=!diverted;
 text('visit',carriers.length?'Follow forager ↑':'Locate patch ↑');
 $('visit').disabled=!food;
 text('gatherNum',carriers.length);text('guardNum',guards.length);
 const value=food&&[1,3].includes(food.kind)?2:1;
 const age=food&&food.last!==s.tick?'seen '+clock(s.tick-food.last)+' ago':'left';
 const amounts=food?.stock+' loads '+age+' · '+value+' food each';
 text('capacity',food?.stock?amounts:(carriers.length?'Source empty · Finishing trips':'Empty · Choose another source'));
 text('defence',home.hp+'% health · '+guards.filter(a=>D(a,home)<155).length+' in position');
 $('less').disabled=!carriers.length;$('more').disabled=!idle.length||!food?.stock;
 $('standDown').disabled=!guards.length;$('reinforce').disabled=!idle.length;
 const engaged=crew.filter(a=>a.duel).length;
 $('threat').hidden=!red.length;
 text('threatLabel',threat?'View intruder':'View contact');
 $('news').classList.toggle('urgent',!!red.length);
 const report=threat?'Red is near home.':red.length?red.length+' red in sight'+(engaged?' · '+engaged+' workers fighting.':'.'):null;
 const tip=hintEnd>s.tick?colHint:diverted?'Find the carrier and press R to deliver.':s.tick-hatchTime<75?'A worker has emerged at home.':!idle.length?'Recall a worker to free it for another job.':!food?.stock?'Scout for fresh food or choose a different trail.':'Send a worker to gather or guard. Orders continue on the surface.';
 text('assignment',report||tip);
 paintContents(home,s.tick/30);
}
function paintContents(home,time){
 const c=chamber;
 c.setTransform(1.6,0,0,1.6,0,0);c.drawImage(earth,0,0,1000,400);
 const oval=(x,y,w,h,fill,angle=0)=>{
  c.fillStyle=fill;c.beginPath();c.ellipse(x,y,w,h,angle,0,tau);c.fill();
 };
 function grain(x,y,r,i){
  const paint=c.createRadialGradient(x-r*.35,y-r*.45,.3,x,y,r*1.2);
  paint.addColorStop(0,'#ffefb4');paint.addColorStop(.29,i%3?'#f8b74b':'#eed982');
  paint.addColorStop(.85,i%3?'#9a4b1e':'#936022');paint.addColorStop(1,'#351d15');
  oval(x+2,y+3,r*1.2,r*.94,'#1d0e0b70',i);oval(x,y,r,r*.84,paint,i);
  oval(x-r*.28,y-r*.37,r*.22,r*.12,'#fff7ccbf',i*.34);
 }
 const count=Math.min(home.stock,90);
 for(let i=0;i<count;i++){
  const angle=i*2.39996,r=Math.sqrt(i);
  grain(216+r*10.2*Math.cos(angle),217+r*5.1*Math.sin(angle),11.8-(i%4),i);
 }
 if(!home.stock)oval(216,223,80,16,'#33170729');
 for(const event of arrivals){
  const a=(s.tick-event.at)/50;
  const x=a<.33?500+3*Math.sin(12*a):500-284*(a-.33)/.67;
  const y=a<.33?34+313*a:138+77*(a-.33)/.67+6*Math.sin(a*20);
  c.save();c.globalAlpha=Math.max(0,1-a*a);
  for(let j=0;j<Math.min(event.amount,4);j++)grain(x+j*6,y+j*6,6,j);
  c.restore();
 }
 if(s.brood){
  const k=1-s.brood/255;
  c.save();c.translate(780,214);c.rotate(-.15);
  c.scale(.62+.38*k,.62+.38*k);
  oval(3,8,65,28,'#2b150b66');
  for(let i=0;i<10;i++){
   const x=10*i-44,y=Math.sin(i*.48+1)*5+Math.sin(time*2+i*.5)*1.2;
   const r=10+Math.sin(i*.32)*13;
   const shade=c.createRadialGradient(x-3,y-11,1,x,y,r*1.26);
   shade.addColorStop(0,'#fffef5');shade.addColorStop(.52,'#f9e6c2');shade.addColorStop(1,'#996341');
   oval(x,y,r*.66,r,shade,.14);
  }
  oval(51,-3,7,9,'#c6986d');oval(55,-4,2,2,'#814927');
  c.restore();
 }
 c.save();c.translate(500,295);drawQueen(c,time);c.restore();
}

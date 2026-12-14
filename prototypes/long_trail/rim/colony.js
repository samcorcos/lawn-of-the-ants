// This is a view of the existing simulation. Orders use the same command tape as the yard.
const insideNest=$('colony'), chamber=$('burrow').getContext('2d'), patchPicker=$('which');
let earth, hatchTime=-100, arrivals=[], colHint='', hintEnd=0, lastFrame=-1;
function resetNest(){
 if(insideNest.open)insideNest.close();council=false;
 arrivals=[]; hatchTime=-100; colHint=''; hintEnd=0;
 patchPicker.replaceChildren(); lastFrame=-1;
}
function noteNest(a,b){
 const arrived=a.ants.filter(worker=>!worker.side&&!worker.branch&&worker.load&&!(b.fallen&(1<<worker.id))&&b.ants.some(after=>!after.side&&after.id===worker.id&&!after.load)).reduce((n,worker)=>n+worker.load,0);if(arrived)arrivals.push({at:b.tick,amount:arrived});
 if(arrivals.length && b.tick-arrivals[0].at>50)arrivals.shift();
 if(a.brood>0&&!b.brood)hatchTime=b.tick;
}
function enterNest(){
 if(!s||s.end||$('pause').open||insideNest.open)return;
 finishSteering();keys={};drag=hover=hoverPlan=null;
 if(!earth){
  earth=document.createElement('canvas');earth.width=1600;earth.height=640;
  const c=earth.getContext('2d');c.scale(1.6,1.6);paintSoil(c);
 }
 council=false;insideNest.showModal();drawNest(true);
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
 const ant=s.ants.find(a=>!a.side&&!a.branch&&a.load&&a.job!==3&&a.job!==7);
 if(!ant)return;
 leaveNest();contactPin=oldCamera=null;tracking=false;
 select(1<<ant.id);track();render(1);hud();
};
function crewStatus(){
 const home=s.nests[0], crew=workers().filter(a=>!a.branch), i=+patchPicker.value;
 const idle=crew.filter(availableWorker);
 const guards=crew.filter(a=>a.job===5&&Math.hypot(a.tx-home.x,a.ty-home.y)<145);
 const carriers=crew.filter(a=>a.patch===i&&[2,3].includes(a.job));
 return {home,crew,idle,guards,carriers,i,food:s.food[i]};
}
function routeOrder(i,n){
 give(1,19,n,0,i,true);
}
$('maintain').onclick=()=>{
 const {i,carriers}=crewStatus(),r=s.route;
 const stop=r?.patch===i&&!r.stopped;
 routeOrder(i,stop?0:r?.patch===i?r.target:Math.max(2,carriers.length));
 drawNest(true);
};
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
 if(gather&&s.route?.patch===i&&!s.route.stopped)routeOrder(i,carriers.length+(add?1:-1));
 colHint='Worker '+worker.id+(!add?' is returning home.':gather?' is heading to the '+kinds[food.kind].toLowerCase()+'.':' is moving to guard the entrance.');
 hintEnd=s.tick+72;drawNest(true);
}
for(const [id,gather,add] of [['more',true,true],['less',true,false],['standDown',false,false],['reinforce',false,true]]){
 $(id).onclick=()=>assignOne(gather,add);
}
function crewOrder(job,add){
 const {crew,idle,home}=crewStatus();
 const onJob=crew.filter(a=>a.job===job);
 const role=job===8?'nurse':'digger';
 if(add&&(onJob.length>=3||job===9&&s.rooms>=2))return;
 const worker=(add?idle:onJob).sort((a,b)=>D(a,home)-D(b,home))[0];
 if(!worker)return;
 const mask=1<<worker.id;
 if(add){
  selection&=~mask;
  if(!selection){selection=scout()?1:0;tracking=false}
  for(const key in groups)groups[key]&=~mask;
 }
 give(mask,add?job:worker.inside?0:7,home.x,home.y,-1,true);
 colHint=add?'Worker '+worker.id+' assigned as a '+role+'.':worker.inside?'Worker '+worker.id+' is free at the entrance.':'Worker '+worker.id+' is on the way home.';
 hintEnd=s.tick+54;
 drawNest(true);
}
for(const [job,id] of [[8,'nurse'],[9,'dig']]){
 $(id+'Up').onclick=()=>crewOrder(job,true);
 $(id+'Down').onclick=()=>crewOrder(job,false);
}
function royalState(){
 if(!s.royal&&s.nests[0].count<12)return 'Rebuilding · '+s.nests[0].count+' / 12 ants';
 if(!s.royal)return 'Queen · '+Math.min(18,s.nests[0].stock)+' / 18 food';
 return s.nurses?'Queen in '+Math.ceil((2401-s.royal)/(30*s.nurses))+'s':'Queen paused · Needs care';
}
$('breed').onclick=()=>{
 if(!s.rooms)return;
 give(1,10,s.founder?0:1,0,-1,true);
 hintEnd=0;drawNest(true);
};
// Preview only reassignments that can be issued as one existing job order.
// Never predict food arrival or use a nurse who is still walking back.
function laborChoice(){
 if(s.founder||s.royal===2401||s.rooms===2)return null;
 const crew=workers().filter(a=>!a.branch);
 const dig=crew.filter(a=>a.job===9),care=crew.filter(a=>a.job===8);
 const atCap=workers().length+1>=s.cap;
 if(atCap&&!dig.length&&s.nurses){
  const worker=care.find(a=>a.inside);
  const label=s.dig?'Resume digging':'Dig a chamber';
  const cost=s.dig?'The chamber is partly dug.':'Five food adds nine spaces.';
  return {mask:1<<worker.id,job:9,label,explain:'No room for brood. '+cost,move:'A nurse is digging. Brood can resume once there’s space.'};
 }
 if(atCap||s.dig||s.brood||!s.diggers||s.diggers!==dig.length||
    s.nurses!==care.length||dig.length+care.length>3||s.nests[0].stock>=5)return null;
 const supply=s.nests[0].stock,seconds=Math.ceil(20/(s.diggers+s.nurses));
 const time=supply>=3?'in '+seconds+'s':'· '+seconds+'s once fed';
 return {
  mask:bits(dig),job:8,label:'Raise a worker '+time,
  explain:(5-supply)+' more food for 9 spaces. Switch to brood for 3 food instead.',
  move:'Digging stopped. Use + to start it again when you need space.'
 };
}
$('prioritize').onclick=()=>{
 const choice=laborChoice();
 if(!choice)return;
 give(choice.mask,choice.job,s.nests[0].x,s.nests[0].y,-1,true);
 colHint=choice.move;hintEnd=s.tick+105;
 drawNest(true);
};
function broodState(){
 if(s.founder)return royalState();
 const n=s.nests[0];
 if(workers().length+1>=s.cap)return s.rooms<2?'Full · Dig a chamber':'Nest full';
 if(!s.nurses)return s.brood?'Brood paused · N':'Assign a nurse · N';
 if(s.brood)return 'Worker in '+Math.ceil(s.brood/(s.nurses*30))+'s';
 if(!s.dig&&s.diggers&&n.stock<5)return 'Saving for chamber';
 return Math.min(3,n.stock)+' / 3 food for brood';
}
function digState(){
 if(s.rooms>=2)return 'All chambers open';
 if(s.dig)return s.diggers?'Room in '+Math.ceil((600-s.dig)/(s.diggers*30))+'s':'Digging paused';
 return s.diggers?Math.min(s.nests[0].stock,5)+' / 5 food to dig':'Dig a chamber · N';
}
function drawNest(force=false){
 if(!insideNest.open||!s)return;
 if(!force&&lastFrame===s.tick)return;
 lastFrame=s.tick;
 const text=(id,v)=>{if($(id).textContent!==String(v))$(id).textContent=v};
 $('switchNest').hidden=s.royal!==2401;
 $('switchNest').textContent=council?'Home · B':s.outpost.site?'Daughter · B':'Settle · B';
 $('colTitle').textContent=council?(s.outpost.site?siteName(s.outpost.site):'Choose a landing'):'Inside the nest';
 $('homeLedger').hidden=council;$('branchLedger').hidden=!council;
 $('queenTag').textContent=council&&s.outpost.landed?'Daughter queen':'Queen';
 if(council){drawCouncil();return}
 const home=s.nests[0], all=workers().filter(a=>!a.branch), red=s.ants.filter(a=>a.side);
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
   const name=i>=10?siteName(i)+' · '+kinds[f.kind]:kinds[f.kind]+(same.length>1?' '+direction+' '+range:'');
   return new Option(name,String(i));
  }));
  patchPicker.value=known.map(String).includes(old)?old:String(known.find(i=>all.some(a=>a.patch===i))??known[0]);
 }
 for(const option of patchPicker.options){
  const i=+option.value;
  if(!option.dataset.name)option.dataset.name=option.text;
  const n=all.filter(a=>a.patch===i).length;
  const label=(s.route?.patch===i?(s.route.stopped?'! ':'↻ '):'')+option.dataset.name+(n?' ×'+n:!s.food[i].stock?' (empty)':'');
  if(option.text!==label)option.text=label;
 }
 const {crew,guards,idle,carriers,food}=crewStatus();
 const returning=crew.filter(a=>a.job===7).length;
 // An interrupted carrier may still hold food after a direct guard order.
 const loaded=s.ants.filter(a=>!a.side&&!a.branch&&a.load);
 const incoming=loaded.reduce((n,a)=>n+([3,7].includes(a.job)?a.load:0),0);
 const diverted=loaded.reduce((n,a)=>n+a.load,0)-incoming;
 const onOtherTrails=crew.filter(a=>a.patch>=0&&a.patch!==+patchPicker.value).length;
 const nurses=crew.filter(a=>a.job===8),diggers=crew.filter(a=>a.job===9);
 const resting=crew.length-idle.length-guards.length-carriers.length-returning-onOtherTrails-nurses.length-diggers.length;
 const full=workers().length+1>=s.cap;
 const choice=laborChoice();
 const reserving=!s.founder&&!s.brood&&!s.dig&&s.diggers>0&&home.stock<5;
 const canRaise=home.count>=12||s.royal>0;
 $('breed').hidden=!s.rooms;
 $('breed').disabled=!s.founder&&!canRaise;
 text('breed',s.founder?'Return to workers':s.royal?'Resume queen':'Raise queen');
 text('legacyGoal',s.founder?royalState():'Daughter queen');
 text('legacyInfo',s.founder?(s.royal?'Switch back to pause. Progress is safe.':!canRaise?'Nurses replace losses first, then save for her.':'Saving 18 food. Worker brood is paused.'):!s.rooms?'Dig for space · Grow to 12 ants · Save 18 food':s.royal?'Care paused. Progress is safe.':!canRaise?'Grow to 12 ants first.':'18 food · Diverts nurses from workers');
 if(s.royal===2401){
  $('breed').hidden=true;
  text('legacyGoal',s.outpost.landed?siteName(s.outpost.site):'Daughter queen');
  text('legacyInfo',s.outpost.landed?s.outpost.born+(s.outpost.secured?' raised · B to manage':' / 3 workers raised · B to manage'):s.outpost.site?'Founding party on the move · B to follow':'Ready · B to choose a site');
 }
 text('nestClock',(frozen?'Paused':!started?'Ready':'Live')+' · '+clock(s.tick));
 text('holdTime',frozen?'Resume':'Pause');
 text('storeTag',home.stock+' food stored');
 text('inbound',s.delivered+' food delivered · '+incoming+' in transit'+(diverted?' · '+diverted+' diverted':''));
 text('broodTag',s.founder?royalState():s.brood&&s.nurses?broodState():s.brood?'Paused · Needs care':full?'Nursery full':'Nursery');
 $('digTag').hidden=!s.dig&&!s.rooms;
 $('digTag').style.left=s.rooms===1&&s.dig?'82%':'18%';
 text('digTag',s.dig?digState():s.rooms===2?'Two chambers':'First chamber');
 text('nurseryLine',s.founder?(!canRaise?'Replacing lost workers before raising the queen':'Worker brood paused for the new queen'):s.diggers&&!s.dig?'Diggers reserve the next 5 food':s.brood?broodState():full?'No room for brood':s.nurses?broodState():'Assign a nurse to raise workers');
 $('prioritize').hidden=!choice;
 $('liveLine').classList.toggle('decision',!!choice);
 if(choice){
  text('nurseryLine',choice.explain);
  text('prioritize',choice.label);
  $('prioritize').title=choice.job===8?'Move all diggers to brood care':'Move one nurse to excavation';
 }
 if(reserving){
  text('storeTag',home.stock+' / 5 food reserved to dig');
  if(s.nurses&&!full)text('broodTag','Waiting for food');
 }
 text('totalWorkers',crew.length+' home workers · '+home.count+' / '+(s.cap+Math.min(3,s.outpost.born))+' ants');
 text('nurseNum',nurses.length);text('digNum',diggers.length);
 const feedInfo=s.founder?royalState():full?'At capacity':nurses.length>s.nurses?nurses.length-s.nurses+' walking home':s.brood?broodState().replace(' · N',''):s.nurses?'3 food each · '+Math.ceil(20/s.nurses)+'s':'3 food → 1 worker';
 const digInfo=s.rooms===2?'Both chambers open':diggers.length>s.diggers?diggers.length-s.diggers+' walking home':s.dig?digState():s.diggers?'5 food first · '+Math.ceil(20/s.diggers)+'s':s.rooms?'Optional · 5 food → 9 spaces':'5 food → 9 more spaces';
 const left=s.founder?2401-Math.max(1,s.royal):s.brood||600;
 const staffed=s.nurses===nurses.length&&s.nurses>0;
 const showGain=staffed&&idle.length&&nurses.length<3&&(s.founder?s.royal>0:s.brood>0&&!full);
 const faster=Math.ceil(left/(30*(s.nurses+1)));
 text('feedText',reserving&&s.nurses&&!full?'Waiting · Digging takes food first':showGain?Math.ceil(left/(30*s.nurses))+'s · Add one for '+faster+'s':feedInfo);text('digText',digInfo);
 for(const [role,team] of [['nurse',nurses],['dig',diggers]]){
  $(role+'Down').disabled=!team.length;
  $(role+'Up').disabled=!idle.length||team.length>=3||(role==='dig'?s.rooms>=2:full&&!s.founder);
  $(role+'Num').closest('.role').classList.toggle('active',!!team.length);
 }
 text('reserves',[idle.length+' available',onOtherTrails?onOtherTrails+' gathering elsewhere':'',returning?returning+' returning':'',resting?resting+' on other duties':''].filter(Boolean).join(' · '));
 $('findLoad').hidden=!diverted;
 text('visit',carriers.length?'Follow forager ↑':'Locate patch ↑');
 $('visit').disabled=!food;
 text('gatherNum',carriers.length);text('guardNum',guards.length);
 const r=s.route,current=r?.patch===+patchPicker.value;
 const label=r&&patchPicker.querySelector('option[value="'+r.patch+'"]')?.dataset.name;
 const actual=r?crew.filter(a=>a.patch===r.patch&&[2,3].includes(a.job)).length:0;
 const info=r?(r.stopped?'Two lost · Replacements stopped on '+label:label+' · '+actual+'/'+r.target+' hauling · Keep one idle at home'):'Replace missing haulers from the nest. Leave one idle.';
 text('routeInfo',info);
 $('routeInfo').style.color=r?.stopped?'#ffad87':'';
 $('maintain').disabled=!food?.stock;
 $('maintain').setAttribute('aria-pressed',String(!!current&&!r.stopped));
 text('maintain',current?r.stopped?'Resume staffing':'Stop replacing':(r?'Switch here · ':'')+'Keep '+Math.max(2,carriers.length)+' hauling');
 $('maintain').title='One priority trail. Two losses in 20 seconds halt recruitment. Other jobs stay assigned.';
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
 const report=threat?'Red is near home.':red.length?encounter().label:null;
 let tip='Explore on the surface while your colony works.';
 if(!s.delivered)tip=carriers.length||incoming?'Food is coming. Put a worker on brood care or save 5 food to dig.':'Try your first trip on the surface, or send a forager with +.';
 else if(!carriers.length&&!onOtherTrails)tip=food?.stock?'Add a gatherer to keep food coming.':'Choose another source or scout for fresh food.';
 else if(!nurses.length&&!full)tip='Put a worker on brood care with +, or save food for a chamber.';
 else if(full&&s.rooms<2&&!diggers.length)tip='Move a nurse to digging to expand. Use − to free a worker.';
 else if(!idle.length)tip='Use − to free a worker. Pausing a job keeps its progress.';
 else if(s.diggers&&s.nurses&&!s.dig)tip='Digging takes food first. Already fed brood keeps growing.';
 if(!carriers.length&&!onOtherTrails&&s.delivered&&!known.some(i=>s.food[i].stock))tip='Scout northeast for smaller caches or east past the plum for a richer trail.';
 if(s.founder)tip=!s.nurses?'Assign at least one nurse.':!s.royal&&!incoming&&!onOtherTrails&&!carriers.length?'Find a new supply on the surface. Scout northeast or east past the plum.':'Protect the nest and your supply trails.';
 if(s.tick-hatchTime<75&&(carriers.length||onOtherTrails))tip='A new worker is available at the entrance.';
 if(diverted)tip='Find the carrier and press R to deliver.';
 if(hintEnd>s.tick)tip=colHint;
 if(choice)tip=choice.job===8?'Switching moves '+s.diggers+' from digging to nursing.':'Switching moves one nurse to digging.';
 text('assignment',report||tip);
 paintContents(home,s.tick/30,{...s,ants:s.ants.filter(a=>!a.branch)});
}
function paintContents(home,time,s){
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
 for(const event of council?[]:arrivals){
  const a=(s.tick-event.at)/50;
  const x=a<.33?500+3*Math.sin(12*a):500-284*(a-.33)/.67;
  const y=a<.33?34+313*a:138+77*(a-.33)/.67+6*Math.sin(a*20);
  c.save();c.globalAlpha=Math.max(0,1-a*a);
  for(let j=0;j<Math.min(event.amount,4);j++)grain(x+j*6,y+j*6,6,j);
  c.restore();
 }
 if(s.founder&&s.royal>1420){
  c.save();c.translate(780,214);c.scale(.62,.62);drawDaughter(c,time);c.restore();
 }else if(s.founder?s.royal:s.brood){
  const k=s.founder?s.royal/1600:1-s.brood/600;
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
 drawNestLife(c,time,s.founder?{...s,brood:s.royal?Math.max(1,600-s.royal/3):0}:s);
 c.save();c.translate(500,295);drawQueen(c,time);c.restore();
}

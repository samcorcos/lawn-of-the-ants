const $=id=>document.getElementById(id), board=$('yard'), g=board.getContext('2d',{alpha:false}), mini=$('mini'), m=mini.getContext('2d');
const LEAN=1<<30;
const moduleW=new WebAssembly.Module(Uint8Array.from(atob(wasm),x=>x.charCodeAt(0)));
let core=new WebAssembly.Instance(moduleW).exports;
const read=(w=core)=>{const ptr=w.view();return JSON.parse(new TextDecoder().decode(new Uint8Array(w.memory.buffer,ptr,w.len())))};
const sounds=createSoundscape(), drawAnts=makeColonyRenderer(board), tau=Math.PI*2, mint='#9dffcf', amber='#ffda7a', scarlet='#ff8255';
const D=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y),clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const kinds=['Clover','Plum','Fly','Caterpillar'];
let s,prev,seed,level,cam,drag,keys={},groups={},selection=1,tracking=false,started=false,frozen=false,rate=1,oldCamera,orders=[],ping,notice,last=0,acc=0,steering='',stamp=0,mute=false,hover=null,pausedFromMenu=false;
let contactPin=null,ruleVersion=7;
// The player can see the routes their own foragers have actually walked.
// Keep a faint trail after the last load, so a broken supply line is legible.
let scent=[];
function recordTrail(s,history){
 if(s.tick%6)return;
 while(history.length&&s.tick-history[0].tick>450)history.shift();
 for(const a of s.ants){
  if(a.side){
   // A trace of motion already witnessed, never a predicted destination.
   if(a.load)history.push({x:a.x,y:a.y,tick:s.tick,red:true,id:a.id});
   continue;
  }
  if(a.inside||a.job!==3||!a.load||D(a,s.nests[0])<90)continue;
  history.push({x:a.x,y:a.y,tick:s.tick});
 }
}
function drawTrail(ctx,z,miniature=false){
 ctx.save();
 ctx.fillStyle=miniature?'#ffdf76':'#ffeb99';
 for(const p of scent){
  if(p.red)continue;
  const fade=1-(s.tick-p.tick)/450;
  if(fade<=0)continue;
  ctx.globalAlpha=fade*(miniature ? .7 : z<.7 ? .92 : .48);
  ctx.beginPath();ctx.arc(p.x,p.y,miniature?10:Math.min(6,2.8/z),0,tau);ctx.fill();
 }
 ctx.restore();
}
function redTracks(ctx,z,small=false){
 const earlier=new Map(),spacing=new Map();
 ctx.save();ctx.lineCap='round';ctx.lineJoin='round';
 for(const p of scent){
  if(!p.red)continue;
  const q=earlier.get(p.id);earlier.set(p.id,p);
  // No line across a break in visibility. Keep the direction of the last
  // observed motion even when the worker vanishes.
  if(!q||p.tick-q.tick!==6||D(q,p)>32){spacing.set(p.id,0);continue}
  const len=D(p,q);if(len<3)continue;
  const traveled=spacing.get(p.id)+len;
  spacing.set(p.id,traveled);
  const alpha=Math.max(0,1-(s.tick-p.tick)/450);
  if(small){
   ctx.globalAlpha=alpha*.75;ctx.fillStyle='#fc8757';ctx.beginPath();ctx.arc(p.x,p.y,10,0,tau);ctx.fill();continue;
  }
  const arrow=traveled>Math.max(60,29/z);
  if(arrow)spacing.set(p.id,0);
  const vx=(p.x-q.x)/len,vy=(p.y-q.y)/len;
  const b=Math.min(12,5/z);
  ctx.globalAlpha=alpha*(arrow?.95:.65);ctx.beginPath();
  if(arrow){
   ctx.moveTo(p.x-b*(vx+vy),p.y-b*(vy-vx));ctx.lineTo(p.x,p.y);
   ctx.lineTo(p.x-b*(vx-vy),p.y-b*(vy+vx));
  }else{
   ctx.moveTo(q.x,q.y);ctx.lineTo(q.x+(p.x-q.x)*.63,q.y+(p.y-q.y)*.63);
  }
  ctx.strokeStyle='#421808';ctx.lineWidth=(arrow?4:3)/z;ctx.stroke();
  ctx.strokeStyle='#ff9865';ctx.lineWidth=(arrow?2.2:1.6)/z;ctx.stroke();
 }
 ctx.restore();
}
let workers=()=>s.ants.filter(a=>!a.side&&a.id), scout=()=>s.ants.find(a=>!a.side&&!a.id);
const onSurface=a=>!a.side&&![8,9,11].includes(a.job);
const availableWorker=a=>!a.branch&&a.job===0&&!a.duel&&!a.load;
const bits=arr=>arr.reduce((v,a)=>v|(1<<a.id),0),has=a=>!a.side&&!!(selection&(1<<a.id));
const my=()=>s.ants.filter(has);
const swatches=['#cbef89','#ffaf95','#ffd285','#aeed7a'];
const cloud=document.createElement('canvas'),seen=document.createElement('canvas'),shadow=document.createElement('canvas');
for(const c of [cloud,seen,shadow]){c.width=720;c.height=480}
const ink=cloud.getContext('2d'), memory=seen.getContext('2d'), fog=shadow.getContext('2d');
function observe(v,record=true){
 ink.clearRect(0,0,720,480);
 const spot=(p,r)=>{
 const x=p.x/5,y=p.y/5,b=r/5;
 const paint=ink.createRadialGradient(x,y,b*.76,x,y,b);
 paint.addColorStop(0,'#fff');paint.addColorStop(.46,'#fffffff0');paint.addColorStop(1,'#ffffff00');
 ink.fillStyle=paint;ink.fillRect(x-1.3*b,y-1.3*b,2.6*b,2.6*b);
 };
 spot(v.nests[0],320);if(v.outpost?.landed)spot(v.outpost,210);for(const a of v.ants)if(!a.side&&!a.inside)spot(a,a.id?235:360);
 if(record)memory.drawImage(cloud,0,0);
 fog.globalCompositeOperation='source-over';fog.fillStyle='#0e1c19';fog.fillRect(0,0,720,480);
 fog.globalCompositeOperation='destination-out';fog.globalAlpha=.44;fog.drawImage(seen,0,0);fog.globalAlpha=1;fog.drawImage(cloud,0,0);
}
const mapZoom=()=>Math.min(innerWidth/3600,innerHeight/2400);
function aim(x,y,z=cam.z){
 const minZoom=mapZoom();
 z=clamp(z,minZoom,Math.max(3.5,minZoom));const w=innerWidth/z,h=innerHeight/z;
 cam={x:w>3600?(3600-w)/2:clamp(x-w/2,0,3600-w),y:h>2400?(2400-h)/2:clamp(y-h/2,0,2400-h),w,h,z};
}
function resize(){
 const k=Math.min(devicePixelRatio,1.55,2600/innerWidth);
 board.width=Math.round(innerWidth*k);board.height=Math.round(innerHeight*k);
 if(cam)aim(cam.x+cam.w/2,cam.y+cam.h/2,oldCamera?0:cam.z);
}
function init(v=2026,d=1){
 resetNest();scent=[];stamp=0;mainSlot=storeKey;
 $('resumeOld')?.remove();core.init(v,d);ruleVersion=7;seed=v;level=d;prev=s=read();tracking=false;selection=1;started=frozen=false;keys={};groups={};orders=[];last=acc=0;steering='';
 contactPin=oldCamera=notice=drag=hover=hoverPlan=ping=null;memory.clearRect(0,0,720,480);
 resize();aim(570,1230,Math.min(innerWidth/1020,innerHeight/735));observe(s);drawAnts.reset();
 $('pause').close();$('difficulty').value=String(level);$('guide').hidden=true;$('saveNote').textContent='';$('alert').hidden=true;
 rate=1;$('rate').textContent='1×';render(1);hud();
}
function tell(text,hot=false,duration=4){
 notice={text,hot,until:performance.now()+duration*1000};
 $('alert').textContent=text;$('alert').classList.toggle('hot',hot);$('alert').hidden=false;
}
function enable(){if(!mute)sounds.enable(true)}
function tone(k,p){sounds.cue(k,p?clamp(((p.x-cam.x)/cam.w-.5)*1.5,-1,1):0)}
function begin(){if(!started){$('resumeOld')?.remove();started=true;acc=0;last=performance.now();enable()}}
// Count only workers who would otherwise meet the physical home requirement.
function homeSplit(){
 const d=s.outpost;
 if(!d.site||d.secured||selection===1)return;
 const home=partyAtHome(),leaving=home.filter(has);
 if(!leaving.length)return;
 const left=home.length-leaving.length;
 const needed=Math.max(0,3-left);
 const engaged=workers().filter(a=>!a.branch&&a.duel&&D(a,s.nests[0])<156).length;
 const reserve=needed<=leaving.length&&my().length>needed?leaving.slice(0,needed):[];
 return {left,engaged,reserve};
}
function select(mask){selection=mask;tracking=false;tone('select');hud()}
function finishSteering(){
 if(steering&&scout()&&!s.end)give(1,0,scout().x,scout().y,-1,true);
 steering='';
}
function give(mask,job,x=0,y=0,p=-1,quiet=false){
 if(!mask||s.end)return;
 if(!quiet&&(mask&1))steering='';
 begin();
 x=Math.round(x);y=Math.round(y);orders.push([s.tick,mask,job,x,y,p]);core.order(mask,job,x,y,p);
 s=read();
 if(!quiet){
 // Formation offsets can send different workers around opposite sides of the pot.
 // Ask the navigation graph about each accepted endpoint, including loaded returns.
 const routes=[];
 if([1,2,5,6,7].includes(job)){
 for(const ant of s.ants){
 if(ant.side||!(mask&(1<<ant.id)))continue;
 const ptr=core.preview(ant.id,ant.tx,ant.ty);
 const path=JSON.parse(new TextDecoder().decode(new Uint8Array(core.memory.buffer,ptr,core.len())));
 if(path.length)routes.push({id:ant.id,path});
 }
 }
 const path=routes[0]?.path||[];
 if(path.length)[x,y]=path.at(-1);
 ping={x,y,job,path,routes,at:performance.now()};tone(job===2?'food':job===7?'retreat':'move',{x,y})}
 hud();
}
function screen(x,y){return {x:(x-cam.x)*cam.z,y:(y-cam.y)*cam.z}}
function point(x,y){return {x:cam.x+x/cam.z,y:cam.y+y/cam.z}}
function closest(arr,p,rad){
 let hit=null;for(const a of arr)if(a&&D(a,p)<rad){hit=a;rad=D(a,p)}return hit
}
function intent(p,right,shift){
 const ally=closest(s.ants.filter(onSurface),p,Math.max(21,11/cam.z));
 const firstTag=!s.delivered&&s.food[0]?.stock&&Math.abs((p.x-s.food[0].x)*cam.z)<92&&Math.abs((p.y-s.food[0].y+57)*cam.z+16)<16;
 const food=firstTag?s.food[0]:closest(s.food.filter(f=>f?.stock>0),p,Math.max(59,16/cam.z));
 const foe=closest(s.ants.filter(a=>a.side),p,Math.max(29,14/cam.z));
 const nest=s.nests[1]&&D(p,s.nests[1])<102?s.nests[1]:null;
 if(ally&&!right&&(!food||D(ally,p)<16))return {select:shift?selection^(1<<ally.id):1<<ally.id};
 if(!my().length)return {message:scout()?'Select workers or press 1 for the scout.':'Drag around workers to select a group.'};
 // Click through a contested patch to gather. Right-click a visible rival to attack.
 if(food&&(!foe||!right)&&!nest){
 let mask=selection,message;
 if(mask===1&&!right){
 message='Scout collecting one load · Let it return or steer with WASD.';
 }else if(mask===1){
 const crew=workers().filter(availableWorker).sort((a,b)=>D(a,food)-D(b,food)).slice(0,3);
 if(!crew.length)return {message:'No idle workers. Select workers to reassign them.'};
 mask=bits(crew);message=crew.length+(crew.length===1?' worker':' workers')+' on '+kinds[food.kind].toLowerCase()+'  ·  They’ll keep hauling.';
 }
 return {order:[mask,2,Math.round(food.x),Math.round(food.y),s.food.indexOf(food)],message};
 }
 if(D(p,s.nests[0])<75&&!foe)return {order:[selection,7,455,1200,-1]};
 const q=nest||foe||p;
 return {order:[selection,foe||nest?6:selection===1||shift?1:5,Math.round(q.x),Math.round(q.y),-1]};
}
function pathClick(p,right,shift){
 const action=intent(p,right,shift);
 if(!right&&!shift&&s.outpost.landed&&D(p,s.outpost)<58&&action.select===undefined){openCouncil();return}
 if(action.select!==undefined)select(action.select);
 if(action.message)tell(action.message);
 if(action.order){
 give(...action.order);
 const job=action.order[1];
 if(job===2&&action.order[0]===1&&cam.z>mapZoom())tracking=true;
 if(job===1&&selection!==1)tell('Move past skirmishes · Right-click a rival to engage',false,3);
 if(job===5)tell('Guard here  ·  Workers attack nearby red ants automatically.',false,2.5);
 if(job===6)tell('Attack  ·  Close on red and fight automatically.',true,2.5);
 }
}
let hoverPlan=null;
function plannedRoutes(){
 if(!hover||drag||s.end||$('pause').open)return null;
 const {order}=intent(point(hover.x,hover.y),true,keys.shift);
 if(!order)return null;
 // Leave free steering unobstructed. Map and pause always allow route planning.
 if(order[0]===1&&!frozen&&!oldCamera)return null;
 if(hoverPlan?.view===s&&order.every((x,i)=>x===hoverPlan.order[i]))return hoverPlan;
 const ptr=core.plan(...order);
 const routes=JSON.parse(new TextDecoder().decode(new Uint8Array(core.memory.buffer,ptr,core.len())));
 return {view:s,order,routes,job:order[1]};
}
function recruitTrail(){
 const i=s.trail,f=s.food[i];if(!f?.stock)return;
 const group=workers().filter(availableWorker).sort((a,b)=>D(a,f)-D(b,f)).slice(0,2);
 if(!group.length)return tell('No free workers · N to change jobs.');
 give(bits(group),2,f.x,f.y,i);
 tell('Trail established · They will haul while you explore. Press N to manage your nest.');
}
$('recruit').onclick=recruitTrail;
function recruits(){
 const lead=scout(),left=6-workers().filter(a=>a.job===4).length;
 return lead?workers().filter(a=>!a.branch&&availableWorker(a)&&D(lead,a)<430).sort((a,b)=>D(a,lead)-D(b,lead)).slice(0,Math.min(2,Math.max(0,left))):[];
}
function rally(){
 const lead=scout();if(!lead)return tell('A new scout is emerging at home.');
 const nearby=recruits();
 if(!nearby.length)return tell(workers().filter(a=>a.job===4).length>=6?'Six escorts already · G to command':workers().some(availableWorker)?'Too far to call  ·  Press 2 and right-click where you need guards.':'No idle workers nearby · Free a worker in the nest or drag-select a group.',true);
 give(bits(nearby),4,lead.x,lead.y);select(1);
 tell(workers().filter(a=>a.job===4).length+' following · Escorts attack automatically · Q sends up to two to work');
}
function release(all=false){
 const party=workers().filter(a=>a.job===4);
 if(!party.length)return;
 const food=closest(s.food.filter(f=>f?.stock>0),scout()||s.nests[0],5000);
 const send=party.sort((a,b)=>D(a,food||s.nests[0])-D(b,food||s.nests[0])).slice(0,all?party.length:2);
 if(food)give(bits(send),2,food.x,food.y,s.food.indexOf(food));
 else give(bits(send),7,455,1200);
 tell(send.length+(food?' assigned to '+kinds[food.kind].toLowerCase():' heading home')+' · '+(party.length-send.length)+' still following');
}
function track(){const a=my()[0];if(a){tracking=!tracking;if(tracking){oldCamera=null;aim(a.x,a.y,Math.max(cam.z,1.17));}}}
function showMap(z=cam.z){
 // A second wheel event at the limit must not replace the return view.
 if(!oldCamera)oldCamera={x:cam.x+cam.w/2,y:cam.y+cam.h/2,z,follow:tracking?selection:0};
 tracking=false;
 aim(1800,1200,0);
}
function overview(){
 if(!oldCamera&&cam.z>mapZoom())return showMap();
 const back=oldCamera, target=my()[0];
 oldCamera=null;
 tracking=!!target&&(!back||back.follow===selection);
 const p=tracking?target:back||s.nests[0];
 aim(p.x,p.y,back?.z>mapZoom()?back.z:1.17);
}
// Use only visible ants. Once contact breaks, keep a point, never a live target.
function contactName(a){
 return a.job===11?'Red settler':a.id===0?'Red scout':a.load?'Red carrier':'Red worker';
}
// Rank nearby groups using current sight only. T and the nest report agree.
function encounter(v=s){
 const red=v.ants.filter(a=>a.side),ours=v.ants.filter(a=>!a.side&&!a.inside);
 let best=null;
 for(const p of red){
  const group=red.filter(a=>D(a,p)<280),crew=ours.filter(a=>D(a,p)<300);
  const n=group.length,settlers=group.filter(a=>a.job===11).length;
  const haul=crew.filter(a=>a.patch>=0).length,guard=crew.filter(a=>[4,5,6].includes(a.job)).length;
  const home=D(p,v.nests[0])<320,site=v.outpost.landed&&D(p,v.outpost)<300;
  const score=(home?1000:site?700:haul?500:settlers?400:0)+n*10+haul;
  if(best&&score<=best.score)continue;
  const where=home?'Home':site?'Nursery':p.x<1100?'West trail':p.x>2500?'East trail':p.y<1200?'North rim':'South rim';
  const label=where+' · '+(settlers?'Red settlers':n===1?contactName(p):n+' red')+(haul?' · '+haul+' hauling':'')+(haul||home||site?' · '+guard+' guarding':'');
  best={p,score,n,label,settlers};
 }
 return best;
}
function advance(){
 const dx=Number(!!keys.d)-Number(!!keys.a),dy=Number(!!keys.s)-Number(!!keys.w),lead=scout();
 if((dx||dy)&&lead){
 // Steering never takes the next order away from a selected crew.
 if(!steering&&!selection)selection=1;
 if(!steering&&selection===1){
 if(oldCamera)oldCamera.follow=1;
 else if(cam.z>mapZoom())tracking=true;
 }
 const k=dx+','+dy;
 if(steering!==k||s.tick%5===0)give(1,16,lead.x+dx*76,lead.y+dy*76,-1,true);
 steering=k;
 }else if(steering){if(lead)give(1,0,lead.x,lead.y,-1,true);steering='';}
 prev=s;core.step();s=read();observe(s);recordTrail(s,scent);
 const lostSelection=selection&s.fallen;
 if(s.fallen){
 selection&=~s.fallen;
 for(const k in groups)groups[k]&=~s.fallen;
 if(!selection)tracking=false;
 }
 const home=s.nests[0],before=prev.nests[0];
 const red=s.ants.filter(a=>a.side),near=closest(red,home,510);
 if(red.length)contactPin=null;
 if(s.rivalSite&&!prev.rivalSite){
  tone('contact',s.rivalSite);tell('Red nursery found · Cut off food at the '+(s.rivalSite.y<1200?'north':'south')+' rim',true,6);
 }else if(red.some(a=>D(a,home)<320)&&!prev.ants.some(a=>a.side&&D(a,home)<320)){
  stamp=s.tick;tone('threat',home);tell('Red at home · H to look · Space to pause',true,4);
 }else if(!prev.nests[1]&&s.nests[1]){tone('contact',s.nests[1]);tell(ruleVersion>=7&&level?'Red nest found · A nearby scout can draw patrols back here':'Red nest found · Bring a group to its entrance',true,6)}
 else if(red.length){
  const fresh=encounter(),old=encounter(prev);
  if(!prev.met || (!old?.settlers&&fresh.settlers) || (fresh.n>1&&(!old||old.n<2)&&s.tick-stamp>150)){
   stamp=s.tick;tone(fresh.n>1?'threat':'contact',fresh.p);tell(fresh.label+' · T to look',true,5);
  }
 }
 if(near&&s.tick-stamp>450){
 stamp=s.tick;tone('threat',near);tell('Red near home   ·   H to defend',true,5)
 }
 if(home.hp<before.hp&&(home.hp===99||home.hp%20===0)){tone('threat',home);tell('Your nest is under attack   ·   H to return',true,5)}
 const quiet=!red.length&&!(notice?.hot&&notice.until>performance.now());
 noteNest(prev,s);afterMarch(prev,s);
 if(quiet){
  const found=s.food.find((p,i)=>p?.stock&&!prev.food[i]&&[1,3].includes(p.kind));
  const empty=s.food.find((p,i)=>p&&!p.stock&&prev.food[i]?.stock&&prev.ants.some(a=>!a.side&&a.patch===i));
  if(found&&s.food.indexOf(found)>=10)tell(siteName(s.food.indexOf(found))+' discovered · Rich food and a future nest site',false,6);
  else if(found)tell(kinds[found.kind]+' found · Double food per trip. Right-click to send a crew.',false,4);
  else if(empty)tell(kinds[empty.kind]+' depleted · Haulers returning. N to reassign them.',false,4);
 }
 if(s.delivered>prev.delivered){tone('deliver',home);if(!prev.delivered&&quiet)tell(s.trail>=0?'First load home · C hands the trail to available workers.':'Food delivered · N opens the nursery.')}
 if(home.count>before.count&&s.outpost.born===prev.outpost.born){tone('grow',home);if(!s.respawn&&prev.respawn){if(!my().length)select(1);tell('A new scout is ready at home.')}else if(quiet)tell('New worker · Press 2 for available workers or N to give it a job.')}
 if(s.rooms>prev.rooms&&quiet)tell('New chamber open · Room for 9 more ants. Diggers are free.');
 if(s.fallen){
 tone('loss');
 if(s.fallen&1)tell('Scout lost   ·   A new scout will emerge in 7 seconds',true);
 else if(lostSelection&&!selection)tell('Group lost   ·   H to look home and regroup',true,6);
 else if(lostSelection)tell('Taking losses   ·   '+my().length+' left   ·   R to retreat',true,3);
 }
 if(s.route?.stopped&&!prev.route?.stopped){
  tone('threat',s.food[s.route.patch]);tell('Two haulers lost · Replacements stopped · T to investigate',true,7);
 }
 if(s.ants.some(a=>a.hit===7)&&s.tick%4===0)tone('fight',red[0]);
 if(s.tick%15===0)sounds.mix(near?1:Math.min(.7,red.length/10));
 if(s.end){try{localStorage.removeItem(mainSlot)}catch{}tone(s.end===1||s.end===3?'win':'loss');menu();return}
 if(s.tick%450===0)autosave();
}
function staffAlarm(){
 if(!s.ants.some(a=>a.side&&D(a,s.nests[0])<410))return [];
 return workers().filter(a=>!a.branch&&[8,9].includes(a.job));
}
function rallyStaff(){
 const crew=staffAlarm();
 if(!crew.length)return;
 const h=s.nests[0];
 give(bits(crew),5,h.x+75,h.y,-1);
 if(insideNest.open)leaveNest();
 select(bits(crew));showSightingOrHome('h');
 tell('Staff defending · Production paused · Use N to reassign after the fight',true,6);
}
$('defendNow').onclick=$('laborAlarm').onclick=rallyStaff;
function hud(){
 if(!s)return;
 const nest=s.nests[0],party=my(),joined=workers().filter(a=>a.job===4).length;
 const text=(id,v)=>{if($(id).textContent!==String(v))$(id).textContent=v};
 text('count',nest.count+' / '+s.cap);text('health',nest.hp+'%');text('food',nest.stock);text('time',clock(s.tick));
 const red=s.ants.filter(a=>a.side),lead=scout(),crew=workers();
 const emergency=staffAlarm();
 for(const id of ['defendNow','laborAlarm']){
  $(id).hidden=!emergency.length;
  if(emergency.length)text(id,'Pull '+emergency.length+' from nest · V');
 }
 const watch=s.nests[1],attacked=red.some(a=>D(a,nest)<320);
 const idle=crew.filter(availableWorker),escorts=crew.filter(a=>a.job===4);
 const engaged=escorts.filter(a=>a.duel).length;
 const close=lead?escorts.filter(a=>D(a,lead)<167).length:0;
 const lone=lead&&joined&&!close&&!engaged;
 const hauling=crew.some(a=>!a.branch&&a.patch>=0&&(a.load||s.food[a.patch]?.stock));
 const plum=s.food[4]?.stock?s.food[4]:null;
 const nearbyFood=s.food.filter(f=>f?.stock).sort((a,b)=>D(a,nest)-D(b,nest))[0];
 const supplyTip=nearbyFood?'M shows your map. Right-click the '+kinds[nearbyFood.kind].toLowerCase()+' with the scout selected to send haulers.':(seed&LEAN)?'This yard has little food on the edges. Scout the north or south rim of the planter with an escort.':'Scout northeast for smaller caches or head east beyond the plum for rich, contested trails. E calls an escort.';
 const danger=crew.find(a=>a.patch>=0&&red.some(b=>D(a,b)<285));
 const fighting=party.filter(a=>a.duel).length;
 const mass=selection!==1&&party.length;
 const deploy=mass?'Right-click':joined?'Press G, then right-click':idle.length?'Press 2, then right-click':'Drag a group and right-click';
 // The mission is always visible. What to do next follows the observed field.
 const route=s.food[s.trail], handed=crew.some(a=>a.patch===s.trail&&s.trail>=0);
 const canHand=route?.stock&&!handed&&idle.length;
 const nursing=crew.some(a=>a.job===8),digging=crew.some(a=>a.job===9);
 text('chapter',!s.delivered?((seed&LEAN)?'Lean yard · First trip':'First trip'):s.founder?'First flight':!s.rooms?'Establish a colony':nest.count<12?'Expand the nest':'Secure the backyard');
 text('legacy',s.founder?royalState():s.rooms?'Queen · '+(s.royal?'Resume care':Math.min(12,nest.count)+' / 12 ants · '+Math.min(18,nest.stock)+' / 18 food'):'Dig for space · Grow to 12 ants');
 $('recruit').hidden=!canHand;
 if(canHand)text('recruit','Hand off '+kinds[route.kind].toLowerCase()+' · C');
 $('inside').classList.toggle('suggest',!!s.delivered&&!canHand&&(!nursing||nest.count>=s.cap&&!digging));
 let objective='Lead the first trip',hint='Click the clover to carry food home yourself. Use WASD to explore beyond the nest.';
 const homeRed=red.filter(a=>D(a,nest)<320).length;
 const remoteCarrier=red.find(a=>a.load&&D(a,nest)>800);
 if(attacked&&remoteCarrier&&!s.outpost.site&&s.royal===2401){
 objective='Two fronts';
 hint=homeRed+' red near home. '+partyAtHome().length+' workers at the entrance. H looks home. Follow the carrier’s orange trail or press B to settle.';
 }else if(attacked){
 objective='Defend your nest';hint=emergency.length?'V calls nurses and diggers to defend. It pauses their work. Or leave them inside and bring guards back. H looks home.':deploy+' the intruders. Guards attack automatically. H looks home.';
 }else if(watch?.hp>=0&&s.ants.some(a=>!a.side&&(a.job===5||a.job===6)&&D(a,watch)<125)){
 objective='Hold the entrance';hint='Your ants fight defenders automatically. Keep a group here to drain nest health. R retreats.';
 }else if(fighting||engaged){
 objective='Fighting automatically';
 hint=engaged&&selection===1?'G selects your escort. Right-click a rival to attack or press R to bring the escort home.':'Your ants fight on contact. Right-click to press forward or R to retreat and heal.';
 }else if(danger){
 objective=encounter().label;hint='T to look. '+deploy+' beside the trail to guard it. Or move the haulers to safer food.';
 }else if(red.length&&lone){
 objective='Your escort is behind';hint='Fall back so your escort can catch up. G selects them. Right-click red to attack.';
 }else if(red.some(a=>a.job===11)&&!s.outpost.secured){
 objective='Red is settling · T to look';hint=deploy+' the carriers to intercept them. Or beat them to three hatches.';
 }else if(watch&&selection===1&&lead&&D(lead,watch)<400&&ruleVersion>=7&&level){
 objective='Draw the patrol home';
 hint='Red can call guards off the crossing when they spot you here. R retreats. M shows where you could move haulers through.';
 }else if(watch&&mass>=4){
 const assault=party.filter(a=>a.job===6).length;
 const moving=party.some(a=>a.job===1);
 objective=assault?'Marching on Red':moving?'Regroup for the attack':'Commit the army?';
 hint=assault?'F follows your group. R retreats to heal. Watch for returning guards at the entrance.':moving?'Wait for stragglers or hit now. Right-click the red entrance to attack. F follows the lead ant.':'Right-click the red entrance to attack. Or Shift + right-click open ground to flank. '+partyAtHome().filter(a=>!has(a)).length+' workers would stay home.';
 }else if(!hauling&&s.delivered&&!s.royal&&nest.stock<18&&lead?.job!==2&&!lead?.load&&!canHand&&!red.some(a=>D(a,nest)<525)){
 objective=nearbyFood?'Restart the food trail':'Find a new supply';
 hint=s.route?.stopped?'Two haulers lost. N to move the crew or guard the trail first.':supplyTip;
 }else if(red.length&&!watch){
 objective=encounter().label;
 hint=mass?'Right-click red to attack. Right-click beside your trail to guard it. Combat is automatic.':joined?'Escorts fight automatically. Press G and right-click red to attack, or shadow a carrier to its nest.':deploy+' red to attack. Or follow a carrier to its nest. T shows the sighting.';
 }else if(lead?.load){
 objective='Bring your find home';hint=lead.job===3?'Follow the scout back. Then send workers to repeat the trip.':'Press R to return with your food. The scout is slower while loaded.';
 }else if(lead?.job===2){
 objective='Follow your scout';hint='It will take one load back to the nest. Your workers are waiting for the route.';
 }else if(canHand){
 objective='Give the trail to workers';hint='Press C. Available workers will keep hauling '+kinds[route.kind].toLowerCase()+' while you explore. N lets you choose the crew.';
 }else if(!s.royal&&s.diggers&&!s.brood&&!s.dig&&nest.stock>=3&&nest.stock<5&&laborChoice()?.job===8){
 objective='More room or another worker?';
 hint='Diggers are saving 5 food. N lets you spend 3 now on a worker instead.';
 }else if(s.founder){
 objective=s.royal?'Protect the nursery':'Provision the new queen';
 hint=!nursing?'N to assign nurses. Her development stops when they leave.':!s.royal&&nest.count<12?'Nurses replace lost workers first. '+(hauling?'Protect their food supply.':supplyTip):!s.royal?(!hauling?supplyTip:'Nurses need 18 stored food. Guard the trail or explore for a second one.'):'Keep nurses at work. Call them back if home is overrun. Progress is saved.';
  }else if(s.rooms&&nest.count>=12&&!watch){
 objective='Choose your victory';hint='N to start raising a queen, or take your workers east to find the red nest.';
 }else if(s.delivered&&!nursing&&nest.count<s.cap&&!digging){
 objective='Raise the next worker';hint='Open the nest with N. Put a worker on brood care. A nurse needs 3 food for each new worker.';
 }else if((nest.count>=s.cap-1||(!s.rooms&&nest.stock>=5))&&s.rooms<2&&!digging&&nursing){
 objective=s.rooms?'House a larger army':'Make room underground';
 hint=s.rooms?'Another 5 food adds 9 spaces. Or keep the food to raise a queen. N to decide.':'N to put a worker on digging. A chamber costs 5 food and adds room for 9 ants.';
 }else if(watch){
 objective=watch.hp<0?'Rally for an attack':'Take the red entrance';
 hint=deploy+' the red entrance on the map (M). Hold it with a group. Leave guards at home.';
 }else if(!hauling&&s.delivered&&nest.stock<5){
 objective='Find the next supply';hint=supplyTip;
 }else if(!red.length&&!watch&&scent.some(p=>p.red&&s.tick-p.tick<390)){
 objective='Follow the carrier’s trail';hint='M shows orange tracks where you saw Red carrying food. Scout beyond the last mark to find their nest.';
 }else if(s.met){
 objective='Trace the red colony';hint='T marks the last sighting. Watch where red carriers go. E calls idle workers to fight alongside you.';
 }else if(joined){
 objective='Lead your patrol';hint=lone?'Slow down. Let your escort catch up before you meet red.':'Steer southeast with WASD. Your escort attacks nearby red ants automatically.';
 }else if(plum||hauling||s.delivered){
 objective=hauling?'Trail running · Scout ahead':'Scout for richer food';hint=plum?'Plum gives double food. Right-click it to send workers, or scout past it for red.':s.food[4]?'Try northeast for caterpillars, or east past the plum for a richer, riskier trail.':'Scout southeast below the rock with WASD. Look for plum and watch for red.';
 }
 const visibleNest=watch?.hp>=0;
 text('targetText',!watch?'Red nest · Undiscovered':visibleNest?'Red nest · '+watch.hp+'% health':'Red nest · Located, out of sight');
 const sight=s.entranceReport;
 $('scoutReport').hidden=!sight;
 if(sight){
  const age=s.tick-sight.seen;
  text('scoutReport',sight.count+' red seen nearby · '+(age<30?'just now':clock(age)+' ago'));
 }
 $('targetBar').hidden=!visibleNest;
 if(visibleNest)$('targetFill').style.width=watch.hp+'%';
 text('objective',objective);text('hint',hint);

 $('tips').hidden=!!s.delivered;
 const names=['Ready','Moving','Gathering','Bringing food home','Following','Guarding','Attacking','Returning','Nursing','Digging','','Founding','','','','','Scouting'];
 const a=party[0];
 text('title',!a?(s.respawn?'Scout recovering':'Select a group'):party.length>1?party.length+' ants':a.id?'Worker '+a.id:'Scout');
 const status=a?(a.duel?'In contact':names[a.job])+(party.length===1?'  ·  '+a.hp+'% health':''):'Drag around workers to select them.';
 // A split party can meet a rival on either flank, including away from its lead ant.
 const returning=party.filter(a=>a.job===7).length;
 let summary=status;
 if(selection===1&&joined){
 summary=engaged?engaged+' of '+joined+' escorts fighting':lone?joined+' escorts catching up':close+' of '+joined+' escorts close  ·  Auto-attack';
 if(a?.duel)summary='In contact  ·  '+a.hp+'%  ·  '+summary;
 }else if(a&&!fighting&&party.every(b=>b.job===a.job)){
 const detail={0:selection===1?'WASD to scout':'Right-click ground to guard',1:'Pass nearby rivals',2:selection===1?'One trip home':'Auto-haul until empty',4:'Auto-attack nearby red',5:'Auto-attack nearby red',6:'Engage nearby red',7:'Heal at home'};
 if(detail[a.job])summary+='  ·  '+detail[a.job];
 }
 if(party.length>1){
 if(fighting)summary='In contact  ·  '+fighting+' of '+party.length+'  ·  R to retreat';
 else if(returning)summary=returning+' of '+party.length+' returning home';
 else if(party.some(b=>b.job!==a.job)){
 const jobs=names.map((label,id)=>({label,n:party.filter(b=>b.job===id).length})).filter(j=>j.n).sort((a,b)=>b.n-a.n);
 summary=jobs.slice(0,2).map(j=>j.n+' '+j.label.toLowerCase()).join('  ·  ')+(jobs.length>2?'  …':'');
 }
 }
 const diverted=party.reduce((v,ant)=>v+([3,7].includes(ant.job)?0:ant.load),0);
 if(diverted)summary+='  ·  '+diverted+' food carried · R to deliver';
 text('actionText',summary);
 const split=homeSplit();
 $('homeCost').hidden=!split;
 $('holdBack').hidden=!split?.reserve.length;
 if(split){
  text('homeCost','Sending this group leaves '+split.left+' at home · Need 3'+(split.engaged?' · '+split.engaged+' in combat':''));
  if(split.reserve.length)text('holdBack','Keep '+split.reserve.length+' home');
 }
 $('unit').classList.toggle('contact',fighting>0||selection===1&&engaged>0);
 $('reserve').hidden=!idle.length||selection!==1||!!joined;
 $('reserve').title='Select '+idle.length+' idle workers anywhere in the yard';
 $('escort').hidden=!joined||selection!==1;
 const add=recruits().length;
 $('call').hidden=selection!==1||!a||!add;
 if(add)text('call',(joined?'Add ':'Escort +')+add+' · E');
 const brood=broodState(),work=digState();
 text('growth',s.founder?royalState():s.diggers&&(!s.brood||nest.count>=s.cap)?work:brood);
 $('growthMeter').hidden=false;
 $('growthFill').style.width=(s.founder?(s.royal?(s.royal-1)/24:Math.min(100,nest.stock*100/18)):s.diggers&&(!s.brood||nest.count>=s.cap)?(s.dig?s.dig/6:Math.min(100,nest.stock*20)):s.brood?(600-s.brood)/6:Math.min(100,nest.stock*100/3))+'%';
 marchHud(attacked||fighting||engaged||!!danger);
 $('release').hidden=!joined;$('home').hidden=!a;$('stop').hidden=!a||selection===1;$('focus').hidden=!a;
 text('focus',tracking?'Following  F':'Follow  F');
 if(joined){
 const food=closest(s.food.filter(f=>f?.stock>0),scout()||nest,5000);
 text('release',Math.min(2,joined)+(food?' to '+kinds[food.kind].toLowerCase():' home')+' · Q');
 $('release').title='Shift + Q sends all '+joined+' escorts';
 }
 if(!s.end&&!$('pause').open){
 const message=notice?.until>performance.now()?notice:null;
 const alert=$('alert');
 const combat=red.length&&(fighting||engaged)?encounter().label+' · Space to pause':'';
 alert.hidden=!frozen&&!message&&!contactPin&&!combat;
 if(!alert.hidden){
 const pause=frozen?'Paused   ·   ':'';
 const label=contactPin?'Last sighting   ·   Red is out of view':frozen?'Give orders or press Space to resume':'';
 const prompt=message?.text||(!frozen&&combat)||label;
 text('alert',pause+prompt);
 alert.classList.toggle('hot',!!message?.hot||prompt===combat&&!!combat);
 }
 }
}
const clock=t=>Math.floor(t/1800)+':'+String(Math.floor(t/30)%60).padStart(2,'0');
function render(alpha){
 if(!s)return;
 const pic={...s,tick:Math.max(0,s.tick-1+alpha),ants:s.ants.filter(a=>!a.inside).map(a=>{
 if(!a.side&&(s.fallen&(1<<a.id)))return a;
 const b=prev.ants.find(q=>q.side===a.side&&q.id===a.id);
 if(!b||D(a,b)>15)return a;
 const f=1-alpha;return {...a,x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f,a:a.a+Math.atan2(Math.sin(b.a-a.a),Math.cos(b.a-a.a))*f}
 })};
 const t=pic.tick/30, k=board.width/innerWidth,z=cam.z;
 const disc=(c,x,y,r,color)=>{c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,tau);c.fill()};
 const ring=(p,r,col,w=1.5)=>{g.beginPath();g.arc(p.x,p.y,r,0,tau);g.strokeStyle=col;g.lineWidth=w/z;g.stroke()};
 g.setTransform(z*k,0,0,z*k,-cam.x*z*k,-cam.y*z*k);
 g.fillStyle="#12201a";g.fillRect(cam.x-1,cam.y-1,cam.w+2,cam.h+2);
 drawLand(g,s,cam,t);drawResources(g,s,cam,t);drawTrail(g,z);
 g.save();g.globalAlpha=.91;g.drawImage(shadow,0,0,3600,2400);g.restore();redTracks(g,z);
 function drawRoutes(plan,opacity){
 g.save();g.beginPath();
 for(const {path} of plan.routes){
 if(path.length<2)continue;
 g.moveTo(...path[0]);
 for(let i=1;i<path.length;i++)g.lineTo(...path[i]);
 }
 g.globalAlpha=opacity;g.lineCap='round';g.strokeStyle='#252820';g.lineWidth=3/z;g.setLineDash([4/z,8/z]);g.stroke();
 g.lineWidth=1.5/z;g.strokeStyle=plan.job===6?scarlet:plan.job===2?amber:mint;g.stroke();g.restore();
 }
 hoverPlan=plannedRoutes();
 if(hoverPlan)drawRoutes(hoverPlan,.58);
 const onScreen=p=>p.x>cam.x-90&&p.x<cam.x+cam.w+90&&p.y>cam.y-90&&p.y<cam.y+cam.h+90;
 for(const a of pic.ants){
 if(!onScreen(a))continue;
 if(has(a)){
 const r=Math.max(8/z,a.id?(my().length>2?16:25):33);
 g.shadowColor=mint;g.shadowBlur=3*k;ring(a,r,'#1c3529aa',4);ring(a,r,mint,1.8);g.shadowBlur=0;
 }else if(a.side&&z>=.68){
 const r=Math.max(8/z,24);
 ring(a,r,'#381309ab',3.4);ring(a,r,a.duel?'#ffad7f':'#ff8459',1.8);
 }else if(a.duel&&z>=.68)ring(a,22,'#a6ffdbcc',1.6);
 if(a.job===11)ring(a,Math.max(23,10/z),a.side?scarlet:amber,2);
 }
 drawAnts(g,pic,cam,t);showFlight(g,pic,z,t);
 for(const a of pic.ants){
 if(!onScreen(a))continue;
 const col=a.side?scarlet:mint;
 if(!a.id){const y=a.y-Math.max(38,19/z);g.beginPath();g.moveTo(a.x-6/z,y-6/z);g.lineTo(a.x,y);g.lineTo(a.x+6/z,y-6/z);g.strokeStyle='#0b1e12';g.lineWidth=4/z;g.stroke();g.strokeStyle=col;g.lineWidth=2/z;g.stroke()}
 if(a.hit>0)ring(a,24+7-a.hit,'#ffdc8f',a.hit*.35);
 if(a.duel||a.hp<99&&(a.hit||has(a))){
 // Opposite edges keep both health bars readable at the instant of contact.
 const x=a.x-14/z,y=a.y+(a.side?-1:1)*Math.max(30,(!a.id&&a.side?31:14)/z);
 g.fillStyle='#1c211b';g.fillRect(x-1/z,y-1/z,30/z,5/z);g.fillStyle=col;g.fillRect(x,y,.28*a.hp/z,3/z)
 }
 }
 if(ping){const age=(performance.now()-ping.at)/1750;
 if(age<1&&ping.routes.length)drawRoutes(ping,.85*(1-age));
 if(age>=1)ping=null;else{g.globalAlpha=1-age;ring(ping,(8+age*25)/z,ping.job===6?scarlet:mint,2.6);g.globalAlpha=1;}}
 g.setTransform(k,0,0,k,0,0);
 function tag(p,r,txt,col){
 const q=screen(p.x,p.y);g.font='600 13px system-ui';const w=g.measureText(txt).width+20;
 const y=q.y-r*z-28;
 g.fillStyle='#0c1a16e6';g.beginPath();g.roundRect(q.x-w/2,y,w,24,6);g.fill();g.fillStyle=col;g.textAlign='center';g.fillText(txt,q.x,y+16);
 }
 drawRivalNursery(g,s,cam,tag);
 if(contactPin){
 // A broken ring marks an observation, never a ghost unit or target.
 const q=screen(contactPin.x,contactPin.y);
 g.save();g.setLineDash([6,5]);g.beginPath();g.arc(q.x,q.y,21,0,tau);
 g.lineWidth=5;g.strokeStyle='#101910';g.stroke();
 g.lineWidth=2.5;g.strokeStyle=scarlet;g.stroke();g.restore();
 const age=Math.floor((s.tick-contactPin.tick)/30);
 const overFood=closest(s.food,contactPin,66);
 const lift=overFood?Math.max(22,62*z):22;
 tag(contactPin,lift/z,'Last seen  ·  '+(age?clock(s.tick-contactPin.tick)+' ago':'just now'),scarlet);
 }
 const d=s.outpost;
 if(d.site){
   tag(d,66,d.landed?siteName(d.site)+' · '+d.stock+' food':'Landing site',mint);
   if(z<.68)tag(s.nests[0],100,'Home',mint);
 }else if(s.royal===2401&&z<.68)for(const i of [10,11]){
  if(s.food[i]){const p=sitePos(i);disc(g,screen(p.x,p.y).x,screen(p.x,p.y).y,6,mint);disc(g,screen(p.x,p.y).x,screen(p.x,p.y).y,3,'#233f31');}
 }
 const redNest=s.nests[1];
 if(redNest)tag(redNest,96,redNest.hp<0?'Red nest  ·  last seen':'Red nest   '+redNest.hp+'%',scarlet);
 if(z>=.68&&!s.delivered&&scout()?.job===0&&s.food[0]?.stock&&!workers().some(a=>a.patch>=0))tag(s.food[0],57,'Clover  ·  Click to carry',amber);
 for(const [i,f] of s.food.entries())if(f?.stock&&onScreen(f)){
 const q=screen(f.x,f.y);
 if(z<.68){
  disc(g,q.x,q.y,5.5,'#262719');disc(g,q.x,q.y,3.7,swatches[f.kind]);if(f.last!==s.tick)disc(g,q.x,q.y,2.3,'#262719');
  const n=workers().filter(a=>a.patch===i).length;
  const supply=f.stock+(f.last===s.tick?' loads':' seen');
  const place=i>=10?siteName(i):kinds[f.kind];
  tag(f,12/z,place+' · '+supply+(n?' · '+n+' hauling':''),swatches[f.kind]);
  if(i>=10&&!s.outpost.site&&!s.ants.some(a=>a.side&&D(a,f)*z<80))tag(f,-42/z,s.royal<2401?'Future nest · 2 food per trip':'Nest site nearby',mint);
 }
 else if(i>=10&&!s.outpost.site&&s.royal<2401)tag(f,58,siteName(i)+' · Future nest · '+f.stock+(f.last===s.tick?' loads':' seen'),amber);
 else if(s.delivered&&s.ants.some(a=>a.side===0&&a.patch===i))tag(f,55,f.stock+(f.last===s.tick?' left':' seen'),amber)
 }
 // At map scale, distinguish live rivals from round food and selection marks.
 if(z<.68){
 const rivals=pic.ants.filter(a=>a.side);
 for(const a of rivals){
 if(!onScreen(a))continue;
 const q=screen(a.x,a.y),r=11;
 g.beginPath();g.moveTo(q.x,q.y-r);g.lineTo(q.x+r,q.y);g.lineTo(q.x,q.y+r);g.lineTo(q.x-r,q.y);g.closePath();
 g.strokeStyle='#33150f';g.lineWidth=4;g.stroke();g.strokeStyle=scarlet;g.lineWidth=2;g.stroke();
 }
 const raiders=rivals.filter(a=>D(a,s.nests[0])<320);
 if(raiders.length&&onScreen(s.nests[0])&&!d.site)tag(s.nests[0],26/z,raiders.length+' red near home · H',scarlet);
 const moving=rivals.find(a=>a.load&&onScreen(a)&&D(a,s.nests[0])>480);
 if(moving)tag(moving,(s.food.some(f=>f?.stock&&D(f,moving)*z<120)?62:27)/z,contactName(moving),scarlet);
 else if(!raiders.length&&rivals.length===1&&onScreen(rivals[0]))tag(rivals[0],(s.food.some(f=>f?.stock&&D(f,rivals[0])*z<110)?57:27)/z,contactName(rivals[0])+'  ·  T',scarlet);
 }
 if(z>=.68&&!s.met&&s.food[4]?.stock&&!workers().some(a=>a.patch===4)&&onScreen(s.food[4]))tag(s.food[4],54,'Plum  ·  2 food per trip',amber);
 if(z<.68&&!d.site)for(const i of [10,11])if(s.food[i]&&!s.food[i].stock)tag(s.food[i],10/z,siteName(i)+' · Empty · Supply from home',amber);
 if(drag?.box){g.fillStyle='#97ffd424';g.strokeStyle=mint;g.lineWidth=1;g.fillRect(drag.x,drag.y,drag.u-drag.x,drag.v-drag.y);g.strokeRect(drag.x,drag.y,drag.u-drag.x,drag.v-drag.y)}
 m.setTransform(.125,0,0,.125,0,0);m.fillStyle='#8b8054';m.fillRect(0,0,3600,2400);
 for(const r of s.rocks)disc(m,r.x,r.y,r.r,'#59472f');
 m.drawImage(shadow,0,0,3600,2400);drawTrail(m,.125,true);redTracks(m,.125,true);
 if(d.landed){disc(m,d.x,d.y,74,mint);disc(m,d.x,d.y,32,'#192d28')}
 for(const f of s.food)if(f?.stock){disc(m,f.x,f.y,39,'#ffdc78');if(f.last!==s.tick)disc(m,f.x,f.y,23,'#26322a')}
 if(s.rivalSite){const r=s.rivalSite;disc(m,r.x,r.y,75,scarlet);disc(m,r.x,r.y,r.seen===s.tick?32:52,'#192d28')}
 for(const [i,n] of s.nests.entries())if(n){m.fillStyle=i?scarlet:mint;m.fillRect(n.x-72,n.y-72,144,144);m.fillStyle='#17251c';m.fillRect(n.x-29,n.y-29,58,58)}
 for(const a of s.ants)if(!a.side&&!a.inside)disc(m,a.x,a.y,a.id?24:43,has(a)?'#fff':mint);
 for(const a of s.ants)if(a.side){
 disc(m,a.x,a.y,66,'#33150f');disc(m,a.x,a.y,44,scarlet);
 }
 if(contactPin){
 m.beginPath();m.arc(contactPin.x,contactPin.y,90,0,tau);
 m.strokeStyle=scarlet;m.lineWidth=21;m.stroke();
 }
 m.strokeStyle='#fff9';m.lineWidth=14;m.strokeRect(cam.x,cam.y,cam.w,cam.h);
 if(hover&&!drag){
 const q=point(hover.x,hover.y),f=closest(s.food,q,Math.max(61,16/z)),a=closest(s.ants.filter(a=>!a.inside),q,Math.max(22,10/z));
 const contested=f?.stock&&a?.side&&intent(q,true,keys.shift).order?.[1]===6&&intent(q,false,keys.shift).order?.[1]===2;
 const action=hoverPlan?.job;
 const label=contested?'Left-click forage  ·  Right-click attack':
 a?.side?contactName(a)+'  ·  '+a.hp+'%  ·  '+(a.load?'Follow the orange tracks or attack':'Right-click attack'):
 a?(a.id?'Worker':'Scout')+'  ·  '+a.hp+'%':
 action===6?'Right-click to attack the nest':
 s.rivalSite&&D(q,s.rivalSite)<120?'Red nursery · Intercept haulers or threaten Red’s home':
 f?.stock?kinds[f.kind]+'  ·  '+f.stock+(f.last===s.tick?' left':' last seen')+(selection===1?' · Carry / right-click to recruit':' · Forage'):
 action===5?'Right-click to guard here':action===1&&selection!==1?'Move past red':null;
 $('bubble').hidden=!label;
 if(label){$('bubble').textContent=label;$('bubble').style.left=Math.min(innerWidth-270,hover.x+15)+'px';$('bubble').style.top=Math.max(8,hover.y-45)+'px'}
 }else $('bubble').hidden=true;
}
function saveObject(){return {version:ruleVersion,council:!!(insideNest.open&&council),groups:{...groups},wasSteering:!!steering,seed,level,tick:s.tick,orders,selection,cam:[cam.x+cam.w/2,cam.y+cam.h/2,cam.z]}}
// Colony jobs have a separate command tape and save slot.
const directEntry=DATA_ENTRY;
const storeKey=directEntry?'rim-race-'+directEntry+'-v6':'rim-race-v6';
function autosave(){if(s.tick&&!s.end)try{localStorage.setItem(mainSlot,JSON.stringify(saveObject()))}catch{}}
function restore(data){
 const {tick,seed,level,orders:tape,selection:sel,cam:c}=data;
 if(![6,7].includes(data.version)||![tick,seed,level,sel].every(v=>Number.isInteger(v)&&v>=0)||sel>0x7fffffff||level>2||!Number.isInteger(tick)||tick>324000||!Array.isArray(tape)||tape.length>100000||!Array.isArray(c)||c.length!==3||!c.every(Number.isFinite))throw Error('Wrong build');
 const restoredGroups={};
 for(const [k,mask] of Object.entries(data.groups||{})){
 if(!/^[4-9]$/.test(k)||!Number.isInteger(mask)||mask<0||mask>0x7fffffff)throw Error();
 restoredGroups[k]=mask;
 }
 let at=0;
 for(const row of tape){
 if(!Array.isArray(row)||row.length!==6||!row.every(Number.isSafeInteger))throw Error();
 const [t,mask,j,x,y,p]=row;if(t<at||t>tick||mask<1||mask>0x7fffffff||j<0||j>19||j===17||j===3||p < -1||p>11||Math.abs(x)>4000||Math.abs(y)>2700)throw Error();at=t;
 }
 const w=new WebAssembly.Instance(moduleW).exports;
 if(data.version===6)w.init_v6(seed,level);
 else w.init(seed,level);
 let index=0;
 const savedSeen=document.createElement('canvas');savedSeen.width=720;savedSeen.height=480;savedSeen.getContext('2d').drawImage(seen,0,0);
 memory.clearRect(0,0,720,480);
 const pastPaths=[];
 for(let i=0;i<=tick;i++){
 while(index<tape.length&&tape[index][0]===i)w.order(...tape[index++].slice(1));
 if(i%8===0)observe(read(w));
 if(i+450>=tick&&i%6===0)recordTrail(read(w),pastPaths);
 if(i<tick)w.step();
 }
 const final=read(w);
 if(final.tick!==tick||final.end){memory.clearRect(0,0,720,480);memory.drawImage(savedSeen,0,0);observe(s);throw Error()}
 resetNest();scent=pastPaths;core=w;ruleVersion=data.version;prev=s=final;orders=tape.slice();selection=sel;drawAnts.reset();restoreMeta(data);aim(...c);observe(s);
 $('pause').close();started=true;frozen=true;acc=0;contactPin=notice=oldCamera=drag=hover=hoverPlan=ping=null;groups=restoredGroups;tracking=false;steering=data.wasSteering?'stop':'';keys={};stamp=0;render(1);hud();if(data.council&&s.royal===2401)openCouncil();
}
function restoreMeta(data){seed=data.seed;level=data.level;$('difficulty').value=String(level)}
function menu(){
 if(insideNest.open)leaveNest();
 if($('pause').open)return;
 finishSteering();keys={};drag=hover=hoverPlan=null;pausedFromMenu=frozen;frozen=true;autosave();
 $('climate').value=String(Number(!!(seed&LEAN)));
 $('pauseTitle').textContent=s.end===-2?'Red settled first':s.end===4?'Both nests established':['Your nest fell','Colony paused','The yard is yours','Both colonies fell','Two nests thrive'][s.end+1];
 $('continueYard').hidden=$('flight').hidden=s.end!==3;
 if(s.end===3){
  const c=$('flight').getContext('2d');
  const glow=c.createRadialGradient(390,140,12,390,158,420);
  glow.addColorStop(0,'#ecd38c');glow.addColorStop(.55,'#ad8642');glow.addColorStop(1,'#49361f');
  c.fillStyle=glow;c.fillRect(0,0,800,300);
  c.save();c.translate(382,150);c.scale(1.78,1.78);drawDaughter(c,0);c.restore();
 }
 const outcome=s.end===-2?'Red raised three workers on the '+siteName(s.finishSite).toLowerCase()+' and kept three at home. '+(s.rivalSite?'Try cutting off the supply party before it arrives.':'You never saw their nursery. Scout both sides of the planter.'):s.end===4?'Both colonies raised three workers and held home together.':s.end===3?'Your daughter raised three workers beside the planter while your original nest survived. Backyard scenario complete.':s.end===1?'You held the red entrance until the nest fell.':s.end===2?'Both nests fell at once.':s.end===-1?'Red held your entrance until your nest fell.':'Beat Red to three workers raised at a new nest while keeping three at home, or capture the red entrance.';
 const missed=s.end===-2?(s.outpost.landed?'You raised '+s.outpost.born+' of 3 with '+partyAtHome().length+' workers at home.':s.royal>=2401?'Your queen was ready, but had no working settlement.':s.royal?'Your queen was still developing.':'You had '+s.nests[0].count+' ants and stored '+s.nests[0].stock+' food.'):'';
 const progress=missed?missed.slice(0,-1):s.end===3?s.nests[0].count+' surviving ants across both nests':!s.nests[1]?'Red nest undiscovered':s.nests[1].hp<0?'Red nest located, out of sight':'Red nest at '+s.nests[1].hp+'% health';
 $('summary').textContent=(s.outpost.secured?'Two nests secured. '+(s.end?outcome:'Take the red nest while protecting home.'):outcome)+' '+progress+'. '+clock(s.tick)+'   ·   '+s.delivered+' food delivered   ·   '+s.lost+' ants lost';
 const retry=decisionPoint();
 $('rewind').hidden=!retry;
 if(retry)$('rewind').textContent=(retry.council?'Rethink the landing':'Try again from')+' · '+clock(retry.tick);
 $('resume').hidden=$('save').hidden=!!s.end;$('saveNote').textContent='';$('pause').showModal();
}
// Return to the last real departure or an earlier point on this run's tape.
// Rebuild vision, rival orders, stock and losses. Drop all later commands.
function decisionPoint(){
 if(s.end>=0||s.tick<900)return null;
 const departure=s.outpost.started, council=!!departure&&!s.outpost.secured;
 const tick=council?departure:Math.max(1,s.tick-30*90);
 const tape=orders.filter(row=>row[0]<tick);
 if(council){
  for(const row of orders){
   if(row[0]!==tick)continue;
   if(row[2]===11)break;
   tape.push(row);
  }
 }
 return {version:ruleVersion,council,groups:{},wasSteering:false,seed,level,tick,orders:tape,selection:1,cam:[1800,1200,mapZoom()]};
}
$('rewind').onclick=()=>{
 const past=decisionPoint();if(!past)return;
 restore(past);autosave();
};
function closeMenu(){if(!s.end){$('pause').close();frozen=pausedFromMenu;last=performance.now();notice=null;hud()}}
$('pause').oncancel=e=>{e.preventDefault();closeMenu()};
$('continueYard').onclick=()=>{
 if(s.end!==3)return;
 orders.push([s.tick,1,18,0,0,-1]);core.order(1,18,0,0,-1);
 prev=s=read();
 if(!s.outpost.secured)return;
 pausedFromMenu=true;closeMenu();showMap();acc=0;autosave();render(1);hud();
};
$('menu').onclick=menu;$('resume').onclick=closeMenu;
$('guideBtn').onclick=()=>{$('guide').hidden=!$('guide').hidden};
$('restart').onclick=()=>init(Math.floor(Math.random()*1e9)|(+$('climate').value*LEAN),+$('difficulty').value);
$('retry').onclick=()=>init((seed&~LEAN)|(+$('climate').value*LEAN),+$('difficulty').value);
// Keep scored play and practice separate. A practice position is a command tape,
// so restarting the same decision also restores the exact rival memory.
const situations=DATA_STARTS;
let mainSlot=storeKey;
function practice(name){
 $('resumeOld')?.remove();
 restore(situations[name]);
 mainSlot=storeKey+'-'+name;
 if(name==='contact')showSightingOrHome('t');
 render(1);hud();
}
$('tryRaid').onclick=()=>practice('raid');
$('tryContact').onclick=()=>practice('contact');
$('tryLanding').onclick=()=>practice('landing');
$('tryFronts').onclick=()=>practice('fronts');
$('load').onclick=()=>$('file').click();
$('file').onchange=async e=>{try{const f=e.target.files[0];if(!f||f.size>4000000)throw Error();restore(JSON.parse(await f.text()))}catch{$('saveNote').textContent='Unable to load this save. Your current field is unchanged.'}e.target.value=''};
$('save').onclick=()=>{
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(saveObject())],{type:'application/json'}));a.download='Rim Race '+clock(s.tick).replace(':','-')+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
 $('saveNote').textContent='Save downloaded. Use Load to return to this yard.';
};
$('sound').onclick=()=>{mute=!mute;sounds.enable(!mute);$('sound').textContent=mute?'Muted':'Sound on'};
$('rate').onclick=()=>{rate=rate===1?2:rate===2?.5:1;$('rate').textContent=rate+'×'};
$('call').onclick=rally;$('release').onclick=e=>release(e.shiftKey);
$('home').onclick=()=>give(selection,7,455,1200);
$('holdBack').onclick=()=>{
 const reserve=homeSplit()?.reserve;
 if(!reserve?.length)return;
 const mask=bits(reserve),home=s.nests[0];
 give(mask,5,home.x+75,home.y);
 select(selection&~mask);
 tell(reserve.length+' guarding home · '+my().length+' still selected');
};
$('stop').onclick=()=>{if(my()[0])give(selection,0,my()[0].x,my()[0].y)};
$('focus').onclick=track;
$('reserve').onclick=()=>select(bits(workers().filter(availableWorker)));
function commandEscort(){
 const escort=workers().filter(a=>a.job===4);
 if(!escort.length)return tell('No escort. Press E near workers to call them.');
 select(bits(escort));
 tell('Escort selected  ·  Right-click red to attack or ground to guard.');
}
$('escort').onclick=commandEscort;
board.oncontextmenu=e=>e.preventDefault();
board.onpointerdown=e=>{
 if(drag||s.end)return;
 hover=hoverPlan=null;board.setPointerCapture(e.pointerId);
 drag={x:e.clientX,y:e.clientY,u:e.clientX,v:e.clientY,origin:point(e.clientX,e.clientY),button:e.button,cx:cam.x+cam.w/2,cy:cam.y+cam.h/2};
};
board.onpointermove=e=>{
 const x=e.clientX,y=e.clientY;
 if(!drag){hover={x,y};return}
 drag.u=x;drag.v=y;
 const dx=x-drag.x,dy=y-drag.y;
 if(Math.hypot(dx,dy)>5){
 if(drag.button===0)drag.box=true;
 if(drag.button===1&&cam.z>mapZoom()){tracking=false;oldCamera=null;aim(drag.cx-dx/cam.z,drag.cy-dy/cam.z)}
 }
};
board.onpointerleave=()=>hover=hoverPlan=null;
board.onpointercancel=board.onlostpointercapture=()=>drag=null;
board.onpointerup=e=>{
 if(!drag)return;const d=drag;drag=null;
 if(d.box){
 const a=d.origin,b=point(e.clientX,e.clientY);
 const group=bits(s.ants.filter(p=>onSurface(p)&&(p.x-a.x)*(p.x-b.x)<=0&&(p.y-a.y)*(p.y-b.y)<=0));
 if(group)select(group|(e.shiftKey?selection:0));
 }else if(d.button!==1)pathClick(d.origin,d.button===2,e.shiftKey);
};
board.ondblclick=e=>{
 const p=point(e.clientX,e.clientY);
 if(closest(s.ants.filter(onSurface),p,25))select(bits(workers().filter(a=>onSurface(a)&&D(a,p)<275)));
};
board.onwheel=e=>{
 e.preventDefault();if(drag)return;
 const p=point(e.clientX,e.clientY),z=clamp(cam.z*Math.exp(-e.deltaY*.0014),mapZoom(),3.5);
 // Slow wheel zoom can leave the previous zoom just a pixel above the map.
 if(z===mapZoom())return showMap(Math.max(cam.z,1.17));
 tracking=false;oldCamera=null;
 aim(p.x+(innerWidth/2-e.clientX)/z,p.y+(innerHeight/2-e.clientY)/z,z);
};
function radar(e){const r=mini.getBoundingClientRect();tracking=false;oldCamera=null;aim((e.clientX-r.x)*3600/r.width,(e.clientY-r.y)*2400/r.height,Math.max(cam.z,.86))}
mini.onpointerdown=e=>{mini.setPointerCapture(e.pointerId);radar(e)};
mini.onpointermove=e=>{if(e.buttons&1)radar(e)};
mini.oncontextmenu=e=>e.preventDefault();
function showSightingOrHome(k){
 const p=k==='h'?s.nests[0]:encounter()?.p||(s.rivalSite&&s.rivalSite.seen>=s.contactTick?s.rivalSite:s.contact);
 contactPin=null;
 if(k==='t'&&!p)tell('No red ants sighted yet.');
 if(k==='t'&&p&&p!==s.rivalSite&&!s.ants.some(a=>a.side)){
 contactPin={...p,tick:s.contactTick};
 notice=null;
 }
 if(p){drag=null;tracking=false;oldCamera=null;aim(p.x,p.y,Math.max(cam.z,1.06));}
 }
window.onkeydown=e=>{
 // A modifier chord can include Shift even when its shortcut is ignored.
 // Match the move/guard preview to the pointer's Shift state on release.
 keys.shift=e.shiftKey;
 if($('pause').open||e.metaKey||e.altKey)return;
 const k=e.key.toLowerCase();
 if(e.ctrlKey&&!/^[4-9]$/.test(k))return;
 if(k==='v'&&!e.repeat&&staffAlarm().length){e.preventDefault();rallyStaff();return}
 if(k==='n'&&!e.ctrlKey){
  e.preventDefault();
  if(!e.repeat)insideNest.open?leaveNest():enterNest();
  return;
 }
 if(insideNest.open){
  if(k==='b'&&s.royal===2401&&!e.repeat){toggleCouncil();return}
  if(k==='t'&&(s.contact||s.rivalSite)&&!e.repeat)viewNestAlarm();
  if(k===' '){e.preventDefault();if(!e.repeat)nestPause()}
  return;
 }
 if(k===' '||k.startsWith('arrow')||e.ctrlKey)e.preventDefault();
 if(e.repeat)return;
 keys[k]=true;
 if('wasd'.includes(k))begin();
 if(k==='escape'){e.preventDefault();menu();return}
 if(k===' '){finishSteering();frozen=!frozen;notice=null;begin();hud()}
 if(k==='c'&&!$('recruit').hidden)recruitTrail();
 if(k==='g'){drag=null;commandEscort()}
 if(k==='e'&&!e.repeat){drag=null;rally()}if(k==='q'&&!e.repeat)release(e.shiftKey);
 if(k==='b'&&s.royal===2401){openCouncil();return}
 if(k==='m'){drag=null;overview()}if(k==='f'){drag=null;track()}
 if(k==='x')$('stop').click();if(k==='r')$('home').click();
 if(k==='h'||k==='t')showSightingOrHome(k);
 if(k==='1'&&scout()){select(1);track()}
 if(k==='2'){const mask=bits(workers().filter(availableWorker));if(mask)select(mask);else tell('No idle workers. Drag a group to move it.');}
 if(k==='3')select(bits(workers().filter(onSurface)));
 if(/^[4-9]$/.test(k)){if(e.ctrlKey){groups[k]=selection;tell('Group '+k+' saved')}else if(groups[k])select(groups[k]&bits(workers().concat(scout()||[])));else if(groups[k]===0)tell('Group '+k+' is empty. Select a new group first.')}
};
window.onkeyup=e=>{delete keys[e.key.toLowerCase()]};
window.onblur=()=>{lastFrame=-1;finishSteering();keys={};drag=hover=hoverPlan=null;if(started&&!s.end&&!frozen){frozen=true;autosave();hud()}};
window.onresize=resize;
function frame(now){
 const dt=Math.min(.16,Math.max(0,(now-last)/1000));last=now;
 if(started&&!frozen&&!s.end){
 acc+=dt*30*rate;
 while(acc>=1&&!s.end&&!frozen){advance();acc--}
 }
 if(!drag&&!$('pause').open){
 const dx=Number(!!keys.arrowright)-Number(!!keys.arrowleft),dy=Number(!!keys.arrowdown)-Number(!!keys.arrowup);
 if((dx||dy)&&cam.z>mapZoom()){tracking=false;oldCamera=null;aim(cam.x+cam.w/2+dx*dt*850/cam.z,cam.y+cam.h/2+dy*dt*850/cam.z)}
 if(tracking&&my().length){
 const p=my()[0],f=1-Math.exp(-dt*9);
 const x=cam.x+cam.w/2,y=cam.y+cam.h/2;aim(x+(p.x-x)*f,y+(p.y-y)*f)
 }
 }
 if(!document.hidden){if(insideNest.open)drawNest();else render(frozen?1:acc);hud()}
 requestAnimationFrame(frame)
}
field.decode().then(()=>{
 init();if(directEntry)restore(situations[directEntry]);window.addEventListener('pagehide',autosave);
 try{
 const data=JSON.parse(localStorage.getItem(storeKey));
 if([6,7].includes(data?.version)&&data.tick>0){
 const b=document.createElement('button');b.id='resumeOld';b.textContent='Resume '+clock(data.tick);
 b.onclick=()=>{try{restore(data);b.remove()}catch{tell('Previous save unavailable.')}};$('toolbar').prepend(b);
 board.addEventListener('pointerdown',()=>b.remove(),{once:true});
 }
 }catch{}
 requestAnimationFrame(frame);
});

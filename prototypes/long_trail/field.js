const $=id=>document.getElementById(id), board=$('yard'), g=board.getContext('2d',{alpha:false}), mini=$('mini'), m=mini.getContext('2d');
const moduleW=new WebAssembly.Module(Uint8Array.from(atob(wasm),x=>x.charCodeAt(0)));
let core=new WebAssembly.Instance(moduleW).exports;
const read=(w=core)=>{const ptr=w.view();return JSON.parse(new TextDecoder().decode(new Uint8Array(w.memory.buffer,ptr,w.len())))};
const sounds=createSoundscape(), drawAnts=makeColonyRenderer(board), tau=Math.PI*2, mint='#9dffcf', amber='#ffda7a', scarlet='#ff8255';
const D=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y),clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const kinds=['Clover','Plum','Fly','Caterpillar'];
let s,prev,seed,level,cam,drag,keys={},groups={},selection=1,tracking=false,started=false,frozen=false,rate=1,oldCamera,orders=[],ping,notice,last=0,acc=0,steering='',stamp=0,mute=false,hover=null,pausedFromMenu=false;
let contactPin=null,ruleVersion=3;
let workers=()=>s.ants.filter(a=>!a.side&&a.id), scout=()=>s.ants.find(a=>!a.side&&!a.id);
const availableWorker=a=>a.job===0&&!a.duel&&!a.load;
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
 const paint=ink.createRadialGradient(x,y,b*.80,x,y,b*1.25);
 paint.addColorStop(0,'#fff');paint.addColorStop(.46,'#fffffff0');paint.addColorStop(1,'#ffffff00');
 ink.fillStyle=paint;ink.fillRect(x-1.3*b,y-1.3*b,2.6*b,2.6*b);
 };
 spot(v.nests[0],320);for(const a of v.ants)if(!a.side)spot(a,a.id?235:360);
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
 resetNest();
 $('resumeOld')?.remove();core.init(v,d);ruleVersion=3;seed=v;level=d;prev=s=read();tracking=false;selection=1;started=frozen=false;keys={};groups={};orders=[];last=acc=0;steering='';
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
 const ally=closest(s.ants.filter(a=>!a.side),p,Math.max(21,11/cam.z));
 const firstTag=!s.delivered&&s.food[0]?.stock&&Math.abs((p.x-s.food[0].x)*cam.z)<92&&Math.abs((p.y-s.food[0].y+57)*cam.z+16)<16;
 const food=firstTag?s.food[0]:closest(s.food.filter(f=>f?.stock>0),p,Math.max(59,16/cam.z));
 const foe=closest(s.ants.filter(a=>a.side),p,Math.max(29,14/cam.z));
 const nest=s.nests[1]&&D(p,s.nests[1])<102?s.nests[1]:null;
 if(ally&&!right&&(!food||D(ally,p)<16))return {select:shift?selection^(1<<ally.id):1<<ally.id};
 if(!my().length)return {message:scout()?'Select workers or press 1 for the scout.':'Drag around workers to select a group.'};
 // Click through a contested patch to gather. Right-click a visible rival to attack.
 if(food&&(!foe||!right)&&!nest){
 let mask=selection,message;
 if(mask===1){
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
 if(action.select!==undefined)select(action.select);
 if(action.message)tell(action.message);
 if(action.order){
 give(...action.order);
 const job=action.order[1];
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
function rally(){
 const lead=scout();if(!lead)return tell('A new scout is emerging at home.');
 const nearby=workers().filter(a=>a.job!==4&&a.job!==7&&!a.load&&D(lead,a)<430).sort((a,b)=>(a.job===2)-(b.job===2)||D(a,lead)-D(b,lead)).slice(0,6);
 if(!nearby.length)return tell(workers().some(availableWorker)?'Too far to call  ·  Press 2 and right-click where you need guards.':'No free workers nearby  ·  Drag a group and right-click to guard.',true);
 give(bits(nearby),4,lead.x,lead.y);select(1);tell(nearby.length+' escorts  ·  They attack nearby red ants automatically.');
}
function release(){
 const party=workers().filter(a=>a.job===4);
 if(!party.length)return;
 const food=closest(s.food.filter(f=>f?.stock>0),scout()||s.nests[0],5000);
 if(food)give(bits(party),2,food.x,food.y,s.food.indexOf(food));
 else give(bits(party),7,455,1200);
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
 return a.id===0?'Red scout':a.load?'Red carrier':'Red worker';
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
 if(steering!==k||s.tick%5===0)give(1,1,lead.x+dx*76,lead.y+dy*76,-1,true);
 steering=k;
 }else if(steering){if(lead)give(1,0,lead.x,lead.y,-1,true);steering='';}
 prev=s;core.step();s=read();observe(s);
 const lostSelection=selection&s.fallen;
 if(s.fallen){
 selection&=~s.fallen;
 for(const k in groups)groups[k]&=~s.fallen;
 if(!selection)tracking=false;
 }
 const home=s.nests[0],before=prev.nests[0];
 const red=s.ants.filter(a=>a.side),near=closest(red,home,510);
 // Supersede a lone sighting when reinforcements emerge, even far from home.
 if(red.length>=2&&prev.ants.filter(a=>a.side).length<2&&s.tick-stamp>30){
 stamp=s.tick;tone('threat',s.contact);tell(red.length+' red ants in sight  ·  Space to pause and give orders',true,3);
 }
 if(red.length)contactPin=null;
 if(!prev.met&&s.met&&red.length){stamp=s.tick;
 tone('contact',s.contact);tell(contactName(red[0])+' sighted   ·   T to look',true,6)
 }else if(!prev.nests[1]&&s.nests[1]){tone('contact',s.nests[1]);tell('Red nest found   ·   Bring a group to its entrance',true,6)}
 if(near&&s.tick-stamp>450){
 stamp=s.tick;tone('threat',near);tell('Red near home   ·   H to defend',true,5)
 }
 if(home.hp<before.hp&&(home.hp===99||home.hp%20===0)){tone('threat',home);tell('Your nest is under attack   ·   H to return',true,5)}
 const quiet=!red.length&&!(notice?.hot&&notice.until>performance.now());
 noteNest(prev,s);
 if(s.delivered>prev.delivered){tone('deliver',home);if(!prev.delivered&&quiet)tell('First delivery   ·   Press N to see the nursery and assign workers.')}
 if(home.count>before.count){tone('grow',home);if(!s.respawn&&prev.respawn){if(!my().length)select(1);tell('A new scout is ready at home.')}else if(home.count===10&&quiet)tell('New worker at home   ·   Press 2 to select idle workers')}
 if(s.fallen){
 tone('loss');
 if(s.fallen&1)tell('Scout lost   ·   A new scout will emerge in 7 seconds',true);
 else if(lostSelection&&!selection)tell('Group lost   ·   H to look home and regroup',true,6);
 else if(lostSelection)tell('Taking losses   ·   '+my().length+' left   ·   R to retreat',true,3);
 }
 if(s.ants.some(a=>a.hit===7)&&s.tick%4===0)tone('fight',red[0]);
 if(s.tick%15===0)sounds.mix(near?1:Math.min(.7,red.length/10));
 if(s.end){try{localStorage.removeItem(storeKey)}catch{}tone(s.end===1?'win':'loss');menu();return}
 if(s.tick%450===0)autosave();
}
function hud(){
 if(!s)return;
 const nest=s.nests[0],party=my(),joined=workers().filter(a=>a.job===4).length;
 const text=(id,v)=>{if($(id).textContent!==String(v))$(id).textContent=v};
 text('count',nest.count);text('health',nest.hp+'%');text('food',nest.stock);text('time',clock(s.tick));
 const red=s.ants.filter(a=>a.side),lead=scout(),crew=workers();
 const watch=s.nests[1],attacked=red.some(a=>D(a,nest)<320);
 const idle=crew.filter(availableWorker),escorts=crew.filter(a=>a.job===4);
 const engaged=escorts.filter(a=>a.duel).length;
 const close=lead?escorts.filter(a=>D(a,lead)<167).length:0;
 const lone=lead&&joined&&!close&&!engaged;
 const hauling=crew.some(a=>a.patch>=0);
 const plum=s.food[4]?.stock?s.food[4]:null;
 const danger=crew.find(a=>a.patch>=0&&red.some(b=>D(a,b)<285));
 const fighting=party.filter(a=>a.duel).length;
 const mass=selection!==1&&party.length;
 const deploy=mass?'Right-click':joined?'Press G, then right-click':idle.length?'Press 2, then right-click':'Drag a group and right-click';
 // The mission is always visible. What to do next follows the observed field.
 let objective='Raise more workers',hint='Click clover once. Workers keep hauling. Your nest spends 3 food to raise a worker who can gather or fight.';
 if(attacked){
 objective='Defend your nest';hint=deploy+' the intruders. Guards attack automatically. H looks home.';
 }else if(watch?.hp>=0&&s.ants.some(a=>!a.side&&(a.job===5||a.job===6)&&D(a,watch)<125)){
 objective='Hold the entrance';hint='Your ants fight defenders automatically. Keep a group here to drain nest health. R retreats.';
 }else if(fighting||engaged){
 objective='Fighting automatically';
 hint=engaged&&selection===1?'G selects your escort. Right-click a rival to attack or press R to bring the escort home.':'Your ants fight on contact. Right-click to press forward or R to retreat and heal.';
 }else if(danger){
 objective='Red near your haulers';hint=deploy+' beside the trail to guard it. Or move the haulers to safer food.';
 }else if(red.length&&lone){
 objective='Your escort is behind';hint='Fall back so your escort can catch up. G selects them. Right-click red to attack.';
 }else if(red.length&&!watch){
 objective=red.length===1?contactName(red[0])+' spotted':red.length+' red ants in sight';
 hint=mass?'Right-click red to attack. Right-click beside your trail to guard it. Combat is automatic.':joined?'Escorts fight automatically. Press G and right-click red to attack, or shadow a carrier to its nest.':deploy+' red to attack. Or follow a carrier to its nest. T shows the sighting.';
 }else if(watch){
 objective=watch.hp<0?'Rally for an attack':'Send in your workers';
 hint=deploy+' the red entrance on the map (M). Hold it with a group. Leave guards at home.';
 }else if(s.met){
 objective='Track the red colony';hint='T shows the last sighting. Follow a returning red ant to its nest or guard your food trail.';
 }else if(joined){
 objective='Lead your patrol';hint=lone?'Slow down. Let your escort catch up before you meet red.':'Steer southeast with WASD. Your escort attacks nearby red ants automatically.';
 }else if(plum){
 objective='Look for red beyond the plum';hint='Scout east with WASD. Follow a red carrier home. Plum gives double food if you need more fighters.';
 }else if(hauling||s.delivered){
 objective=hauling?'Trail running · Find the red nest':'Find the red nest';
 hint=lead?'Scout southeast with WASD, then east below the rock. Follow a red carrier back to its nest.':'Your scout is recovering. Send workers east or defend your trail.';
 }
 const visibleNest=watch?.hp>=0;
 text('targetText',!watch?'Red nest · Undiscovered':visibleNest?'Red nest · '+watch.hp+'% health':'Red nest · Located, out of sight');
 $('targetBar').hidden=!visibleNest;
 if(visibleNest)$('targetFill').style.width=watch.hp+'%';
 text('objective',objective);text('hint',hint);
 const names=['Ready','Moving','Gathering','Bringing food home','Following','Guarding','Attacking','Returning'];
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
 const detail={0:selection===1?'WASD to scout':'Right-click ground to guard',1:'Pass nearby rivals',2:'Auto-haul until empty',4:'Auto-attack nearby red',5:'Auto-attack nearby red',6:'Engage nearby red',7:'Heal at home'};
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
 $('unit').classList.toggle('contact',fighting>0||selection===1&&engaged>0);
 $('reserve').hidden=!idle.length||selection!==1||!!joined;
 $('reserve').title='Select '+idle.length+' idle workers anywhere in the yard';
 $('escort').hidden=!joined||selection!==1;
 $('call').hidden=selection!==1||!a||!!joined;
 // A queued worker has already spent its food. Stored food is for the next one.
 const full=nest.count>=28;
 text('growth',full?(nest.hp<100?'Nest full · 2 food per repair':'Nest full · 28 ants'):s.brood?'Worker hatching in '+Math.ceil(s.brood/30)+'s'+(nest.count>=5?' · 3 food each':''):nest.stock>=3?'Next worker funded':nest.stock+' / 3 food for a worker');
 $('growthMeter').hidden=full||!!s.brood;
 $('growthFill').style.width=Math.min(100,nest.stock/3*100)+'%';
 $('release').hidden=!joined;$('home').hidden=!a;$('stop').hidden=!a||selection===1;$('focus').hidden=!a;
 text('focus',tracking?'Following  F':'Follow  F');
 if(!s.end&&!$('pause').open){
 const message=notice?.until>performance.now()?notice:null;
 const alert=$('alert');
 const combat=red.length&&(fighting||engaged)?red.length+' red in sight  ·  Space to pause and give orders':'';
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
 const pic={...s,tick:Math.max(0,s.tick-1+alpha),ants:s.ants.map(a=>{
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
 drawLand(g,s,cam,t);drawResources(g,s,cam,t);
 g.save();g.globalAlpha=.91;g.drawImage(shadow,0,0,3600,2400);g.restore();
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
 if(a.load){disc(g,a.x+Math.cos(a.a)*20,a.y+Math.sin(a.a)*20,6,amber)}
 }
 drawAnts(g,pic,cam,t);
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
 const redNest=s.nests[1];
 if(redNest)tag(redNest,96,redNest.hp<0?'Red nest  ·  last seen':'Red nest   '+redNest.hp+'%',scarlet);
 if(!s.delivered&&s.food[0]?.stock&&!workers().some(a=>a.patch>=0))tag(s.food[0],57,'Clover  ·  Click to forage',amber);
 for(const [i,f] of s.food.entries())if(f?.stock&&onScreen(f)){
 const q=screen(f.x,f.y);
 if(z<.68){disc(g,q.x,q.y,5.5,'#262719');disc(g,q.x,q.y,3.7,swatches[f.kind])}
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
 if(rivals.length===1&&onScreen(rivals[0]))tag(rivals[0],27/z,contactName(rivals[0])+'  ·  T',scarlet);
 }
 if(!s.met&&s.food[4]?.stock&&!workers().some(a=>a.patch===4)&&onScreen(s.food[4]))tag(s.food[4],54,'Plum  ·  2 food per trip',amber);
 if(drag?.box){g.fillStyle='#97ffd424';g.strokeStyle=mint;g.lineWidth=1;g.fillRect(drag.x,drag.y,drag.u-drag.x,drag.v-drag.y);g.strokeRect(drag.x,drag.y,drag.u-drag.x,drag.v-drag.y)}
 m.setTransform(.125,0,0,.125,0,0);m.fillStyle='#8b8054';m.fillRect(0,0,3600,2400);
 for(const r of s.rocks)disc(m,r.x,r.y,r.r,'#59472f');
 m.drawImage(shadow,0,0,3600,2400);
 for(const f of s.food)if(f?.stock)disc(m,f.x,f.y,39,'#ffdc78');
 for(const [i,n] of s.nests.entries())if(n){m.fillStyle=i?scarlet:mint;m.fillRect(n.x-72,n.y-72,144,144);m.fillStyle='#17251c';m.fillRect(n.x-29,n.y-29,58,58)}
 for(const a of s.ants)if(!a.side)disc(m,a.x,a.y,a.id?24:43,has(a)?'#fff':mint);
 for(const a of s.ants)if(a.side){
 disc(m,a.x,a.y,66,'#33150f');disc(m,a.x,a.y,44,scarlet);
 }
 if(contactPin){
 m.beginPath();m.arc(contactPin.x,contactPin.y,90,0,tau);
 m.strokeStyle=scarlet;m.lineWidth=21;m.stroke();
 }
 m.strokeStyle='#fff9';m.lineWidth=14;m.strokeRect(cam.x,cam.y,cam.w,cam.h);
 if(hover&&!drag){
 const q=point(hover.x,hover.y),f=closest(s.food,q,Math.max(61,16/z)),a=closest(s.ants,q,Math.max(22,10/z));
 const contested=f?.stock&&a?.side&&intent(q,true,keys.shift).order?.[1]===6&&intent(q,false,keys.shift).order?.[1]===2;
 const action=hoverPlan?.job;
 const label=contested?'Left-click forage  ·  Right-click attack':
 a?.side?contactName(a)+'  ·  '+a.hp+'%  ·  Right-click attack':
 a?(a.id?'Worker':'Scout')+'  ·  '+a.hp+'%':
 action===6?'Right-click to attack the nest':
 f?.stock?kinds[f.kind]+'  ·  '+f.stock+(f.last===s.tick?' left':' last seen')+'  ·  Forage':
 action===5?'Right-click to guard here':action===1&&selection!==1?'Move past red':null;
 $('bubble').hidden=!label;
 if(label){$('bubble').textContent=label;$('bubble').style.left=Math.min(innerWidth-270,hover.x+15)+'px';$('bubble').style.top=Math.max(8,hover.y-45)+'px'}
 }else $('bubble').hidden=true;
}
function saveObject(){return {version:ruleVersion,groups:{...groups},wasSteering:!!steering,seed,level,tick:s.tick,orders,selection,cam:[cam.x+cam.w/2,cam.y+cam.h/2,cam.z]}}
// Keep the existing autosave slot. Its payload identifies the movement rules.
const storeKey='long-trail-v2';
function autosave(){if(s.tick&&!s.end)try{localStorage.setItem(storeKey,JSON.stringify(saveObject()))}catch{}}
function restore(data){
 const {tick,seed,level,orders:tape,selection:sel,cam:c}=data;
 if(![2,3].includes(data.version)||![tick,seed,level,sel].every(v=>Number.isInteger(v)&&v>=0)||level>2||!Number.isInteger(tick)||tick>324000||!Array.isArray(tape)||tape.length>100000||!Array.isArray(c)||c.length!==3||!c.every(Number.isFinite))throw Error('Wrong build');
 const restoredGroups={};
 for(const [k,mask] of Object.entries(data.groups||{})){
 if(!/^[4-9]$/.test(k)||!Number.isInteger(mask)||mask<0||mask>=1<<28)throw Error();
 restoredGroups[k]=mask;
 }
 let at=0;
 for(const row of tape){
 if(!Array.isArray(row)||row.length!==6||!row.every(Number.isSafeInteger))throw Error();
 const [t,mask,j,x,y,p]=row;if(t<at||t>tick||mask<1||mask>=1<<28||j<0||j>7||j===3||p < -1||p>11||Math.abs(x)>4000||Math.abs(y)>2700)throw Error();at=t;
 }
 const w=new WebAssembly.Instance(moduleW).exports;
 if(data.version===2)w.init_v2(seed,level);else w.init(seed,level);
 let index=0;
 const savedSeen=document.createElement('canvas');savedSeen.width=720;savedSeen.height=480;savedSeen.getContext('2d').drawImage(seen,0,0);
 memory.clearRect(0,0,720,480);
 for(let i=0;i<=tick;i++){
 while(index<tape.length&&tape[index][0]===i)w.order(...tape[index++].slice(1));
 if(i%8===0)observe(read(w));
 if(i<tick)w.step();
 }
 const final=read(w);
 if(final.tick!==tick||final.end){memory.clearRect(0,0,720,480);memory.drawImage(savedSeen,0,0);observe(s);throw Error()}
 resetNest();core=w;ruleVersion=data.version;prev=s=final;orders=tape;selection=sel;drawAnts.reset();restoreMeta(data);aim(...c);observe(s);
 $('pause').close();started=true;frozen=true;acc=0;contactPin=notice=oldCamera=drag=hover=hoverPlan=ping=null;groups=restoredGroups;tracking=false;steering=data.wasSteering?'stop':'';keys={};stamp=0;render(1);hud();
}
function restoreMeta(data){seed=data.seed;level=data.level;$('difficulty').value=String(level)}
function menu(){
 if(insideNest.open)leaveNest();
 if($('pause').open)return;
 finishSteering();keys={};drag=hover=hoverPlan=null;pausedFromMenu=frozen;frozen=true;autosave();
 $('pauseTitle').textContent=['Your nest fell','Colony paused','The yard is yours','Both colonies fell'][s.end+1];
 const outcome=s.end===1?'You held the red entrance until the nest fell.':s.end===2?'Both nests fell at once.':s.end===-1?'Red held your entrance until your nest fell.':'Hold the red entrance until its health reaches zero. Keep your own nest alive.';
 const progress=!s.nests[1]?'Red nest undiscovered':s.nests[1].hp<0?'Red nest located, out of sight':'Red nest at '+s.nests[1].hp+'% health';
 $('summary').textContent=outcome+' '+progress+'. '+clock(s.tick)+'   ·   '+s.delivered+' food delivered   ·   '+s.lost+' ants lost';
 $('resume').hidden=$('save').hidden=!!s.end;$('saveNote').textContent='';$('pause').showModal();
}
function closeMenu(){if(!s.end){$('pause').close();frozen=pausedFromMenu;last=performance.now();notice=null;hud()}}
$('pause').oncancel=e=>{e.preventDefault();closeMenu()};
$('menu').onclick=menu;$('resume').onclick=closeMenu;
$('guideBtn').onclick=()=>{$('guide').hidden=!$('guide').hidden};
$('restart').onclick=()=>init((Math.random()*1e9)>>>0,+$('difficulty').value);
$('retry').onclick=()=>init(seed,+$('difficulty').value);
$('load').onclick=()=>$('file').click();
$('file').onchange=async e=>{try{const f=e.target.files[0];if(!f||f.size>4000000)throw Error();restore(JSON.parse(await f.text()))}catch{$('saveNote').textContent='Unable to load this save. Your current field is unchanged.'}e.target.value=''};
$('save').onclick=()=>{
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(saveObject())],{type:'application/json'}));a.download='The Long Trail '+clock(s.tick).replace(':','-')+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
 $('saveNote').textContent='Save downloaded. Use Load to return to this yard.';
};
$('sound').onclick=()=>{mute=!mute;sounds.enable(!mute);$('sound').textContent=mute?'Muted':'Sound on'};
$('rate').onclick=()=>{rate=rate===1?2:rate===2?.5:1;$('rate').textContent=rate+'×'};
$('call').onclick=rally;$('release').onclick=release;
$('home').onclick=()=>give(selection,7,455,1200);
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
 const group=bits(s.ants.filter(p=>!p.side&&(p.x-a.x)*(p.x-b.x)<=0&&(p.y-a.y)*(p.y-b.y)<=0));
 if(group)select(group|(e.shiftKey?selection:0));
 }else if(d.button!==1)pathClick(d.origin,d.button===2,e.shiftKey);
};
board.ondblclick=e=>{
 const p=point(e.clientX,e.clientY);
 if(closest(s.ants.filter(a=>!a.side),p,25))select(bits(workers().filter(a=>D(a,p)<275)));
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
 const p=k==='h'?s.nests[0]:s.contact;
 contactPin=null;
 if(k==='t'&&!p)tell('No red ants sighted yet.');
 if(k==='t'&&p&&!s.ants.some(a=>a.side)){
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
 if(k==='n'&&!e.ctrlKey){
  e.preventDefault();
  if(!e.repeat)insideNest.open?leaveNest():enterNest();
  return;
 }
 if(insideNest.open){
  if(k==='t'&&s.contact&&!e.repeat)viewNestAlarm();
  if(k===' '){e.preventDefault();if(!e.repeat)nestPause()}
  return;
 }
 if(k===' '||k.startsWith('arrow')||e.ctrlKey)e.preventDefault();
 if(e.repeat)return;
 keys[k]=true;
 if('wasd'.includes(k))begin();
 if(k==='escape'){e.preventDefault();menu();return}
 if(k===' '){finishSteering();frozen=!frozen;notice=null;begin();hud()}
 if(k==='g'){drag=null;commandEscort()}
 if(k==='e'){drag=null;rally()}if(k==='q')release();
 if(k==='m'){drag=null;overview()}if(k==='f'){drag=null;track()}
 if(k==='x')$('stop').click();if(k==='r')$('home').click();
 if(k==='h'||k==='t')showSightingOrHome(k);
 if(k==='1'&&scout()){select(1);track()}
 if(k==='2'){const mask=bits(workers().filter(availableWorker));if(mask)select(mask);else tell('No idle workers. Drag a group to move it.');}
 if(k==='3')select(bits(workers()));
 if(/^[4-9]$/.test(k)){if(e.ctrlKey){groups[k]=selection;tell('Group '+k+' saved')}else if(groups[k])select(groups[k]&bits(workers().concat(scout()||[])));else if(groups[k]===0)tell('Group '+k+' is empty. Select a new group first.')}
};
window.onkeyup=e=>{delete keys[e.key.toLowerCase()]};
window.onblur=()=>{lastFrame=-1;finishSteering();keys={};drag=hover=hoverPlan=null;if(started&&!s.end&&!frozen){frozen=true;autosave();hud()}};
window.onresize=resize;
function frame(now){
 const dt=Math.min(.16,Math.max(0,(now-last)/1000));last=now;
 if(started&&!frozen&&!s.end){
 acc+=dt*30*rate;
 while(acc>=1&&!s.end){advance();acc--}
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
 init();window.addEventListener('pagehide',autosave);
 try{
 const data=JSON.parse(localStorage.getItem(storeKey));
 if([2,3].includes(data?.version)&&data.tick>0){
 const b=document.createElement('button');b.id='resumeOld';b.textContent='Resume '+clock(data.tick);
 b.onclick=()=>{try{restore(data);b.remove()}catch{tell('Previous save unavailable.')}};$('toolbar').prepend(b);
 board.addEventListener('pointerdown',()=>b.remove(),{once:true});
 }
 }catch{}
 requestAnimationFrame(frame);
});

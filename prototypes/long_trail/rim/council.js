// Both management views read the same Rust positions. The only durable
// decisions are orders. Looking around or pausing never spends a worker.
let council=false, councilKey='';
const siteName=i=>i===10?'North rim':'South rim';
const sitePos=i=>i===10?{x:1540,y:814}:{x:1505,y:1560};
const partyAtHome=()=>workers().filter(a=>s.depart&(1<<a.id)).sort((a,b)=>Number(a.job===5)-Number(b.job===5)||a.job-b.job);
const daughterCrew=()=>workers().filter(a=>a.branch);
// The rival report is a snapshot. Never extrapolate hatches while the site is dark.
const rimOf=p=>p.y<1200?10:11;
const rivalReport=document.createElement('div');
rivalReport.style.cssText='font:600 12px system-ui;color:#ffb69f;margin-top:3px';
rivalReport.hidden=true;
$('target').after(rivalReport);
function rivalStatus(r){
 const age=s.tick-r.seen;
 return 'Red · '+siteName(rimOf(r))+' · '+r.born+(s.outpost.secured?'':'/3')+' raised · '+(age===0?'in sight':age<30?'just seen':clock(age)+' ago');
}
// Food paid at the start of a hatch is already committed.
const shortfall=d=>Math.max(0,3*(3-d.born-Number(d.brood>0))-d.stock);
function openCouncil(){
 if(s.royal!==2401)return;
 if(!insideNest.open)enterNest();
 council=true;councilKey='';drawNest(true)
}
function toggleCouncil(){council=!council;councilKey='';drawNest(true)}
$('switchNest').onclick=toggleCouncil;
$('branchBtn').onclick=openCouncil;
function afterMarch(a,b){
 const d=b.outpost;
 if(b.end)return;
 if(a.royal<2401&&b.royal===2401){
  frozen=true;notice=null;tone('grow');openCouncil();autosave();
 }else if(!a.outpost.landed&&d.landed){
  tone('grow',d);tell('New nest at the '+siteName(d.site).toLowerCase()+' · B to manage its own crew',false,6);
 }else if(d.born>a.outpost.born){
  tone('grow',d);tell(siteName(d.site)+(d.secured?' · A new guard has hatched.':' · Local worker '+d.born+' of 3 has hatched.'),false,5);
 }
}
function marchHud(danger){
 const d=s.outpost;
 const win=d.secured?'Both nests secured. Protect home and take the red entrance.':'Raise 3 workers in a new nest before Red and keep 3 at your home entrance. Or seize Red’s home.';
 if($('win').textContent!==win)$('win').textContent=win;
 const rival=s.rivalSite;
 rivalReport.hidden=!rival;
 if(rival){
  const report=rivalStatus(rival);
  if(rivalReport.textContent!==report)rivalReport.textContent=report;
 }
 $('branchBtn').hidden=s.royal!==2401;
 if(s.royal!==2401)return;
 const local=daughterCrew(),home=partyAtHome().length,staff=local.filter(a=>a.job===8&&a.inside).length;
 const ready=s.food[10]||s.food[11],cost=shortfall(d);
 const working=staff&&d.brood;
 const put=(k,v)=>{if($(k).textContent!==v)$(k).textContent=v};
 put('branchBtn',d.site?'Daughter · B':'Settle · B');
 put('count',s.nests[0].count+' / '+(s.cap+Math.min(3,d.born)));
 put('chapter',d.landed?'Two nests':d.site?'The crossing':'First flight');
 put('legacy',d.landed?siteName(d.site)+' · '+d.born+'/3 raised · '+home+' at home':d.site?local.length+' carriers · '+home+' at home':'Daughter ready · B to settle');
 put('growth',d.landed?(d.born>=3?'Three raised · Hold home':working?'Hatch in '+Math.ceil(d.brood/(staff*30))+'s · '+d.stock+' food':!staff?'Nursery paused · B':d.stock+'/3 food for next hatch'):d.site?(local.length?'Protect the carriers':'Send help · B'):ready?'Choose a landing · B':'Scout a landing');
 $('growthFill').style.width=d.landed?(d.born+(d.brood?1-d.brood/600:0))*100/3+'%':'100%';
 if(d.secured){
  put('chapter','Two nests secured');
  put('legacy',siteName(d.site)+' · '+local.length+' workers · '+d.stock+' food');
  put('growth','Local brood · '+d.born+' raised');
  $('growthFill').style.width=(d.brood?(600-d.brood)/6:0)+'%';
  if(!danger){
   put('objective',s.nests[1]?'Take the red entrance':'Find the red nest');
   put('hint',s.nests[1]?'Use B to select local guards. Right-click the red entrance to attack. R returns each worker to its own nest.':'Shadow a carrier east from the planter. B selects the new nest and its workers.');
  }
  return;
 }
 if(danger)return;
 const racing=rival&&rival.seen===s.tick&&rival.born<3;
 const canSpeed=local.filter(a=>a.job===8).length<3&&local.some(a=>!a.load&&(a.job===5||a.job===0));
 let objective,hint;
 if(!d.site){
  objective=ready?'Choose a landing':'Scout the planter';
  hint=ready?'B to settle. A rich rim feeds the nursery faster, but Red can intercept your carriers.':'Explore north or south of the planter. Find food on a rim to settle there.';
 }else if(d.born>=3){
  objective='Hold the home entrance';
  hint='Press B to recall workers. Idle workers, guards and nurses at home count. Your scout and haulers don’t.';
 }else if(!local.length){
  objective='Send help from home';
  hint='Press B to send a worker with up to 3 food. Three workers must stay with your home nest.';
 }else if(!d.landed){
  objective='Protect the founding party';
  hint='Each gold ring carries one food. Right-click beside the party with guards selected. B locates the carriers.';
 }else if(!staff){
  objective='Restart the nursery';
  hint=local.some(a=>a.job===8)?'A nurse is returning. Guard the entrance so she reaches the brood.':'B to assign a nurse. Each new worker needs 3 food and 20 seconds of care.';
 }else if(cost&&!local.some(a=>a.patch>=0||a.job===11||a.load)){
  objective='Supply the nursery';
  hint='Deliver '+cost+' more food for three hatches. Press B to put a guard on gathering or send supplies from home.';
 }else if(home<3){
  objective='Reinforce home';
  hint='B to recall workers to the entrance. Leave three there by the third hatch. Returning haulers don’t count.';
 }else if(racing){
  objective='Outpace Red';
  hint=canSpeed?'B to assign a nurse for faster hatches. Or lead a patrol to cut Red’s food trail.':'Lead a patrol to cut Red’s food trail or guard your workers near the rim.';
 }else{
  objective=cost?'Protect the food trail':canSpeed?'Speed up the brood':'Scout the other rim';
  hint=cost?'Your crew needs '+cost+' more food. Guard the trail or use B to deliver supplies from home.':canSpeed?'Food is covered. Use B to assign another nurse, or scout the other rim for Red.':'Your crew has enough food. Scout both rims for red carriers or protect the home entrance.';
 }
 put('objective',objective);put('hint',hint);
}
function seeSite(p,z){
 leaveNest();oldCamera=contactPin=null;tracking=false;notice=null;
 aim(p.x,p.y,z);render(1);hud()
}
function drawCouncil(){
 const d=s.outpost,all=daughterCrew(),local=all.filter(a=>a.job!==11);
 const staff=local.filter(a=>a.job===8), working=staff.filter(a=>a.inside).length;
 const active=local.filter(a=>a.patch>=0),guards=local.filter(a=>a.job===5);
 const home=workers().length-all.length, stand=partyAtHome(), outgoing=all.length-local.length;
 const nursing=d.landed&&!!d.brood, care=nursing?(working?'Hatch in '+Math.ceil(d.brood/(working*30))+'s':'Brood paused'):d.secured&&workers().length>=30?'At capacity':!d.secured&&d.born>=3?'Three raised':'3 food per worker';
 const first=!d.landed,stock=first?s.nests[0].stock:d.stock;
 const txt=(id,v)=>{if($(id).textContent!==v)$(id).textContent=v};
 txt('storeTag',stock+' food '+(first?'at home':'here'));txt('broodTag',first?(d.site?'Party in transit':'Ready to leave'):care);
 txt('holdTime',frozen?'Resume':'Pause');txt('nestClock',(frozen?'Paused':'Live')+' · '+clock(s.tick));
 $('digTag').hidden=true;
 paintContents({stock},s.tick/30,{...s,ants:first?s.ants.filter(a=>!a.branch):local,rooms:first?2:0,dig:0,founder:first&&!d.site,royal:first&&!d.site?2401:0,brood:first?0:d.brood});
 const ledger=$('branchLedger');
 const btn=(id,label,ok=true,go=false)=>'<button data-act="'+id+'" '+(ok?'':'disabled')+(go?' class="go"':'')+'>'+label+'</button>';
 const red=s.ants.filter(a=>a.side),threat=red.some(a=>D(a,s.nests[0])<360);
 const site=(i)=>{
  const f=s.food[i];
  const rival=s.rivalSite&&rimOf(s.rivalSite)===i;
  if(!f)return btn('look'+i,siteName(i)+'<small>'+(rival?'Red settled · Scout the food':'Unexplored · Show the planter')+'</small>');
  const danger=red.filter(a=>D(a,f)<420||D(a,sitePos(i))<360).length;
  const report=(!f.stock?'Empty · Bring food':f.last===s.tick?f.stock+' loads':f.stock+' seen '+clock(s.tick-f.last)+' ago')+' · '+(danger?danger+' red in sight':f.last===s.tick?'no red in sight':'safety unknown');
  return btn('found'+i,'Settle '+siteName(i)+(rival?' · Red settled here':'')+'<small>'+kinds[f.kind]+' · '+report+'</small>',home>=6&&stand.length>=3,true);
 };
 const danger=d.site&&red.some(a=>D(a,d)<365||all.some(q=>D(q,a)<240));
 const atRisk=threat?'Red near home. ':danger?'Red near '+siteName(d.site)+'. ':'';
 const homeButton=btn('home','Manage home');
 const mapButton=btn('map',d.landed?'See daughter ↑':d.site?'Locate party ↑':'Scout the rim ↑');
 const lead='<div class="row"><strong class="'+(atRisk?'warning':'')+'">'+atRisk+stand.length+' at entrance · '+s.nests[0].stock+' home food</strong>'+homeButton+mapButton+'</div>';
 const recallable=workers().filter(a=>!a.branch&&![7,8,9].includes(a.job)&&!(s.depart&(1<<a.id))).sort((a,b)=>Number(a.load>0)-Number(b.load>0)||D(a,s.nests[0])-D(b,s.nests[0]));
 const nRecall=Math.min(recallable.length,3-stand.length);
 const recall=nRecall>0?btn('muster','Recall '+nRecall+' to entrance'):'';
 let html='';
 if(!d.site){
  html='<h3>Which trail can you defend?</h3><p>Beat Red to three hatches. Three workers carry one food each from the queen’s reserve. That pays for the first hatch. Gather six more on the rim or send food from home.</p><div class="choice">'+site(10)+site(11)+'</div>';
  const picked=stand.slice(0,3), n=picked.filter(a=>a.job===8).length,h=picked.filter(a=>a.job===5).length;
  html+='<p>'+(home<6?'Raise more workers. You need six to split.':stand.length<3?stand.length+' / 3 ready. Return idle workers, guards or nurses to the entrance.':'Sending '+[[3-n-h,'idle worker'],[n,'nurse'],[h,'guard']].filter(([count])=>count).map(([count,role])=>count+' '+role+(count>1?'s':'')).join(' and ')+' leaves '+(stand.length-3)+' at the entrance.')+' Keep three at home by the third hatch.</p>'+recall+lead;
 }else{
  const free=local.filter(a=>a.job===0&&!a.load), spare=free.length+guards.filter(a=>!a.load).length;
  const guardable=free.length+active.filter(a=>!a.load).length;
  const from=free.length?'Free worker':'Guard';
  const worker=btn('send','Send worker + '+Math.min(3,s.nests[0].stock)+' food',home>3&&stand.length>0,true);
  const call=btn('bring','Return one home',!!local.length);
  const available=s.food.flatMap((f,i)=>f?.stock?[i]:[]).sort((a,b)=>D(s.food[a],d)-D(s.food[b],d));
  const target=available[0];
  const nearest=s.food[target], desc=nearest?kinds[nearest.kind]+' · '+Math.round(D(nearest,d)/100)+'s away':'Scout for food';
  html='<h3>'+(d.landed?d.born+(d.secured?' raised here · ':' / 3 raised here · ')+care:all.length?'Protect the founding party':'The party was lost')+'</h3>';
  if(d.landed){
   const food=shortfall(d);
   if(!d.secured&&d.born<3)html+='<p>'+(food?'Deliver '+food+' more food for three hatches.':'All three hatches are funded.')+' '+(working===3?'All three nurses are working.':working?'Move a guard to nursing to speed up the next hatch.':'A nurse must reach the nursery to hatch workers.')+'</p>';
   html+='<div class="row"><strong>'+staff.length+' tending · '+active.length+' hauling · '+guards.length+' guarding · '+free.length+' free</strong>'+btn('nurse',spare?from+' → nurse':'Tend brood',spare>0&&staff.length<3)+btn('free','Free nurse',staff.length>0)+'</div>';
   html+='<div class="row"><strong>'+desc+'</strong>'+btn('haul'+target,spare?from+' → gather':'Send gatherer',spare>0&&!!nearest)+btn('guard',free.length?'Free worker → guard':guardable?'Gatherer → guard':'Guard site',!!guardable)+'</div>';
  }else html+='<p>Each surviving carrier brings its own supplies. The first tends brood, the next gathers if food remains and the third guards. Send help if the route is cut.</p>';
  if(d.secured)html+='<div class="row services">'+btn('lead','Select local guards · '+guards.length,!!guards.length,true)+'<small>R returns them here to heal.</small></div>';
  if(!d.secured&&stand.length<3)html+='<div class="row"><strong class="warning">'+(home<3?'Transfer a worker back or raise one at home.':'Keep 3 at the original entrance. Haulers pass through.')+'</strong>'+recall+'</div>';
  html+='<div class="row services"><strong>'+outgoing+' traveling · '+all.reduce((v,a)=>v+a.load,0)+' food carried</strong>'+worker+call+'</div>'+lead;
 }
 if(s.rivalSite){
  html+='<div class="row"><strong class="warning">'+rivalStatus(s.rivalSite)+'</strong>'+btn('rival','See red nursery ↑')+'</div>';
 }
 // Keep focus on a control through live count and time changes.
 if(councilKey!==html){
  const prev=document.activeElement?.dataset?.act;
  ledger.innerHTML=html;councilKey=html;
  if(prev)ledger.querySelector('[data-act="'+prev+'"]')?.focus({preventScroll:true});
 }
}
$('branchLedger').onclick=e=>{
 const el=e.target.closest('button');if(!el||el.disabled)return;
 const k=el.dataset.act,d=s.outpost;
 if(k==='home')return toggleCouncil();
 if(k==='rival'&&s.rivalSite)return seeSite(s.rivalSite,.85);
 if(k==='map'||k.startsWith('look')){
  const party=daughterCrew().filter(a=>a.job===11);
  const site=k==='map'?d.site:Number(k.slice(4));
  if(!site){leaveNest();showMap();render(1);hud();return}
  return seeSite(party[0]||sitePos(site),party.length ? .85 : .74)
 }
 const local=daughterCrew().filter(a=>a.job!==11);
 const free=local.filter(a=>a.job===0&&!a.load);
 const spare=free[0]||local.find(a=>a.job===5&&!a.load);
 const reserve=partyAtHome();
 const act=(a,job,p=-1,x=0,y=0)=>{
  if(!a)return;
  const m=1<<a.id;
  if([12,13,14].includes(job)){selection&=~m;for(const key in groups)groups[key]&=~m}
  give(m,job,x,y,p,true);
 };
 if(k.startsWith('found')){
  const mask=bits(reserve.slice(0,3));
  give(mask,11,0,0,Number(k.slice(5)),true);
  if(!s.outpost.site)return;
  selection&=~mask;for(const key in groups)groups[key]&=~mask;
  if(!selection&&scout())selection=1;
  leaveNest();showMap();frozen=false;last=performance.now();autosave();render(1);hud();
  tell('Founding party moving · Gold rings mark the three carriers. B to check them.',false,6);
  return;
 }
 if(k==='lead'){
  const guards=local.filter(a=>a.job===5);
  seeSite(d,.86);select(bits(guards));render(1);return;
 }
 if(k==='muster'){
  const available=workers().filter(a=>!a.branch&&![7,8,9].includes(a.job)&&!(s.depart&(1<<a.id))).sort((a,b)=>Number(a.load>0)-Number(b.load>0)||D(a,s.nests[0])-D(b,s.nests[0]));
  give(bits(available.slice(0,Math.max(0,3-reserve.length))),7,455,1200,-1,true);
 }
 if(k==='send')act(reserve[0],12);
 if(k==='bring')act(spare||local.find(a=>a.job!==8)||local[0],13);
 if(k==='nurse')act(spare,14);
 if(k==='free')act(local.find(a=>a.job===8),15);
 if(k.startsWith('haul'))act(spare,2,Number(k.slice(4)));
 if(k==='guard')act(free[0]||local.find(a=>a.patch>=0&&!a.load),5,-1,d.x+90,d.y);
 drawNest(true)
};

(()=>{
const $=id=>document.getElementById(id);
const c=$('game'),ctx=c.getContext('2d'),land=document.createElement('canvas');
land.width=2400;land.height=1520;
const ground=land.getContext('2d');ground.scale(2,2);drawTerrain(ground);
const snapshot=()=>{let ptr=wasm.snapshot();return new Float32Array(wasm.memory.buffer,ptr,130).slice()};
let s=snapshot(),started=false,paused=false,zoom=1,want=1,cx=0,cy=0,cmd=0,tx=-1,ty=-1,acc=0,last=performance.now(),audio;
window.state=()=>s.slice();
function ping(f,d=0){
 if(!audio||!sound)return;
 const a=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime+d;
 a.frequency.value=f;g.gain.setValueAtTime(.001,t);g.gain.exponentialRampToValueAtTime(.04,t+.015);g.gain.exponentialRampToValueAtTime(.001,t+.18);a.connect(g).connect(audio.destination);a.start(t);a.stop(t+.19);
}
let sound=true, speed=1;
$('speed').onclick=()=>{speed=speed===1?2:1;text('speed',speed+'×')};
function time(sec){sec=Math.ceil(sec);return Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0')}
function text(id,value){if($(id).textContent!==String(value))$(id).textContent=value}
function update(){
 const phase=s[3],active=started&&!s[11],carrying=s[19]===2, count=Array.from({length:18},(_,i)=>s[25+i*6]).filter(Boolean).length;
 text('food',s[1]); text('goal',s[2]);text('clock',time(150-s[0]));
 $('progress').style.width=Math.min(100,100*s[1]/s[2])+'%';
 $('alert').hidden=$('status').hidden=!active;
 $('alert').className=['','warn','wet'][phase];
 text('alert',paused?'Paused':phase===0?'☀  Dry patio':(phase===1?'Sprinkler starts in ':'Water clears in ')+Math.ceil(s[4])+'s');
 let msg=carrying?'Carrying food home · '+s[17]+' units':s[19]===3?'Caught in the spray! Retreating to the nest.':s[19]===1?'Your worker is scouting…':!s[7]&&!s[8]?'Click the popsicle or crumbs to start a trail.':!s[7]?'Click the popsicle to open the second trail.':!s[8]?'Click the crumbs to open the sheltered trail.':s[128]===0&&s[129]===0?'Final loads on the way home.':phase===1?'The popsicle trail will flood. Where should the next workers go?':phase===2?'The sprinkler washes away scent on the popsicle trail.':'Direct new departures below or let the colony choose.';
 text('status',paused?'Press Space or Resume to continue.':msg);
 text('detail',count+' out foraging  ·  '+s[10]+' washed back  ·  '+s[128]+' sweet / '+s[129]+' crumbs left');
 text('pause',paused?'Resume':'Pause');text('zoom',want>1?'Zoom out':'Zoom in');
 for(const [id,v] of [['auto',3],['short',1],['long',2]]){$(id).setAttribute('aria-pressed',s[9]===v);$(id).disabled=!active||paused||(v<3&&(!s[v+6]||s[127+v]===0))}
 $('pause').disabled=$('zoom').disabled=!active;
 if(s[11]&&$('cover').hidden){
  $('cover').hidden=false;
  text('tag',s[11]===1?'Food secured':'Picnic cleared');
  text('heading',s[11]===1?(s[0]<60?'Under a minute!':'The colony eats.'):'Time ran out.');
  text('intro',s[1]+' food in '+time(s[0])+'. The water washed back '+s[10]+' food. '+(!s[7]||!s[8]?'Find both sources on the next run. Each holds only 30 food.':'Can you beat this by changing which trail you open first?'));
  text('start','Try again →');ping(600);ping(790,.16);
 }
}
function begin(){
 if(!audio&&window.AudioContext)audio=new AudioContext();
 if(audio)audio.resume();
 wasm.reset();s=snapshot();started=true;paused=false;want=zoom=1;acc=0;tx=ty=-1;cmd=0;
 $('cover').hidden=true;last=performance.now();update();ping(520)
}
$('start').onclick=$('reset').onclick=begin;
$('pause').onclick=()=>{paused=!paused;update()};
$('zoom').onclick=()=>{want=want===1?2.35:1;update()};
$('sound').onclick=()=>{sound=!sound;text('sound',sound?'Mute':'Sound');ping(510)};
for(const [id,v] of [['auto',3],['short',1],['long',2]])$(id).onclick=()=>{cmd=v;ping(400+v*65)};
document.addEventListener('visibilitychange',()=>{if(document.hidden&&started&&!s[11]){paused=true;update()}});
document.addEventListener('keydown',e=>{
 if(e.repeat)return;
 if(e.code==='Space'&&started&&!s[11]){e.preventDefault();$('pause').click()}
 if(e.code==='KeyR')begin();
 if(e.code==='KeyZ')$('zoom').click();
});
c.onpointerdown=e=>{
 if(!started||paused||s[11]||s[19]>=2)return;
 const b=c.getBoundingClientRect();tx=cx+(e.clientX-b.left)*1200/b.width/zoom;ty=cy+(e.clientY-b.top)*760/b.height/zoom;
 if(Math.abs(tx-1000)<92&&Math.abs(ty-195)<24){tx=1010;ty=300}
 if(Math.abs(tx-920)<90&&Math.abs(ty-555)<24){tx=900;ty=630}
 ping(435);
};
function render(){
 const scale=Math.min(2,Math.max(1,window.devicePixelRatio*c.clientWidth/1200));
 const w=Math.round(1200*scale),h=Math.round(760*scale);
 if(c.width!==w||c.height!==h){c.width=w;c.height=h}
 ctx.setTransform(w/1200*zoom,0,0,h/760*zoom,0,0);
 cx=Math.min(1200-1200/zoom,Math.max(0,s[14]-600/zoom));cy=Math.min(760-760/zoom,Math.max(0,s[15]-380/zoom));
 ctx.translate(-cx,-cy);ctx.drawImage(land,0,0,1200,760);
 drawWater(ctx,s,s[0]);drawTrails(ctx,s,s[0],zoom);drawAnts(ctx,s,s[0],zoom);
}
function frame(now){
 let dt=Math.max(0,Math.min(.35,(now-last)/1000));last=now;
 let dirty=false;
 if(started&&!paused&&!s[11]){
  acc+=dt*speed;
  while(acc>=1/30){
    wasm.step(tx,ty,cmd);tx=ty=-1;cmd=0;acc-=1/30;dirty=true
  }
  if(dirty){const prev=s;s=snapshot();if(prev[3]!==1&&s[3]===1){ping(850);ping(510,.15);ping(850,.3)}if((prev[7]!==s[7]||prev[8]!==s[8])){ping(560);ping(750,.12)}update()}
 }
 if(zoom!==want){zoom+=(want-zoom)*Math.min(1,dt*10);if(Math.abs(zoom-want)<.003)zoom=want;dirty=true}
 if(dirty)render();requestAnimationFrame(frame)
}
window.onresize=render;update();render();requestAnimationFrame(frame);
})();

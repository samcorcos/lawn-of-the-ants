// The underground routes illustrate work already assigned in the simulation.
// All positions and poses derive from the same snapshot, including on replay.
function drawNestLife(c, time, s) {
  const { sin, cos, PI } = Math;
  const ease = v => (v = Math.min(1, Math.max(0, v)), v*v*(3-2*v));
  const present = s.ants.filter(a => !a.side && (a.inside ??
    Math.hypot(a.x-s.nests[0].x, a.y-s.nests[0].y) < 145));
  c.save();
  c.lineCap = c.lineJoin = 'round';
  function dot(x,y,w,h,color,angle=0) {
    c.beginPath();
    c.ellipse(x,y,w,h,angle,0,2*PI);
    c.fillStyle=color;
    c.fill();
  }
  function line(x,y,u,v,width,color) {
    c.beginPath(); c.moveTo(x,y); c.lineTo(u,v);
    c.strokeStyle=color; c.lineWidth=width; c.stroke();
  }
  function clod(x,y,r) {
    dot(x+1,y+1.4,r*1.18,r*.84,'#28110788');
    dot(x,y,r,r*.83,'#552e19',-.18);
    dot(x-r*.16,y-r*.21,r*.83,r*.56,'#95633b',-.22);
    dot(x-r*.3,y-r*.45,r*.44,r*.17,'#d59a61',-.27);
  }
  function worker(a,x,y,angle,travel,probe,loaded) {
    const beat=time*4.2+a.id*2.3;
    c.save();
    c.translate(x,y); c.rotate(angle);
    // Keep the cast shadow pointing down the burrow as the worker turns.
    dot(1.8*sin(angle)-2,1.8*cos(angle),15.4,5.4,'#29140973');
    for (const side of [-1,1]) {
      for(let j=0;j<3;j++) {
        // Alternate the leading and trailing legs with the opposite middle
        // leg. Plant for 60% of the stride, then swing back in a short arc.
        const p=((travel/10+a.id*.173+((j===1)===(side>0) ? .5:0))%1+1)%1;
        const lift=ease((p-.6)*2.5), step=3-10*p+10*lift;
        const flex=4*lift*(1-lift);
        const h=3-j*3.6, k=h+(1-j)*3.6+step*.44;
        const v=side*(6.2+j*.54+flex*.6);
        const foot=(1-j)*10.7+step-1.9, f=side*(9.2+sin(j*2)+flex);
        line(h,side*1.2,k,v,1.85,'#29190f');
        line(h,side*1.2-.38,k,v-.38,.54,'#a46b3b');
        line(k,v,foot,f,1.15,'#392114');
        line(foot,f,foot+(j===0?2.9:-3.1),f+side*.93,.72,'#2d1b10');
      }
    }
    function shell(x,y,w,h) {
      const g=c.createRadialGradient(x-w*.27,y-h*.56,0,x,y,h*1.32);
      g.addColorStop(0,'#91816a'); g.addColorStop(.22,'#433a32');
      g.addColorStop(.64,'#151214'); g.addColorStop(1,'#090809');
      dot(x,y,w,h,g); dot(x-w*.34,y-h*.58,w*.2,h*.088,'#fbe8c994',-.4);
    }
    shell(-8.5,0,6.55,4.85);
    line(-10,-3.95,-10,3.95,.38,'#e6b77058');
    shell(-2.6,0,1.65,1.48); shell(.4,0,2.95,2.74); shell(3.7,0,2.85,3.3);
    c.translate(5.7+probe*.55,0);
    c.rotate((.09+.17*probe)*sin(beat));
    shell(4,0,4.52,4.16);
    for(const side of [-1,1]) {
      dot(4.5,side*3.67,1.04,.73,'#0b0909');
      dot(4.18,side*3.54,.4,.23,'#e6d4b9');
      line(7,side*1.85,10,side*.66,1.02,'#331b0e');
      const elbow=10+1.33*sin(beat*1.34+side), reach=side*(6.4+sin(beat+side));
      line(6,side*1.7,elbow,reach,.94,'#301707');
      line(elbow,reach,elbow+6,reach+side*2.26*sin(beat*.84+side),.74,'#331c0d');
    }
    if(loaded) clod(11.6,0,3.8);
    c.restore();
  }

  const diggers=present.filter(a=>a.job===9);
  for(let wing=0;wing<2;wing++) {
    const done=wing<s.rooms;
    const progress=done ? 1 : wing===s.rooms ? Math.min(1,s.dig/600) : 0;
    const crew=wing===s.rooms ? diggers : [];
    if(!progress && !crew.length) continue;
    c.save();
    if(wing) {c.translate(1000,0); c.scale(-1,1);}
    // A narrow gallery from the queen chamber, opening into a vaulted room.
    // Advance the face first and then carve back the roof and floor.
    const face=369-294*progress;
    const center=x=>310+36*ease((388-x)/133)+2.1*sin(.046*x+wing);
    const half=x=>13+25*ease((300-x)/74)*ease((x-face)/40)
      +1.3*sin(x*.093+wing)+.9*sin(x*.27);
    const cut=new Path2D();
    for(let x=394;x>face;x-=3) cut.lineTo(x,center(x)-half(x));
    cut.quadraticCurveTo(face-19,center(face),face,center(face)+half(face));
    for(let x=face;x<=394;x+=3) cut.lineTo(x,center(x)+half(x));
    cut.closePath();
    if(progress>0) {
      c.save(); c.clip(cut);
      const soil=c.createLinearGradient(0,294,0,393);
      soil.addColorStop(0,'#ac683c'); soil.addColorStop(.55,'#985830'); soil.addColorStop(1,'#77432a');
      c.fillStyle=soil; c.fillRect(44,285,350,113);
      let seed=5537+wing;
      const rand=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
      for(let i=0;i<540;i++) {
        const x=51+rand()*345,y=292+rand()*100,r=.3+rand()**4*4;
        dot(x,y,r,.7*r,i%3?'#48281842':'#ffbf783b',rand()-.5);
      }
      // The far end is open where the gallery meets the existing floor.
      c.beginPath();
      for(let x=366;x>face;x-=3) c.lineTo(x,center(x)-half(x));
      c.quadraticCurveTo(face-19,center(face),face,center(face)+half(face));
      for(let x=face;x<=366;x+=3) c.lineTo(x,center(x)+half(x));
      for(let w=23;w>0;w-=2) {
        c.strokeStyle=w>13?'#2c110811':'#17070224'; c.lineWidth=w; c.stroke();
      }
      for(let i=0;i<28;i++) {
        const x=81+rand()*278;
        clod(x,center(x)+half(x)-rand()*5,.7+2.3*rand());
      }
      c.restore();
    }
    crew.forEach((a,i)=>{
      // Stagger the outward empty trips and the return carrying spoil.
      // A fixed cycle prevents elapsed game time from multiplying every
      // change in gallery length into an abrupt jump in foot position.
      const reach=Math.max(0,383-face-14), run=3.3;
      const period=run*2+1.8, u=(time+period*i/crew.length)%period;
      const returning=u>=run+.9, h=returning?u-run-.9:u;
      const walk=Math.min(1,h/run)*reach, distance=returning?reach-walk:walk;
      const turn=ease((h-run-.38)/.52), x=383-distance;
      const spread=crew.length>1 ? (i-(crew.length-1)/2)*Math.min(14,half(x)*.57) : 0;
      const slope=Math.atan2(center(x+1)-center(x-1),2);
      const scraping=progress>0&&!returning&&h>=run&&h<run+.43;
      const y=center(x)+spread;
      worker(a,x+(scraping?sin(time*24):0),y,slope+PI*(progress?(returning?0:1)+turn:1),
             walk+(returning?reach:0),scraping?1:0,progress&&returning&&h<run+.24);
    });
    c.restore();
  }

  // The larva grows about (780,214) in the existing cutaway. Approach its
  // mouth first, then distribute the other nurses along opposite flanks.
  const scale=.62+.38*(1-s.brood/600);
  present.filter(a=>a.job===8).forEach((a,i)=>{
    const u=time*1.76+a.id*2.19;
    c.save(); c.translate(780,214); c.rotate(-.15);
    if(s.brood>0) {
      const stand=ease(.56+.58*cos(u));
      const [x,y,heading]=[[57*scale+16,0,PI],[-9,-22*scale-15,PI*.49],[-22,21*scale+15,-PI*.44]][i%3];
      const back=(i?6:15)*stand;
      worker(a,x-cos(heading)*back,y-sin(heading)*back,heading+.12*sin(u),-back,1-stand,false);
    } else {
      const phase=time*.56+i*2.094;
      worker(a,89*cos(phase),32*sin(phase),Math.atan2(32*cos(phase),-89*sin(phase)),time*35,0,false);
    }
    c.restore();
  });
  c.restore();
}

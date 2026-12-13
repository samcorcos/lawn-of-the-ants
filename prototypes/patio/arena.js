// The patio. All coordinates are in world space. Paint once into a cached layer.
function drawTerrain(ctx) {
  const c = ctx, tau = Math.PI * 2;
  let seed = 8613;
  function rnd() { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }
  const r = (a,b) => a+(b-a)*rnd(), pick = a=>a[Math.floor(rnd()*a.length)];
  const xy = (a,d) => [Math.cos(a)*d, Math.sin(a)*d];
  function local(x,y,angle=0) { c.save(); c.translate(x,y); c.rotate(angle); }
  const pop = ()=>c.restore();
  function gradient(g,colors) {
    colors.forEach((s,i)=>g.addColorStop(i/(colors.length-1),s));
    return g;
  }
  const radial = (x,y,d,...cols)=>gradient(c.createRadialGradient(x,y,0,x,y,d),cols);
  const linear = (x,y,u,v,...cols)=>gradient(c.createLinearGradient(x,y,u,v),cols);
  function fill(f) { c.fillStyle=f;c.fill(); }
  function ink(f,w=1) { c.lineWidth=w;c.strokeStyle=f;c.stroke(); }
  function oval(x,y,w,h,f,a=0) { c.beginPath();c.ellipse(x,y,w,h,a,0,tau);fill(f); }
  const dot=(x,y,d,f)=>oval(x,y,d,d,f);
  function box(x,y,w,h,rr,f){c.beginPath();c.roundRect(x,y,w,h,rr);fill(f);}
  function line(x,y,u,v,f,w) {c.beginPath();c.moveTo(x,y);c.lineTo(u,v);ink(f,w);}
  function shade(amount=1,blur=18,x=8,y=13){
    c.shadowColor='rgba(52,28,12,'+amount+')';c.shadowBlur=blur;c.shadowOffsetX=x;c.shadowOffsetY=y;
  }
  function irregular(x,y,w,h,rough,f,n=12){
    c.beginPath();
    for(let i=0;i<n;i++) {
      const [u,v]=xy(i*tau/n, r(1-rough,1+rough)); c.lineTo(x+w*u,y+h*v);
    }
    c.closePath(); fill(f);
  }
  function leaf(x,y,a,h,w,palette) {
    local(x,y,a);
    const bend = r(-.16,.16)*h;
    const [dark,mid,light]=palette;
    c.beginPath();c.moveTo(0,0);
    c.bezierCurveTo(-w,h*.34,-w+bend,h*.65,bend,h);
    c.bezierCurveTo(w+bend,h*.72,w,h*.28,0,0);
    fill(linear(0,0,bend,h,dark,mid,light));
    ink('#29452255',.65);
    c.beginPath(); c.moveTo(0,0); c.bezierCurveTo(-w,h*.34,-w+bend,h*.65,bend,h);
    c.quadraticCurveTo(bend*.3,h*.58,0,0); fill('#efff9229');
    c.beginPath();c.moveTo(0,0);c.quadraticCurveTo(bend*.3,h*.58,bend,h*.96);
    ink('#eeffab83',Math.min(1.4,w*.048));
    if(w>10)for(let i=1;i<6;i++){
      const t=i*.125, k=bend*(t*.6+t*t*.4);
      for(let side of [-1,1]) {
        c.beginPath();c.moveTo(k,h*t);c.quadraticCurveTo(k+w*side*.24,h*(t+.02),k+w*side*.59*Math.sin((t+.13)*Math.PI),h*(t+.125));
        ink('#feffc442',.7);
      }
    }
    pop();
  }
  const greens = [['#344a1e','#698833','#bdd357'],['#153b2b','#347449','#93bc60'],['#26472a','#477d38','#aed157'],['#3b5523','#779738','#dad85c']];
  c.save(); c.lineJoin='round'; c.lineCap='round';
  c.fillStyle=linear(80,0,550,820,'#f5d096','#eac18a','#d4a674');c.fillRect(0,0,1200,760);
  // Worn, irregular joints between the sandstone pavers.
  function joint(x,y,X,Y){
    const dx=X-x,dy=Y-y, n=Math.ceil(Math.hypot(dx,dy)/11);
    const path = new Path2D();path.moveTo(x,y);
    for(let i=1;i<=n;i++) {
      const u=i/n,d=i===n?0:r(-2.5,2.5);
      path.lineTo(x+dx*u+(dx?0:d),y+dy*u+(dy?0:d));
    }
    for(const [w,col,off] of [[9,'#95683012',0],[4,'#fff3b65e',2],[3,'#814c2739',0],[1,'#74513327',-1]]) {
      local(off,off);c.lineWidth=w;c.strokeStyle=col;c.stroke(path);pop();
    }
  }
  for(let i=0;i<3;i++) {
    const y=126+i*236; joint(-10,y,1210,y);
    for(let x= i%2?340:104;x<1200;x+=456)joint(x,y-236,x,y);
  }
  joint(340,598,340,770); joint(796,598,796,770);
  for(let i=0;i<420;i++){
    const x=r(0,1200),y=r(0,760),d=r(16,118);
    dot(x,y,d,radial(x,y,d,pick(['#a9561d0d','#fffad61e','#ffe79d23','#7f592709']),'#ffe4a500'));
  }
  for(let i=0;i<30000;i++) {
    c.fillStyle=pick(['#ffedc244','#85522b23','#fff5cd45','#8a56261a']);
    c.fillRect(r(0,1200),r(0,760),r(.6,2.4),r(.45,1.35));
  }
  // Filtered shadow over the longer route.
  local(468,668,.13);c.scale(1,.48);
  dot(0,0,500,radial(0,0,500,'#42564170','#45554154','#3a504000'));pop();
  for(let i=0;i<540;i++){
    const x=r(0,1200),y=r(0,760),s=1+Math.pow(rnd(),7)*4;
    oval(x,y+1.1,s,s*.67,'#79452429');
    oval(x,y,s,s*.75,pick(['#b78e67','#e5c093','#cc9d6c','#a3784d','#f2d39e']));
    oval(x-.2*s,y-.4*s,s*.58,s*.22,'#fff3cda8');
  }
  function bloom(x,y,d) {
    local(x,y,r(0,3));shade(.35,3,1,2);
    for(let n=0;n<9;n++){c.rotate(tau/9);oval(0,d*.56,d*.26,d*.56,'#fff7d2');}
    shade(0); dot(0,0,d*.48,linear(-3,-3,4,4,'#ffe673','#df8610'));pop();
  }
  // A soft bank of grasses with a ragged edge and clover rosettes.
  function bank(x,y,a,n,depth) {
    local(x,y,a);
    const width = x=>depth*(.85+.26*Math.sin(x/37)+.32*Math.sin(x/91+2));
    for(let i=0;i<n;i+=13){
      const d=width(i)+25;
      dot(i,0,d,radial(i,0,d,'#38411c','#405422e0','#68532700'));
    }
    for(let tier=0;tier<2;tier++)for(let i=0;i<n;i+=r(1,3)) {
      const k=r(0,width(i)),h=(tier?.62:1)*r(16,44);
      local(i,k*.68);
      if(!tier){shade(.34,5,4,5);}
      leaf(0,0,r(-1.66,1.66),h,r(1.6,6),pick(greens));pop();
    }
    for(let i=12;i<n;i+=r(50,100)){
      const y=width(i)*r(.4,.93);
      for(let j=0;j<6;j++) {
        local(i,y);shade(.45,4,2,2);leaf(0,0,j*1.05,r(14,30),r(6,13),pick(greens));pop();
      }
      if(rnd()<.38)bloom(i+10,y+15,r(5,9));
    }
    pop();
  }
  bank(0,0,0,1200,47);bank(1200,760,Math.PI,1200,38);
  bank(0,760,-Math.PI/2,760,34);bank(1200,0,Math.PI/2,760,36);
  // Nest with sorted pebbles and a deep shaded entrance.
  local(170,430);
  dot(0,3,82,radial(0,0,82,'#6c3717','#9a5626','#b5733660','#b5733600'));
  for(let i=0;i<650;i++){
    const a=r(0,tau),d=18+Math.pow(rnd(),1.7)*54,[x,y]=xy(a,d),s=r(1.1,4.6);
    oval(x+1,y*.79+2,s,s*.81,'#74381f57');
    irregular(x,y*.79,s,s*.78,.2,pick(['#a56732','#865022','#ce8a46','#de9a52','#b26e32','#daa367']),7);
    oval(x-s*.21,y*.79-.36*s,s*.52,s*.24,'#ffe49986');
  }
  oval(0,1,27,20,linear(-14,-13,5,22,'#59331d','#7e471e','#efbd77'));
  oval(0,0,24,17,radial(-5,-7,34,'#180f0d','#312016','#744323'));
  pop();
  // Sprinkler valve.
  local(740,135);
  c.beginPath();c.moveTo(0,0);c.bezierCurveTo(0,-90,120,-49,180,-160);shade(.32,5,4,7);ink('#254d3c',14);shade(0);ink('#47765b',10);ink('#abc087',2);
  shade(.4,7,4,5);dot(0,0,23,'#313936');shade(0);
  dot(0,-2,22,linear(-16,-19,9,16,'#a0ae99','#455857','#2b3532'));
  for(let i=0;i<20;i++){ c.rotate(tau/20);line(0,16,0,20,'#1c252586',2);}
  dot(0,0,15,'#1e2829');dot(0,0,12,linear(-5,-8,6,9,'#f4d978','#9e642c'));
  dot(0,0,6,'#27312d');box(-8,5,16,9,3,'#273a39');box(-6,9,12,3,1,'#8dbccd');pop();
  // Fruit ice, a glossy melt pool and a few displaced drops.
  local(1010,300,-.52);
  for(let i=0;i<15;i++){
    const [x,y]=xy(r(0,tau),r(46,79)),d=r(1.3,5.8);
    dot(x,y,d,'#a62c2ca8');dot(x-1,y-1,d*.49,'#ffad899f');
  }
  irregular(0,4,58,72,.14,radial(0,0,74,'#a31b1a','#de2c26dc','#eb4e31a8'),45);ink('#b7271c80',1.4);
  shade(.34,9,4,6);box(-10,12,20,99,10,linear(-10,0,10,0,'#f8dd99','#e0a865','#be7742'));shade(0);
  for(let i=0;i<12;i++){const x=r(-8,8);line(x,r(36,77),x,r(77,102),'#80421b42',.7);}
  shade(.54,9,5,7);box(-36,-72,72,126,[31,31,13,13],'#9f191f');shade(0);
  box(-39,-76,72,123,[31,31,13,13],linear(-42,-42,33,42,'#ff8467','#fa3e40','#cf1129','#a61022'));
  ink('#ffac7eaa',1.2);
  for(let x of [-19,3])box(x,-52,11,85,7,linear(x,0,x+11,0,'#a30c254d','#bb14236b','#ff867492'));
  for(let i=0;i<130;i++)dot(r(-34,25),r(-53,40),r(.36,1.5),'#ffd3a747');
  c.beginPath();c.moveTo(-33,-36);c.quadraticCurveTo(-34,-69,-9,-70);ink('#ffe7b499',4);
  oval(-43,27,3,12,'#ffcf9999',-.17);oval(46,-11,2,5,'#ffdeb4bc');pop();
  // Crumbs of a biscuit with toasted edges and a few chocolate chips.
  local(900,630);
  for(let i=0;i<85;i++){
    const [x,y]=xy(r(0,tau),r(11,65)),d=r(1,4.2);
    irregular(x+1,y+2,d,d,.27,'#82522b85',7);
    irregular(x,y,d,d,.27,pick(['#e79934','#ffe2a1','#ca782d','#f7bc4e']),7);
  }
  for(let [x,y,s] of [[-32,-18,13],[29,16,16],[-27,29,10],[8,-11,27]]){
    shade(.48,6,3,4);irregular(x,y,s,s*.85,.2,linear(x-s,y-s,x+s,y+s,'#ffe68e','#f9b945','#b35d1c'));shade(0);ink('#ad6227',1.3);
    for(let n=0;n<29;n++){
      const [u,v]=xy(r(0,tau),r(0,s*.7));dot(x+u,y+v,r(.55,2),pick(['#ffe7a4','#c9771b','#ffdb75']));
    }
    irregular(x-s*.38,y,s*.16,s*.16,.21,'#79411d',7);
    irregular(x+s*.29,y-s*.34,s*.13,s*.13,.21,'#5b361e',7);
  }pop();
  // A terracotta pot, lit from the upper left. Keep the crown inside
  // the collision radius so a worker can always be seen skirting the edge.
  local(570,440);
  shade(.47,29,24,38);dot(0,0,124,'#6a3821');shade(0);
  dot(0,5,132,linear(-95,-95,68,95,'#db8754','#a04b2a','#77301b'));
  dot(0,0,132,linear(-90,-90,91,91,'#ffcca0','#da7042','#993720'));
  dot(0,0,128,linear(-90,-90,91,91,'#ffc08a','#dc7642','#c7582d'));
  dot(0,0,109,linear(-70,-70,90,90,'#732819','#ad4625','#ffaf77'));
  dot(0,0,102,radial(14,8,111,'#6b4428','#50301e','#331e18'));
  for(let i=0;i<2400;i++){
    const d=Math.sqrt(rnd())*130,[x,y]=xy(r(0,tau),d);
    const s=d>102?r(.3,1.65):r(.7,3.7);
    oval(x,y,s,s*.65,d>102?pick(['#87291765','#ffe1a95e','#97301766']):pick(['#b07b4c77','#180e0c88','#86502c87','#ffdd9940']),r(0,3));
  }
  for(let i of [.36,1.25,2.22,4.45,5.1]){
    local(0,0,i);c.beginPath();c.moveTo(-6,131);c.lineTo(1,122);c.lineTo(9,127);c.lineTo(15,131);fill('#88351c');ink('#ffbd8266',1);pop();
  }
  for(let j=0;j<3;j++) {
    for(let i=0;i<9;i++) {
      const a=(i+.37*j)*tau/9+r(-.16,.16);
      local(-6,-4,a);shade(.48,10,6,8);
      leaf(0,0,0,r(90,122)-j*30,r(21,35)-j*5,pick(greens));pop();
    }
  }
  bloom(-7,-5,16);bloom(23,-36,10);bloom(-37,21,11);
  pop();
  c.restore();
}

// Dealate garden queen. Light enters from the upper left. The feet stay planted.
function drawQueen(ctx, t) {
  ctx.save();
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.setLineDash([]);
  const { sin, cos, PI } = Math;
  const oval = (x, y, w, h, fill, tilt = 0) => {
    ctx.beginPath();
    ctx.ellipse(x, y, w, h, tilt, 0, 2 * PI);
    ctx.fillStyle = fill;
    ctx.fill();
  };
  function line(path, color, width) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke(typeof path === 'string' ? new Path2D(path) : path);
  }
  function glow(x, y, w, h, color, tilt = 0) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    ctx.scale(w, h);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, color);
    g.addColorStop(1, color.slice(0, 7) + '00');
    oval(0, 0, 1, 1, g);
    ctx.restore();
  }
  function plate(d, x, y, r) {
    const p = new Path2D(d), g = ctx.createRadialGradient(x, y, 0, x, y, r);
    ['#615b50','#363436','#1c1a1c','#090809','#342019'].forEach((c,i) =>
      g.addColorStop([0,.22,.54,.85,1][i], c));
    ctx.fillStyle = g;
    ctx.fill(p);
    line(p, '#120d0b', .8);
    return p;
  }
  // Narrow at each joint, broad through the middle of the femur and tibia.
  function link(x, y, u, v, radius, arch) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(v-y, u-x));
    const l = Math.hypot(u-x, v-y);
    ctx.scale(l, radius);
    const shape = new Path2D(`M0 -.36 Q.48 ${arch-1.95} 1 -.52 L1 .52 Q.48 ${arch+1.93} 0 .36Z`);
    const g = ctx.createLinearGradient(0,-1,0,1);
    ['#211410','#826047','#432418','#150e0d'].forEach((c,i) => g.addColorStop(i/3,c));
    ctx.fillStyle = g;
    ctx.fill(shape);
    ctx.restore();
    oval(u, v, radius*.68, radius*.57, '#2b160f');
    oval(u-.2, v-.3, radius*.33, radius*.22, '#c8935788');
  }
  glow(16, 6, 86, 26, '#0b0302ef');
  glow(49, 8, 48, 26, '#090302dc');
  glow(-32, 7, 42, 19, '#0b0302cc');
  for (const s of [-1, 1]) {
    const leg = (x,y,a,b,c,d,e,f,h,j) => {
      const points = [[x,y*s],[a,b*s],[c,d*s],[e,f*s],[h,j*s]];
      const shadow = new Path2D();
      points.forEach(([u,v],i) => shadow.lineTo(u+4-i,v+5-1.25*i));
      line(shadow, '#09030370', 2.3);
      for (let i=0; i<4; i++) link(...points[i], ...points[i+1], [3.1,2.2,1.38,.64][i], s*(i%2 ? .52 : -.36));
      line(`M${h} ${j*s} l${h>0?2:-2} ${s} l${h>0?1:-1} ${-s}`, '#26150e', .85);
    };
    leg(-30,8,-38,15,-35+s*2,29,-51,32,-61+s*3,35);
    leg(-19,11,-17,18,-3,28,-9+s*2,39,-19,44-s);
    leg(-7,8,4,15,28,26+s,52,30,70+s*4,36);
  }
  ctx.save();
  ctx.translate(0, .4*sin(t*1.8));
  plate('M-11 -5 Q2 -2 6 -8 Q12 -8 16 -3 L16 6 Q7 9 2 5 L-11 6Z',6,-5,13);
  const rear = plate('M10 0 C10 -20 32 -26 53 -23 C71 -21 81 -11 86 2 C82 12 70 20 55 23 C28 28 11 18 10 0Z',32,-11,40);
  ctx.clip(rear);
  glow(42, -12, 32, 8, '#8a9ca477', -.18);
  glow(65, 14, 21, 5, '#b36e413c', -.38);
  for (const [x, bow] of [[31,11],[48,11],[62,8],[74,5]]) {
    const seam = `M${x} -25 q${-bow} 22 2 52`;
    line(seam, '#07040398', 1.3);
    ctx.save();
    ctx.translate(.95,0);
    line(seam, '#c8894760', .69);
    ctx.restore();
  }
  for (let i=0; i<145; i++) {
    const x = 12 + 73*(i*.618034%1), y = 23*sin(i*2.92);
    line(`M${x} ${y}l${1.1+cos(i)*.43} ${y/23}`, '#e7cd983a', .29);
  }
  glow(26,-11,13,4,'#fff3d6a4',-.47);
  oval(22,-10,3.3,.76,'#fff8dcba',-.62);
  ctx.restore();
  // Arched flight-muscle case, scutellum and a small near-side wing scar.
  plate('M-42 1 Q-40 -12 -31 -14 Q-20 -20 -6 -13 Q6 -8 4 3 Q3 15 -10 15 Q-36 21 -42 1Z',-26,-7,27);
  plate('M-37 -4 C-37 -17 -15 -20 -9 -10 Q-4 2 -14 8 C-27 13 -36 5 -37 -4Z',-26,-10,23);
  line('M-10 -10 Q-2 -3 -12 9 Q-6 10 -2 6','#977c5c60',.62);
  oval(-19,12,4.5,1.38,'#050405',-.21);
  line('M-23 12 Q-19 9 -15 11','#a5845d',.95);
  glow(-28,-10,9,3,'#fff0ceaf',-.42);
  oval(-30,-10,2.8,.6,'#fffcebca',-.56);
  ctx.translate(-40,1);
  ctx.rotate(.054*sin(1.67*t)+.029*sin(3.1*t));
  for (const s of [-1,1]) {
    line(`M-22 ${s*5} Q-33 ${s*6} -33 ${s*1.3}`,'#170f0b',3);
    line(`M-22 ${s*5} Q-31 ${s*5} -33 ${s*1.3}`,'#784a27',1);
  }
  plate('M-26 -6 Q-24 -13 -10 -12 Q3 -13 2 1 Q3 14 -12 14 Q-24 14 -27 7 Q-30 1 -26 -6Z',-17,-6,21);
  glow(-17,-6,7,3,'#b6c6ca80',-.45);
  for (let i=0; i<31; i++) {
    const x = -23 + 17*(i*.618034%1), y = 8*sin(i*7.97+.66*cos(i*1.9));
    line(`M${x} ${y} l1.2 ${y*.1}`, '#dcc8a42e', .24);
  }
  for (const s of [-1,1]) {
    oval(-12,s*11,3.35,2,'#080709',.14*s);
    oval(-13,s*11-.6,1.1,.55,'#bfced4aa');
    const phase = t*(s>0?2.4:2.9)+s;
    const x = -34+2.6*sin(phase), y = s*(22+2*cos(phase));
    oval(-22,s*4,1.9,1.25,'#0c0806',s*.73);
    link(-22,s*4,x,y,1.05,s*.9);
    const sweep = s*(7+6*sin(phase-.54)+2*sin(phase*2.3));
    const feeler = `M${x} ${y} q-12 ${s*6} -23 ${sweep}`;
    line(feeler,'#25150f',1.65);
    ctx.setLineDash([1.55,.56]);
    line(feeler,'#c89153ae',.77);
    ctx.setLineDash([]);
    oval(x-23,y+sweep,1.6,.86,'#442117',Math.atan2(s*6-sweep,11));
  }
  ctx.restore();
}

// The first winged daughter shares the queen's body and local coordinates.
// Long forewings overlap shorter hindwings. The two hinges flex together.
function drawDaughter(ctx, t, flight=0) {
  const fore = new Path2D('M0 0 C20 -9 54 -17 90 -20 C121 -23 138 -14 137 -2 C136 9 116 15 92 14 C53 13 30 6 0 1Z');
  const hind = new Path2D('M0 0 C29 -6 63 -10 89 -9 C110 -8 112 5 95 13 C70 24 36 11 0 2Z');
  const leading = new Path2D('M1 0 C31 -9 55 -16 86 -18 Q96 -19 105 -19');
  const stigma = new Path2D('M73 -17 Q83 -20 93 -19 L84 -15Z');
  const veins = new Path2D(
    'M1 0 L43 -3 L54 -11 M43 -3 L63 -5 L74 -12 L84 -15 Q102 -8 122 -17' +
    ' M63 -5 L68 2 L89 -1 L98 -10 M68 2 L53 6 L39 0 L43 -3' +
    ' M2 1 L39 0 M53 6 L56 10 M89 -1 Q97 4 112 9 M74 -12 L73 -17');
  const lower = new Path2D('M0 1 Q28 -2 55 -6 L69 -8 M42 -4 L54 4 L89 1 M54 4 L46 10 M3 1 L46 10 L61 15');
  const sin = Math.sin;
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.setLineDash([]);
  function stroke(path, color, width) {
    ctx.lineWidth = width; ctx.strokeStyle = color; ctx.stroke(path);
  }
  function wing(side, front, shadow) {
    const phase = t * 1.46 + side * .064 - (front ? 0 : .14);
    const open = (.5 + .5 * sin(phase)) ** 4;
    const lift = sin(phase * 3 + side * .4);
    const shape = front ? fore : hind;
    ctx.save();
    if (shadow) ctx.translate(3, 5 + 2 * open);
    ctx.scale(1, side);
    ctx.translate(front ? -22 : -11, front ? -11 : -9);
    ctx.rotate(-(front ? .216 + .153 * open : .087 + .092 * open) - .012 * lift);
    if(flight>0){
      ctx.rotate(-Math.min(1,flight*4)*((front?1.03:.58)+.34*Math.cos(t*51)));
      ctx.globalAlpha*=.9;
    }
    ctx.scale(1, .95 + .047 * lift);
    if (shadow) {
      ctx.fillStyle = '#25100328';
      ctx.fill(shape);
      ctx.restore();
      return;
    }

    const hue = ctx.createLinearGradient(24, 11, 127, -21 + lift * 9);
    ['#bb834155','#eed7a479','#aedbd66b','#e5cced5b','#ffecad8a','#d7ecda69']
      .forEach((color,i) => hue.addColorStop(i/5,color));
    ctx.fillStyle = hue; ctx.fill(shape);
    stroke(shape, '#442914bd', .97);
    ctx.clip(shape);
    const track = front ? veins : lower;
    stroke(track, '#4c3219ae', 1.06);
    ctx.save();
    ctx.translate(0, -.56);
    stroke(track, '#fff3c39c', .56);
    ctx.restore();
    if (front) {
      stroke(leading, '#633d18d9', 1.84);
      ctx.fillStyle = '#643c1de8'; ctx.fill(stigma);
      stroke(stigma, '#44260ffc', .51);
    }
    // A sliver of skylight travels over the transparent membrane.
    const x = (front ? 96 : 70) - 32*open + 7*lift;
    const glint = ctx.createLinearGradient(x-17, 12, x+16, -1);
    glint.addColorStop(0,'#fffde000');
    glint.addColorStop(.51,side>0 ? '#fffdea8a' : '#ffffe65f');
    glint.addColorStop(.64,'#c8faff59');
    glint.addColorStop(1,'#d4ffff00');
    ctx.fillStyle = glint; ctx.fill(shape);
    stroke(shape, '#fff6cba8', 1.42);
    ctx.restore();
  }
  for (const shadow of [true,false]) {
    if (!shadow) drawQueen(ctx,t);
    for (const side of [1,-1]) {
      wing(side,false,shadow);
      wing(side,true,shadow);
    }
  }
  ctx.restore();
}

// A short flight illustrates the move to a scouted site. It grants no
// vision. The entrance appears only after a provision carrier arrives.
function showFlight(ctx,pic,zoom,t){
  const d=pic.outpost;
  if(!d.site||d.landed||!pic.ants.some(a=>!a.side&&a.branch&&a.job===11))return;
  const origin=pic.nests[0];
  const u=clamp((pic.tick-d.started)/340,0,1);
  const k=u*u*(3-2*u);
  const arc=Math.sin(Math.PI*u);
  const height=arc*68;
  const x=origin.x+(d.x-origin.x)*k;
  const y=origin.y+(d.y-origin.y)*k-arc*83;
  const angle=Math.atan2(d.y-origin.y-170*Math.cos(Math.PI*u),d.x-origin.x)+Math.PI;
  ctx.save();
  ctx.translate(x-10-height*.45,y+12+height*.38);ctx.rotate(angle);
  ctx.globalAlpha=.36-.21*arc;
  ctx.fillStyle='#2e1606';ctx.beginPath();ctx.ellipse(0,0,37+arc*6,10+arc*9,0,0,Math.PI*2);ctx.fill();
  ctx.restore();
  ctx.save();ctx.translate(x,y-height*.5);ctx.rotate(angle);
  const magnify=.42+.11*arc;
  ctx.scale(magnify,magnify);drawDaughter(ctx,t,arc);
  ctx.restore();
}

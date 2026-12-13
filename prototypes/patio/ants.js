// Draw in world coordinates. Segment sprites share a sheet of light directions.
function drawAnts(ctx, s, t, zoom) {
  const tau = 2 * Math.PI;
  const sprites = drawAnts.sprites ||= [];
  const sprite = (angle) => {
    const bin = (Math.round(angle * 16 / tau) % 16 + 16) % 16;
    if (sprites[bin]) return sprites[bin];
    const image = document.createElement("canvas");
    image.width = 140;
    image.height = 70;
    const g = image.getContext("2d");
    g.setTransform(5, 0, 0, 5, 70, 35);
    const light = -2.32 - bin * tau / 16;
    const lx = Math.cos(light), ly = Math.sin(light);
    function shell(x, y, rx, ry, gloss) {
      g.save();
      g.translate(x, y);
      g.scale(rx, ry);
      const shine = g.createRadialGradient(.41*lx, .41*ly, 0, 0, 0, 1);
      shine.addColorStop(0, gloss);
      shine.addColorStop(.19, "#684435");
      shine.addColorStop(.44, "#311b17");
      shine.addColorStop(.75, "#160f10");
      shine.addColorStop(.94, "#09080a");
      shine.addColorStop(1, "#492720");
      g.fillStyle = shine;
      g.beginPath();
      g.arc(0, 0, 1, 0, tau);
      g.fill();
      g.restore();
    }
    shell(-7.2, 0, 5.9, 4.25, "#eed8ad");
    // Curved overlaps of the abdominal plates.
    for (let k = 0; k < 3; ++k) {
      const x = -10.6 + 2.65*k;
      const h = k === 0 ? 3.15 : 3.97;
      g.lineWidth = .48;
      g.strokeStyle = "#0e0607ab";
      g.beginPath(); g.moveTo(x+.85, -h);
      g.quadraticCurveTo(x-1.5, 0, x+.85, h); g.stroke();
      g.strokeStyle = "#e9ba814a";
      g.translate(.44, 0); g.stroke(); g.translate(-.44, 0);
    }
    shell(-1.65, 0, 1.62, 1.62, "#b98461");
    shell(.45, 0, 2.05, 2.3, "#cea176");
    shell(3.4, 0, 2.8, 2.96, "#e4bb91");
    shell(9.15, 0, 3.98, 3.79, "#e4d1ae");
    for (const side of [-1, 1]) {
      shell(9.55, side*3.04, 1.2, .85, "#fffff2");
    }
    sprites[bin] = image;
    return image;
  };

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (let i = 18; i >= 0; --i) {
    const off = 14 + i * 6;
    const x = s[off], y = s[off+1], a = s[off+2], load = s[off+3], state = s[off+5];
    if (!Number.isFinite(x+y+a)) continue;
    const phase = t * (state === 3 ? 41 : 30) + i * 2.37;
    const stride = state === 0 ? .07 : 1;
    ctx.save();
    ctx.translate(x,y);
    if (!i) {
      ctx.beginPath();
      ctx.arc(0, 0, 18.5, 0, tau);
      ctx.strokeStyle = "#063434da";
      ctx.lineWidth = 4.1;
      ctx.stroke();
      ctx.save();
      ctx.shadowColor = "#00ffee";
      ctx.shadowBlur = 7;
      ctx.strokeStyle = "#56fff1";
      ctx.lineWidth = 1.9 + .29 * Math.sin(t*4);
      ctx.stroke();
      ctx.restore();
    }

    // Cast shadows remain downstage regardless of heading.
    ctx.save();
    ctx.translate(1.3,2.15);
    ctx.rotate(a);
    ctx.fillStyle = "rgba(34,13,9,.24)";
    ctx.beginPath(); ctx.ellipse(0,0,13.1,4.65,0,0,tau); ctx.fill();
    ctx.fillStyle = "rgba(19,6,4,.31)";
    ctx.beginPath(); ctx.ellipse(-.6,-.45,12.7,3.78,0,0,tau); ctx.fill();
    ctx.restore();
    ctx.rotate(a);
    const legs = new Path2D();
    for (const side of [-1,1]) {
      for (let k = -1; k <= 1; ++k) {
        // The two alternating tripods each include the opposite middle leg.
        const polarity = side * (k === 0 ? -1 : 1);
        const push = polarity * Math.sin(phase) * stride;
        const lift = Math.max(0, polarity * Math.cos(phase)) * stride;
        const rootX = 1.82 + k * 2.04;
        const toeX = 1.25 + k * (k < 0 ? 11 : 9) + push*2.58;
        const toeY = side * ((k ? 9.2 : 10.95) - lift*1.8);
        legs.moveTo(rootX,side);
        legs.lineTo(rootX + k*2.53 + 1.32 + push*.97, side*(5.78-lift*.6));
        legs.lineTo(toeX-k*1.18, toeY-side*1.15);
        legs.lineTo(toeX, toeY);
      }
    }
    ctx.save();
    ctx.translate(.75*Math.cos(a)+1.28*Math.sin(a), 1.28*Math.cos(a)-.75*Math.sin(a));
    ctx.strokeStyle = "#33180d50";
    ctx.lineWidth = 1.32;
    ctx.stroke(legs);
    ctx.restore();
    ctx.strokeStyle = "#1a1010";
    ctx.lineWidth = 1.19;
    ctx.stroke(legs);
    ctx.lineWidth = .37;
    ctx.strokeStyle = "#805031";
    ctx.stroke(legs);
    ctx.rotate(.027 * stride * Math.sin(phase));
    for (const side of [-1,1]) {
      const scan = Math.sin(t*7.1 + i*4 + side*1.67);
      ctx.strokeStyle = "#2b160f";
      ctx.lineWidth = .8;
      ctx.beginPath(); ctx.moveTo(10, side*1.45);
      ctx.lineTo(13.65+scan,side*(5.65+scan));
      ctx.quadraticCurveTo(15.4,side*(7.3+scan),18.35,side*(6+scan*2));
      ctx.stroke();
      ctx.lineWidth = 1.03;
      ctx.beginPath(); ctx.moveTo(11,side*2.04);
      ctx.quadraticCurveTo(14.75,side*2.27,14.35,side*.61); ctx.stroke();
    }
    ctx.drawImage(sprite(a),-14,-7,28,14);
    if (load > 0) {
      const r = load > 1 ? 4.62 : 3.4;
      ctx.translate(13.1 + r*.7, .3 * stride * Math.sin(phase));
      ctx.rotate(-a);
      ctx.fillStyle = "#71340069";
      ctx.beginPath(); ctx.ellipse(.6, 2.2, r, r*.87, 0, 0, tau); ctx.fill();
      const gold = ctx.createRadialGradient(-r*.31, -r*.36, 0, 0, 0, r);
      gold.addColorStop(0,"#ffffcd"); gold.addColorStop(.35,"#ffd644f2");
      gold.addColorStop(.71,"#ed8106dc"); gold.addColorStop(.89,"#a74400ec");
      gold.addColorStop(1,"#fff18b");
      ctx.fillStyle = gold;
      ctx.beginPath(); ctx.arc(0,0,r,0,tau); ctx.fill();
      ctx.fillStyle = "#ffffffed";
      ctx.beginPath(); ctx.ellipse(-r*.4,-r*.45,r*.27,r*.15,-.63,0,tau); ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();
}

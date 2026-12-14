// Static cutaway. Cut the roof, chambers and passages from a single sheet
// of loam so that their edges and cast shadows join without seams.
function paintSoil(ctx) {
  let seed = 12187;
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const between = (a, b) => a + rnd() * (b - a);
  const sheet = document.createElement('canvas');
  sheet.width = 1800;
  sheet.height = 720;
  const dirt = sheet.getContext('2d');
  dirt.scale(1.8, 1.8);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, 1000, 400);
  ctx.clip();
  function gradient(g, y, h, ...colors) {
    const ramp = g.createLinearGradient(0, y, 0, y + h);
    colors.forEach((c, i) => ramp.addColorStop(i / (colors.length - 1), c));
    return ramp;
  }
  function strata(g, fill, amount) {
    g.fillStyle = fill;
    g.fillRect(0, 0, 1000, 400);
    for (const [size, count] of [[29, 1100], [5, 4900], [1.4, 23000]]) {
      for (let j = 0; j < count; j++) {
        g.globalAlpha = between(.03, .32) * amount / size ** .38;
        g.fillStyle = rnd() < .5 ? '#f6b87e' : '#140b08';
        g.beginPath();
        const r = size * between(.32, 1.45);
        g.ellipse(rnd() * 1000, rnd() * 400, r, r * between(.33, .92), between(-.64, .64), 0, 6.284);
        g.fill();
      }
    }
    g.globalAlpha = 1;
  }
  strata(ctx, gradient(ctx, 0, 400, '#ffe5a5', '#be793d', '#bd7946', '#a9663a', '#7c482a'), .7);
  strata(dirt, gradient(dirt, 22, 378, '#72472d', '#502b19', '#432416', '#351e15', '#241611'), 1.2);
  for (let i = 0; i < 840; i++) {
    const x = rnd() * 1000, y = between(30, 400), r = 1 + 10 * rnd() ** 7;
    dirt.beginPath();
    for (let j = 0; j < 8; j++) {
      const a = j * Math.PI / 4, w = r * between(.63, 1.12);
      dirt.lineTo(x + w * Math.cos(a), y + .73 * w * Math.sin(a));
    }
    dirt.closePath();
    dirt.lineWidth = r * .45;
    dirt.strokeStyle = '#180f0b61';
    dirt.stroke();
    dirt.fillStyle = gradient(dirt, y - r, 1.7 * r, rnd() < .22 ? '#b9986f' : '#785234', '#553b2d', '#281712');
    dirt.fill();
  }
  function root(x, y, a, w) {
    for (let i = 0; i < 18; i++) {
      a = a * .89 + between(-.45, .45);
      const u = x + Math.sin(a) * w * 4, v = y + Math.cos(a) * w * 4;
      dirt.beginPath();
      dirt.moveTo(x, y);
      dirt.lineTo(u, v);
      dirt.lineWidth = w * (1 - i / 19);
      dirt.strokeStyle = '#e3ab6977';
      dirt.stroke();
      if (w > 1 && rnd() < .18) root(u, v, a + (rnd() < .5 ? 1 : -1), w * .44);
      x = u; y = v;
    }
  }
  dirt.lineCap = 'round';
  for (let i = 0; i < 30; i++) root(rnd() * 1000, 27, between(-.6,.6), between(.65, 2.4));

  // Undercut the ceiling and vary the width of the packed earth paths.
  dirt.globalCompositeOperation = 'destination-out';
  dirt.fillStyle = dirt.strokeStyle = '#000';
  for (const [x, y, w, h] of [[216,216,152,70], [780,213,160,75], [500,295,140,66]]) {
    dirt.beginPath();
    for (let j = 0; j < 100; j++) {
      const a = j * Math.PI / 50;
      const stretch = 1 + .05 * Math.sin(3*a+x) + .033 * Math.cos(7*a+y) + between(-.013,.013);
      dirt.lineTo(x + w * Math.cos(a) * stretch, y + h * Math.sin(a) * stretch);
    }
    dirt.fill();
  }
  for (const [w, route] of [
    [29,'M500 18 C490 72 518 114 500 148'],
    [34,'M235 208 C301 130 389 189 446 154 Q495 123 548 155 C623 200 638 110 757 202'],
    [27,'M500 137 C483 182 516 188 498 275'],
    [32,'M253 234 C325 228 319 294 446 288 M573 308 C686 300 666 226 753 240']
  ]) {
    dirt.lineWidth = w;
    dirt.stroke(new Path2D(route));
  }
  dirt.beginPath();
  dirt.moveTo(0, 0);
  for (let x = 0; x <= 1000; x += 4) {
    dirt.lineTo(x, 30 + 2 * Math.sin(x * .048) + between(-1.8, 1.8));
  }
  dirt.lineTo(1000, 0);
  dirt.fill();
  ctx.fillStyle = gradient(ctx, 0, 40, '#b2bc69', '#fee4a6');
  ctx.fillRect(0, 0, 1000, 34);
  const shaft = ctx.createRadialGradient(500, 36, 2, 500, 36, 108);
  shaft.addColorStop(0, '#fff4aaeb');
  shaft.addColorStop(1, '#ffd07200');
  ctx.fillStyle = shaft;
  ctx.fillRect(390, 20, 220, 130);
  ctx.save();
  const scale = Math.abs(ctx.getTransform().a);
  ctx.shadowColor = '#1b0905e6';
  ctx.shadowBlur = 14 * scale;
  ctx.shadowOffsetY = 7 * scale;
  ctx.drawImage(sheet, 0, 0, 1000, 400);
  ctx.shadowBlur = 4 * scale;
  ctx.shadowOffsetY = 2 * scale;
  ctx.drawImage(sheet, 0, 0, 1000, 400);
  ctx.restore();
  for (let i = 0; i < 1130; i++) {
    const x = rnd() * 1000;
    if (Math.abs(x-500) < 18) continue;
    const y = 32 + 2 * Math.sin(x*.048), h = between(4, 39), u = x + between(-17, 19);
    ctx.fillStyle = gradient(ctx, y-h, h, rnd() < .5 ? '#c7c84a' : '#859c37', '#3c4319');
    ctx.beginPath();
    ctx.moveTo(x-1.5, y);
    ctx.quadraticCurveTo(x, y-h*.7, u, y-h);
    ctx.quadraticCurveTo(x+4, y-h*.64, x+1, y);
    ctx.fill();
  }
  ctx.restore();
}

function drawTrails(ctx, s, t, zoom = 1) {
  ctx.save();
  const scale = 1 / Math.pow(zoom, 0.8);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  function path(upper, strength) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(170, 430);
    if (upper) {
      ctx.lineTo(500, 265);
      ctx.quadraticCurveTo(540, 245, 585, 250.3);
      ctx.lineTo(1010, 300);
    } else {
      ctx.lineTo(465, 606);
      ctx.quadraticCurveTo(505, 630, 550, 630);
      ctx.lineTo(900, 630);
    }

    // The soft band lingers as the stronger moving marks fade away.
    const power = Math.max(0, Math.min(1, strength));
    const tint = upper ? '#ffb078' : '#44efd6';
    const light = upper ? '#fff7e6' : '#c7fff2';
    ctx.strokeStyle = tint;
    ctx.lineWidth = (9 + 5 * power) * scale;
    ctx.globalAlpha = 0.09 + power * 0.22;
    ctx.stroke();

    ctx.setLineDash([6 * scale, 13 * scale]);
    ctx.lineDashOffset = -((t * 24) % (19 * scale));
    ctx.strokeStyle = upper ? '#8e3e18' : '#185e51';
    ctx.lineWidth = 5 * scale;
    ctx.globalAlpha = 0.23 + 0.44 * power;
    ctx.stroke();
    ctx.strokeStyle = light;
    ctx.lineWidth = 2.8 * scale;
    ctx.globalAlpha = 0.38 + 0.58 * power;
    ctx.stroke();
    ctx.restore();
  }

  function label(x, y, title, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.font = '700 17px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const w = Math.ceil(ctx.measureText(title).width) + 43;
    ctx.fillStyle = 'rgba(23,32,29,0.92)';
    ctx.shadowColor = 'rgba(32,18,4,0.3)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 3;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -17, w, 34, 10);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.19)';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(-w / 2 + 15, 0, 4.2, 0, 2 * Math.PI);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.fillStyle = '#fffdf7';
    ctx.fillText(title, -w / 2 + 28, 0.8);
    ctx.restore();
  }

  if (s[7]) path(true, s[5]);
  if (s[8]) path(false, s[6]);
  label(170, 354, 'Nest', '#ffe5a4');
  label(1000, 195, 'Popsicle  +2', '#ff9377');
  label(920, 555, 'Crumbs  +1', '#6ef3d2');

  if (s[12] >= 0 && s[13] >= 0) {
    ctx.translate(s[12], s[13]);
    ctx.scale(scale, scale);
    const pulse = (t * 1.35) % 1;
    ctx.beginPath();
    ctx.ellipse(0, 0, 7 + pulse * 11, 4 + pulse * 6, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,236,' + (1 - pulse) + ')';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.strokeStyle = '#203833';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -29);
    ctx.stroke();
    ctx.strokeStyle = '#fffef1';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -29);
    ctx.lineTo(19, -22 + 1.2 * Math.sin(6 * t));
    ctx.lineTo(0, -15);
    ctx.closePath();
    ctx.fillStyle = '#65ffe2';
    ctx.strokeStyle = '#203833';
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

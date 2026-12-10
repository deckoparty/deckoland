export function paintAPalm(g: CanvasRenderingContext2D, w: number, h: number, seed: number): void {
  g.save();
  g.scale(w / 112, h / 135);
  const tilt = ((seed % 7) - 3) * 1.45;
  const crown = 55 + tilt;
  g.fillStyle = '#73734b22';
  g.beginPath();
  g.ellipse(59, 115, 20, 4, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#ae8c61';
  g.beginPath();
  g.moveTo(49, 114);
  g.quadraticCurveTo(56, 91, crown - 5, 44);
  g.lineTo(crown + 3, 43);
  g.quadraticCurveTo(63, 90, 62, 113);
  g.quadraticCurveTo(57, 117, 49, 114);
  g.fill();
  g.strokeStyle = '#8b6c4c77';
  g.lineWidth = 1.05;
  for (const y of [66, 77, 89, 100]) {
    const x = 49 + (1 - y / 115) * tilt;
    g.beginPath();
    g.moveTo(x + 5, y + 1);
    g.quadraticCurveTo(x + 8, y + 2, x + 12, y);
    g.stroke();
  }
  g.translate(tilt, 0);
  for (const [tipX, tipY, x1, y1, x2, y2, color] of [
    [13, 51, 13, 19, 40, 24, '#698c58'],
    [92, 23, 83, 9, 66, 20, '#6d9262'],
    [29, 22, 35, 6, 54, 14, '#7c9f6a'],
    [68, 11, 67, 3, 53, 20, '#8fac71'],
    [105, 57, 108, 26, 72, 24, '#72935d'],
    [94, 78, 107, 54, 76, 38, '#608050'],
    [17, 77, 13, 51, 34, 36, '#668957'],
    [43, 78, 25, 49, 42, 42, '#7c9b61'],
  ] as const) {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(56, 46);
    g.bezierCurveTo(x2, y2, x1, y1, tipX, tipY);
    g.quadraticCurveTo(tipX + (56 - tipX) * 0.36, tipY + (46 - tipY) * 0.54 - 8, 56, 46);
    g.fill();
  }
  for (const [x, y, r] of [
    [60, 48, 4.3],
    [52, 51, 4.1],
    [58, 55, 3.4],
  ] as const) {
    g.fillStyle = '#846841';
    g.beginPath();
    g.ellipse(x, y, r, r * 0.9, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

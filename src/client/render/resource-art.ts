export function paintBoulder(c: CanvasRenderingContext2D, variant: number, spent: boolean): void {
  const palette = [
    ['#a4ad94', '#879986', '#6e8679'],
    ['#b1ae97', '#969780', '#7c8c79'],
    ['#a9b6ae', '#859e95', '#6a8885'],
  ][variant % 3]!;
  const path = (fill: string, svg: string) => {
    c.fillStyle = fill;
    c.fill(new Path2D(svg));
  };
  c.save();
  c.translate(48, 61);
  c.scale(1 + variant * 0.055, 0.89 + variant * 0.07);
  c.fillStyle = '#45543e35';
  c.beginPath();
  c.ellipse(0, 2, 33, 8, 0, 0, Math.PI * 2);
  c.fill();
  path(
    palette[2]!,
    'M -26 -4 Q -33 -11 -26 -20 L -17 -33 Q -12 -38 -4 -38 L 13 -37 Q 23 -37 26 -28 L 32 -15 Q 35 -9 28 -5 L 19 -1 Q 0 3 -17 -1 Z',
  );
  path(
    palette[1]!,
    'M -27 -8 Q -30 -16 -24 -22 L -14 -34 Q -7 -37 5 -36 L 14 -34 Q 21 -29 22 -23 L 12 -17 Q -1 -14 -13 -17 L -26 -15 Z',
  );
  path(palette[0]!, 'M -20 -26 L -14 -34 Q -2 -38 13 -34 Q 18 -33 17 -29 L 7 -24 Q -2 -19 -19 -23 Z');
  path('#c0be9a9c', 'M -17 -28 L -12 -33 Q -5 -36 2 -34 L 8 -32 L 0 -28 L -7 -29 L -11 -26 Z');
  path('#759269', 'M -24 -13 Q -17 -18 -11 -16 L -5 -12 L -15 -9 L -21 -10 Z');
  path('#96af78', 'M -25 -14 Q -19 -17 -13 -16 L -14 -13 L -23 -12 Z');
  path('#838f76', 'M 16 -4 L 23 -12 L 29 -10 L 28 -5 Z');
  if (spent) {
    c.strokeStyle = '#516e64';
    c.lineWidth = 1.75;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(10, -30);
    c.lineTo(6, -25);
    c.lineTo(11, -21);
    c.lineTo(4, -12);
    c.moveTo(11, -21);
    c.lineTo(19, -22);
    c.stroke();
  }
  c.restore();
}

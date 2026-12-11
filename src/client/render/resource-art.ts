import type { Point } from '../../shared/map';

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

export function paintGatherTool(
  c: CanvasRenderingContext2D,
  p: Point,
  dir: number,
  axe: boolean,
  age: number,
  quiet: boolean,
): void {
  const strike = !quiet && age >= 0 && age < 0.4 ? Math.sin((age / 0.4) * Math.PI) : 0;
  c.save();
  c.translate(p.x + 13 * dir, p.y - 12);
  c.scale(dir, 1);
  c.rotate(-0.87 + strike * 1.63);
  c.lineCap = 'round';
  c.lineWidth = 3.6;
  c.strokeStyle = '#72543d';
  c.beginPath();
  c.moveTo(-2, 1);
  c.lineTo(22, 0);
  c.stroke();
  c.strokeStyle = '#c19764';
  c.lineWidth = 1.8;
  c.beginPath();
  c.moveTo(-1, 0);
  c.lineTo(21, -1);
  c.stroke();
  c.strokeStyle = '#626f65';
  c.fillStyle = '#99a99a';
  c.lineJoin = 'round';
  c.lineWidth = 1.5;
  const head = new Path2D(
    axe
      ? 'M 18 0 L 18 -8 Q 20 -11 29 -12 Q 32 -9 32 -4 L 22 1 Z'
      : 'M 19 1 Q 14 -6 17 -11 Q 16 -6 21 -4 Q 26 0 30 8 Q 26 6 22 4 Z',
  );
  c.fill(head);
  c.stroke(head);
  c.strokeStyle = '#d7d7af';
  c.lineWidth = 1;
  c.stroke(new Path2D(axe ? 'M 20 -8 Q 23 -9 29 -10' : 'M 18 -6 Q 24 -2 28 4'));
  c.restore();
}

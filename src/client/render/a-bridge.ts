export interface BridgeArtSpan {
  left: number;
  right: number;
  width: number;
  depth: number;
  inset: number;
}

type P = readonly [number, number];

function shape(g: CanvasRenderingContext2D, either: string, ...ps: P[]): void {
  g.fillStyle = either;
  g.beginPath();
  for (const [i, p] of ps.entries()) {
    if (i) g.lineTo(...p);
    else g.moveTo(...p);
  }
  g.closePath();
  g.fill();
}

function bow(span: BridgeArtSpan, x: number): number {
  const t = Math.min(1, Math.max(0, (x - span.left) / (span.right - span.left)));
  return Math.sin(Math.PI * t) * 3;
}

export function paintABridgeDeck(g: CanvasRenderingContext2D, span: BridgeArtSpan): void {
  const { left, right, width, depth, inset } = span;
  const top = inset;
  const front = top + depth;
  // Low dirt aprons sit on the dry landing; they are not placed path objects.
  for (const [from, to] of [
    [0, left + 12],
    [right - 12, width],
  ] as const) {
    const edge = from < 1 ? to : from;
    const end = from < 1 ? from + 4 : to - 4;
    g.fillStyle = '#b39e6b82';
    g.beginPath();
    g.moveTo(edge, top - 1);
    g.quadraticCurveTo(end, top - 4, end, top + depth * 0.47);
    g.quadraticCurveTo(end - (from < 1 ? 1 : -1), front + 5, edge, front + 1);
    g.fill();
    g.fillStyle = '#d8bf88';
    g.beginPath();
    g.moveTo(edge, top + 2);
    g.quadraticCurveTo(end + (from < 1 ? 5 : -5), top + 1, end + (from < 1 ? 5 : -5), top + depth * 0.47);
    g.quadraticCurveTo(end + (from < 1 ? 4 : -4), front, edge, front - 2);
    g.fill();
  }

  // Shadow only where the span actually has water under it.
  shape(g, '#365f5a40', [left + 3, front - 5], [right, front - 8], [right + 2, front + 11], [left + 5, front + 13]);
  for (const x of [left + 1, right - 11]) {
    shape(g, '#a59477', [x - 6, top + 4], [x + 15, top + 4], [x + 14, front + 4], [x - 8, front + 3]);
    shape(g, '#827f69', [x - 8, front + 3], [x + 14, front + 4], [x + 14, front + 8], [x - 8, front + 7]);
  }

  // Keep the deck level with its actual walkable footprint. Its shallow arc
  // belongs to the rails, not to a warped plank edge you can walk past.
  g.fillStyle = '#8c724f';
  g.beginPath();
  g.moveTo(left - 7, top);
  g.quadraticCurveTo((left + right) / 2, top, right + 6, top);
  g.lineTo(right + 6, front + 3);
  g.quadraticCurveTo((left + right) / 2, front + 3, left - 7, front + 3);
  g.fill();

  const tones = ['#c4a575', '#c9aa78', '#cfb180', '#bd9b6a'];
  const n = Math.ceil((right - left + 12) / 12);
  const gap = (right - left + 12) / n;
  for (let i = 0; i < n; i++) {
    const a = left - 6 + i * gap;
    const b = a + gap - 0.65;
    shape(
      g,
      tones[(i + Math.floor(i / 3)) % tones.length]!,
      [a, top + 1],
      [b, top + 1],
      [b, front - 1],
      [a, front - 1],
    );
    if (i % 3 === 1) {
      g.strokeStyle = '#e3c28a72';
      g.lineWidth = 0.8;
      g.beginPath();
      g.moveTo(a + gap * 0.38, top + 7);
      g.quadraticCurveTo(a + gap * 0.28, top + 14, a + gap * 0.39, top + 20);
      g.stroke();
    }
  }
  // Long edge timbers frame the wider wooden floor without cutting it into lanes.
  for (const [y, dark, light] of [
    [top + 4.5, '#9c835c', '#d7ba8b'],
    [front - 4.5, '#9a7b52', '#d2b282'],
  ] as const) {
    const start = left - 6;
    const length = right - left + 12;
    g.fillStyle = dark;
    g.fillRect(start, y - 2, length, 4);
    g.fillStyle = light;
    g.fillRect(start, y - 1.3, length, 1);
  }
  g.strokeStyle = '#a27e55';
  g.lineWidth = 2;
  for (const x of [left - 3, right + 3]) {
    g.beginPath();
    g.moveTo(x, top + 1);
    g.lineTo(x, front);
    g.stroke();
  }
}

export function paintABridgeRail(g: CanvasRenderingContext2D, span: BridgeArtSpan, front: boolean): void {
  const from = span.left + 3;
  const to = span.right - 4;
  const near = front ? 13 : 11;
  const tip = (x: number) => near - bow(span, x);
  const railY = near + 8;
  g.strokeStyle = front ? '#886847' : '#8d7658';
  g.lineWidth = 4.7;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(from, railY - 4);
  g.quadraticCurveTo((from + to) / 2, railY - 9, to, railY - 4);
  g.stroke();
  g.strokeStyle = '#bc9a68';
  g.lineWidth = 1.15;
  g.beginPath();
  g.moveTo(from, railY - 5.8);
  g.quadraticCurveTo((from + to) / 2, railY - 10.8, to, railY - 5.8);
  g.stroke();
  for (const t of [0, 0.26, 0.51, 0.76, 1]) {
    const x = from + (to - from) * t;
    const y = tip(x);
    const cap = t === 0 || t === 1 ? 3.8 : 3;
    g.fillStyle = '#98734a';
    g.beginPath();
    g.roundRect(x - cap, y - 3.8, cap * 2, 14.5, 1.8);
    g.fill();
    g.fillStyle = '#c39e6a';
    g.beginPath();
    g.roundRect(x - cap + 0.4, y - 3.8, cap * 1.75, 3.3, 1.2);
    g.fill();
  }
}

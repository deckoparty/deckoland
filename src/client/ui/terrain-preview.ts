// Little island pictures for the new-village picker, drawn from the same terrain the game will build.
import type { Point } from '../../shared/map';
import { createVariedIsland } from '../../shared/varied-island';
import { villageMap } from '../../shared/village';
import { A_TERRAIN_INK as ink } from '../render/a-surfaces';

// The island's outline fits inside these world bounds.
const WORLD = { x: -1900, y: -560, w: 3600, h: 2040 };

export function paintTerrainPreview(
  canvas: HTMLCanvasElement,
  seed: string,
  style: 'thumbnail' | 'arrival' = 'thumbnail',
): void {
  const grid = createVariedIsland(seed).grid;
  const c = canvas.getContext('2d');
  if (!c || !grid) return;
  const scale = Math.min((canvas.width - 10) / WORLD.w, (canvas.height - 10) / WORLD.h);
  const ox = (canvas.width - WORLD.w * scale) / 2 - WORLD.x * scale;
  const oy = (canvas.height - WORLD.h * scale) / 2 - WORLD.y * scale;
  const trace = (rings: readonly (readonly Point[])[]) => {
    c.beginPath();
    for (const ring of rings) {
      for (const [i, p] of ring.entries()) {
        const x = ox + p.x * scale;
        const y = oy + p.y * scale;
        if (i) c.lineTo(x, y);
        else c.moveTo(x, y);
      }
      c.closePath();
    }
  };
  c.clearRect(0, 0, canvas.width, canvas.height);
  if (style === 'thumbnail') {
    c.fillStyle = ink.water;
    c.fillRect(0, 0, canvas.width, canvas.height);
  } else {
    const water = c.createRadialGradient(
      canvas.width * 0.5,
      canvas.height * 0.52,
      28,
      canvas.width * 0.5,
      canvas.height * 0.52,
      canvas.width * 0.54,
    );
    water.addColorStop(0, '#86bbbb');
    water.addColorStop(0.62, '#86bbbb');
    water.addColorStop(1, '#86bbbb00');
    c.fillStyle = water;
    c.fillRect(0, 0, canvas.width, canvas.height);
  }
  trace(grid.land.rings);
  if (style === 'arrival') {
    c.save();
    c.strokeStyle = '#e5d3a9';
    c.lineWidth = 4;
    c.lineJoin = 'round';
    c.shadowColor = '#355f5160';
    c.shadowBlur = 5;
    c.shadowOffsetY = 4;
    c.stroke();
    c.restore();
  }
  c.fillStyle = ink.grass;
  c.fill('evenodd');
  c.save();
  c.clip('evenodd');
  for (const [shape, color] of [
    [grid.beach, ink.sand],
    [grid.river, ink.water],
    [grid.pond, ink.water],
  ] as const) {
    trace(shape.rings);
    c.fillStyle = color;
    c.fill('evenodd');
  }
  c.restore();
  if (style === 'arrival') {
    const { x, y, w, h } = villageMap.bridge;
    c.fillStyle = '#947253';
    c.fillRect(ox + x * scale, oy + y * scale, w * scale, h * scale);
    c.fillStyle = '#e4be86';
    c.fillRect(ox + x * scale, oy + y * scale + 1, w * scale, Math.max(1, h * scale - 2));
    // Small ripples frame the actual shoreline without implying any extra buildings.
    c.strokeStyle = '#e1efdb8c';
    c.lineWidth = 1.5;
    c.lineCap = 'round';
    for (const [u, v] of [
      [0.1, 0.36],
      [0.14, 0.39],
      [0.84, 0.22],
      [0.82, 0.25],
      [0.77, 0.78],
      [0.89, 0.7],
    ]) {
      c.beginPath();
      c.moveTo(canvas.width * u!, canvas.height * v!);
      c.lineTo(canvas.width * u! + 15, canvas.height * v!);
      c.stroke();
    }
  }
}

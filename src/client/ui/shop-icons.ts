// Little canvas illustrations for shop shelves and farm goods in the bag.

import { CROPS, type CropId } from '../../shared/farming';
import type { ShopItem } from '../../shared/shop';

/** Tiny illustrations give farm goods recognizable shelf silhouettes. */
export function drawFarmShopIcon(canvas: HTMLCanvasElement, item: NonNullable<ShopItem['farmItem']>): void {
  const g = canvas.getContext('2d');
  if (!g) return;
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = '#64574228';
  g.beginPath();
  g.ellipse(64, 70, 28, 7, 0, 0, Math.PI * 2);
  g.fill();
  g.lineCap = 'round';
  g.lineJoin = 'round';
  if (item === 'can') {
    g.lineWidth = 6;
    g.strokeStyle = '#617c78';
    g.beginPath();
    g.arc(88, 45, 12, -Math.PI * 0.7, Math.PI * 0.65);
    g.moveTo(46, 55);
    g.lineTo(29, 32);
    g.lineTo(21, 34);
    g.stroke();
    g.fillStyle = '#829d95';
    g.beginPath();
    g.roundRect(43, 35, 46, 29, 8);
    g.fill();
    g.fillStyle = '#496763';
    g.beginPath();
    g.ellipse(64, 37, 13, 4, 0, 0, Math.PI * 2);
    g.fill();
    return;
  }
  if (item === 'sprinkler') {
    g.lineWidth = 5;
    g.strokeStyle = '#617c78';
    g.beginPath();
    g.moveTo(65, 63);
    g.lineTo(65, 38);
    g.moveTo(45, 35);
    g.lineTo(84, 35);
    g.stroke();
    g.fillStyle = '#829d95';
    g.beginPath();
    g.roundRect(55, 51, 20, 14, 4);
    g.fill();
    g.fillStyle = '#8ab5b7';
    for (const [x, y] of [
      [40, 29],
      [32, 24],
      [89, 28],
      [98, 25],
    ] as const) {
      g.beginPath();
      g.arc(x, y, 2.3, 0, Math.PI * 2);
      g.fill();
    }
    return;
  }
  g.fillStyle = '#d6b787';
  g.beginPath();
  g.roundRect(43, 16, 42, 51, 6);
  g.fill();
  g.fillStyle = '#f3e3b7';
  g.fillRect(46, 28, 36, 28);
  g.fillStyle = `#${CROPS[item].color.toString(16).padStart(6, '0')}`;
  g.beginPath();
  g.ellipse(61, 43, 6, 8, -0.5, 0, Math.PI * 2);
  g.ellipse(70, 45, 4, 6, 0.5, 0, Math.PI * 2);
  g.fill();
}

export function drawFarmProduceIcon(canvas: HTMLCanvasElement, id: CropId): void {
  const g = canvas.getContext('2d');
  if (!g) return;
  g.fillStyle = '#64574228';
  g.beginPath();
  g.ellipse(64, 70, 28, 7, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = `#${CROPS[id].color.toString(16).padStart(6, '0')}`;
  g.beginPath();
  if (id === 'carrot' || id === 'radish') {
    g.moveTo(49, 37);
    g.quadraticCurveTo(71, 28, 82, 44);
    g.quadraticCurveTo(68, 62, 47, 68);
    g.quadraticCurveTo(42, 68, 49, 37);
  } else g.ellipse(65, 49, id === 'watermelon' || id === 'pumpkin' ? 27 : 19, 18, -0.18, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#63835d';
  g.beginPath();
  g.ellipse(65, 32, 13, 5, -0.52, 0, Math.PI * 2);
  g.ellipse(57, 31, 9, 4.5, 0.52, 0, Math.PI * 2);
  g.fill();
}

/** Seeds and the doorstep pot have no bag stamp; a small drawn icon stands in. */
export function drawShopIcon(canvas: HTMLCanvasElement, id: string): void {
  const g = canvas.getContext('2d');
  if (!g) return;
  g.clearRect(0, 0, canvas.width, canvas.height);
  if (id === 'pot') {
    g.fillStyle = '#c8734a';
    g.beginPath();
    g.moveTo(42, 44);
    g.lineTo(86, 44);
    g.lineTo(80, 78);
    g.lineTo(48, 78);
    g.closePath();
    g.fill();
    g.fillStyle = '#a95c3a';
    g.fillRect(38, 40, 52, 8);
    g.fillStyle = '#5fae5a';
    for (const [x, y, r] of [
      [56, 30, 11],
      [72, 28, 12],
      [64, 18, 10],
    ] as const) {
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#f2c94c';
    g.beginPath();
    g.arc(64, 22, 5, 0, Math.PI * 2);
    g.fill();
    return;
  }
  // seed packet
  g.fillStyle = '#f4e2b3';
  g.fillRect(40, 10, 48, 66);
  g.fillStyle = '#7fbf6a';
  g.fillRect(40, 10, 48, 22);
  g.fillStyle = '#e46f55';
  g.beginPath();
  g.arc(64, 50, 10, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#8a6a44';
  for (const [x, y] of [
    [52, 66],
    [64, 68],
    [76, 65],
  ] as const) {
    g.beginPath();
    g.ellipse(x, y, 3, 2, 0.4, 0, Math.PI * 2);
    g.fill();
  }
}

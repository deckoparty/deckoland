// Title-screen artwork, drawn in code: a sunny meadow and a cut-away house where the Deckos go about their day.
// Everything here is decoration; it never reads or changes game state.
import { avatarColor } from '../../shared/avatar';
import type { Season } from '../../shared/seasons';
import { paintATree } from '../render/a-trees';
import { butterfly } from '../render/butterflies';
import { dab, daisy } from '../render/meadow';
import type { PropsPainter } from '../render/props';

const VIEW = { x: 0, y: -50, w: 800, h: 810 };
const pct = (n: number, total: number): string => `${((n / total) * 100).toFixed(3)}%`;

/** Seeded scatter so the meadow looks the same on every launch. */
function rng(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** The title is a close-up of this season's island, not a permanently snowy Christmas card. */
function meadow(season: Season): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 1600;
  canvas.height = 900;
  canvas.className = 'th-meadow';
  canvas.setAttribute('aria-hidden', 'true');
  const c = canvas.getContext('2d')!;
  const winter = season === 'winter';
  const [top, bottom, petal] = {
    spring: ['#add285', '#80b77d', '#ffbaae'],
    summer: ['#8ec886', '#61a77c', '#ffe980'],
    autumn: ['#e7ca77', '#bbbb6e', '#ff814a'],
    winter: ['#e7f2f9', '#b2d1e3', '#fff'],
  }[season] as [string, string, string];
  const wash = c.createLinearGradient(0, 0, 300, 900);
  wash.addColorStop(0, top);
  wash.addColorStop(1, bottom);
  c.fillStyle = wash;
  c.fillRect(0, 0, 1600, 900);
  const r = rng(77);
  for (let n = 0; n < 160; n++) {
    const x = r() * 1600,
      y = r() * 900;
    dab(c, x, y, 16 + r() * 55, 5 + r() * 10, n % 2 ? '#fffbc51c' : '#3966550d', -0.1);
    if (winter) continue;
    for (let k = 0; k < 6; k++) {
      const x1 = x + 65 * (r() - 0.5),
        y1 = y + r() * 24;
      dab(c, x1 - 5, y1, 6, 2.5, '#356f497a', 0.69);
      dab(c, x1 + 4, y1 - 1, 7, 3, '#fffec56b', -0.87);
      if (n % 4 === 0 && k < 4) daisy(c, x1, y1 - 6, 5 + r() * 3, k === 0 ? petal : '#fffbdf');
    }
  }
  // A slow bend and an arched plank bridge lead into the title.
  const water = new Path2D('M1040 -60C1040 118 830 128 928 298S1250 498 1250 695Q1250 828 1470 965');
  for (const [width, ink] of [
    [190, '#513f2e18'],
    [172, winter ? '#fff' : '#f5dba1'],
    [148, '#568d8b'],
    [136, winter ? '#9ed1e2' : '#64b9bf'],
    [115, winter ? '#a8d8ed' : '#77c5c7'],
  ] as const) {
    c.lineWidth = width;
    c.strokeStyle = ink;
    c.stroke(water);
  }
  c.save();
  c.lineCap = 'round';
  c.strokeStyle = '#edffffb8';
  c.lineWidth = 4;
  c.setLineDash([12, 58, 22, 135]);
  for (const dx of [-41, 0, 36]) {
    c.save();
    c.translate(dx, 0);
    c.lineDashOffset = dx * 2;
    c.stroke(water);
    c.restore();
  }
  c.restore();
  c.save();
  c.translate(1260, 724);
  c.rotate(-0.23);
  dab(c, 0, 16, 141, 51, '#24464636');
  for (const dy of [-43, 33]) {
    c.fillStyle = '#815737';
    c.fillRect(-134, dy, 268, 13);
  }
  for (let i = -6; i <= 6; i++) {
    const y = i * i * 0.35;
    c.fillStyle = '#926039';
    c.fillRect(19 * i - 10, y - 46, 20, 96);
    c.fillStyle = i % 2 ? '#dba768' : '#e8be7a';
    c.fillRect(19 * i - 9, y - 46, 18, 89);
    c.fillStyle = '#f1d49e';
    c.fillRect(19 * i - 9, y - 46, 3, 87);
    if (i % 3 === 0)
      for (const side of [-1, 1]) {
        c.fillStyle = '#8e5b38';
        c.fillRect(i * 19 - 7, y + side * 40 - 20, 14, 22);
        dab(c, i * 19, y + side * 40 - 20, 8, 5, '#f8d78e');
      }
  }
  c.restore();
  for (const [i, [x, y, w]] of (
    [
      [421, 35, 182],
      [572, 88, 158],
      [127, 123, 195],
      [1518, 100, 273],
      [1410, 124, 204],
      [1513, 204, 223],
      [777, 117, 168],
      [1164, 72, 118],
      [1486, 567, 142],
      [44, 603, 229],
      [946, 800, 172],
      [116, 897, 241],
      [299, 948, 210],
      [1107, 918, 261],
      [1603, 906, 321],
    ] as const
  ).entries()) {
    c.save();
    c.translate(x - w / 2, y - w * 0.8);
    paintATree(c, w, w, i % 4 === 0 ? 'apple' : i % 3 === 0 ? 'pine' : 'meadow', i * 7 + 2, i % 4 === 0, 0.81, season);
    c.restore();
  }
  if (!winter) {
    for (const [i, [x, y]] of (
      [
        [682, 182],
        [1128, 249],
        [1464, 634],
      ] as const
    ).entries()) {
      c.save();
      c.translate(x, y);
      c.rotate((i - 1) * 0.47);
      c.scale(1.32, 1.32);
      butterfly(c, i);
      c.restore();
    }
  }
  return canvas;
}

// ---------- the house ----------

function stairs(): string {
  const steps: string[] = [];
  const n = 8;
  for (let i = 0; i < n; i++) {
    const x = 470 + i * 16.5;
    const y = 690 - i * 36.25;
    steps.push(
      `<rect x="${x}" y="${y - 36}" width="${150 - i * 16.5}" height="36" fill="#cf9a5f"/><rect x="${x}" y="${y - 38}" width="${150 - i * 16.5}" height="7" rx="3" fill="#e8bd83"/>`,
    );
  }
  return `<path d="M470 690L602 400V690Z" fill="#b98350"/>${steps.join('')}<path d="M474 650L606 360" stroke="#8a5a32" stroke-width="5" stroke-linecap="round"/>`;
}

const HOUSE_BACK = `
<svg class="th-svg" viewBox="${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}" aria-hidden="true">
  <defs>
    <clipPath id="th-in"><path d="M120 690V335L400 119L680 335V690Z"/></clipPath>
    <radialGradient id="th-lamp"><stop offset="0" stop-color="#ffe9a0" stop-opacity=".95"/><stop offset="1" stop-color="#ffe9a0" stop-opacity="0"/></radialGradient>
  </defs>
  <ellipse cx="400" cy="730" rx="360" ry="28" fill="#364f4a" opacity=".24"/><ellipse class="th-winter" cx="400" cy="722" rx="352" ry="24" fill="#fff"/>
  <g class="th-smoke">
    <circle class="th-smoke-puff" cx="312" cy="18" r="13" fill="#fff"/><circle class="th-smoke-puff" style="--d:1.4s" cx="312" cy="18" r="11" fill="#fff"/><circle class="th-smoke-puff" style="--d:2.8s" cx="312" cy="18" r="12" fill="#fff"/>
  </g>
  <rect x="268" y="40" width="84" height="120" rx="8" fill="#f4e3c0"/><rect x="268" y="40" width="84" height="120" rx="8" fill="none" stroke="#e2cba0" stroke-width="3"/>
  <rect x="256" y="26" width="108" height="26" rx="9" fill="#f9edd0"/><path class="th-winter" d="M252 34C252 18 276 14 310 14S368 18 368 34C350 28 330 38 310 32S270 38 252 34Z" fill="#fff"/><rect x="274" y="30" width="72" height="9" rx="4" fill="#caa978"/>
  <path d="M104 706V326L400 98L696 326V706Z" fill="#f8ecd2" stroke="#f8ecd2" stroke-width="36" stroke-linejoin="round"/>
  <g clip-path="url(#th-in)">
    <rect x="100" y="90" width="600" height="320" fill="#f8e3b8"/>
    <rect x="100" y="400" width="600" height="300" fill="#f3d6a4"/>
    <path d="M180 90V700M260 90V700M340 90V700M420 90V700M500 90V700M580 90V700M660 90V700" stroke="#c99a5a" stroke-width="2" opacity=".14"/>
    <rect x="100" y="670" width="600" height="40" fill="#c98f55"/><rect x="100" y="670" width="600" height="8" fill="#dca66b"/>
    <path d="M100 692H700M240 678V710M420 678V710M580 678V710" stroke="#b27a45" stroke-width="2" opacity=".6"/>
    <!-- loft floor and landing -->
    <rect x="100" y="396" width="445" height="18" fill="#b9814a"/><rect x="100" y="396" width="445" height="6" fill="#dca66b"/>
    <rect x="600" y="396" width="100" height="18" fill="#b9814a"/><rect x="600" y="396" width="100" height="6" fill="#dca66b"/>
    ${stairs()}
    <!-- loft window -->
    <rect x="346" y="168" width="108" height="108" rx="14" fill="#c98f55"/>
    <rect x="356" y="178" width="88" height="88" rx="8" fill="#bfe6f2"/>
    <path d="M400 178V266M356 222H444" stroke="#c98f55" stroke-width="7"/>
    <path d="M366 190l22 0-22 22z" fill="#fff" opacity=".45"/>
    <rect x="338" y="272" width="124" height="10" rx="5" fill="#b9814a"/><g class="th-winter"><circle cx="400" cy="222" r="24" fill="none" stroke="#3f8a5a" stroke-width="11"/><circle cx="388" cy="205" r="3.5" fill="#ff5a4d"/><circle cx="414" cy="238" r="3.5" fill="#ff5a4d"/><circle cx="381" cy="236" r="3" fill="#ffd35a"/><path d="M392 246l8-6 8 6-4-9h-8z" fill="#e5483d"/><circle cx="400" cy="245" r="4" fill="#e5483d"/>
    </g>
    <!-- loft: bed -->
    <rect x="132" y="338" width="18" height="62" rx="7" fill="#a56f3e"/>
    <rect x="326" y="358" width="14" height="42" rx="6" fill="#a56f3e"/>
    <rect x="144" y="372" width="190" height="26" rx="10" fill="#fdf3dc"/>
    <rect x="156" y="352" width="62" height="26" rx="13" fill="#fff"/>
    <!-- loft: nightstand + plant on landing -->
    <rect x="350" y="352" width="56" height="46" rx="6" fill="#c58f58"/><path d="M350 374H406" stroke="#9c6a3b" stroke-width="3"/>
    <circle cx="378" cy="364" r="3" fill="#6f4a28"/><circle cx="378" cy="386" r="3" fill="#6f4a28"/>
    <rect x="364" y="326" width="28" height="26" rx="4" fill="#e9c36c"/><rect x="368" y="320" width="20" height="8" rx="3" fill="#cfa04c"/>
    <ellipse cx="480" cy="398" rx="82" ry="8" fill="#cfe2a6"/>
    <g class="th-bloom">
      <path d="M624 380Q591 358 600 342Q619 346 624 372Q637 335 651 347Q652 368 624 380" fill="#489453"/>
      <path d="M626 370V329M626 359L606 344M626 359L645 341" stroke="#59864b" stroke-width="5" fill="none"/>
      <path d="M602 369H650L642 397H609Z" fill="#b86643"/><rect x="598" y="366" width="56" height="9" rx="3" fill="#e8885d"/>
      <circle cx="604" cy="340" r="12" fill="#f3755a"/><circle cx="644" cy="340" r="12" fill="#ffe580"/><circle cx="625" cy="327" r="14" fill="#fffaf0"/>
      <circle cx="604" cy="340" r="5" fill="#ffe580"/><circle cx="644" cy="340" r="5" fill="#c27830"/><circle cx="625" cy="327" r="6" fill="#ffc332"/>
    </g>
    <g class="th-winter"><g class="th-xmas"><rect x="617" y="386" width="16" height="10" rx="2" fill="#8a5a32"/>
      <path d="M625 316L598 354H652Z" fill="#3f8a5a" stroke="#3f8a5a" stroke-width="8" stroke-linejoin="round"/><path d="M625 336L592 376H658Z" fill="#4a9a66" stroke="#4a9a66" stroke-width="8" stroke-linejoin="round"/>
      <circle class="th-bulb" cx="618" cy="350" r="3.6" fill="#ff5a4d"/><circle class="th-bulb" style="--d:.5s" cx="634" cy="362" r="3.6" fill="#ffd35a"/><circle class="th-bulb" style="--d:1s" cx="610" cy="372" r="3.6" fill="#5aa8ff"/><circle class="th-bulb" style="--d:.3s" cx="640" cy="378" r="3.6" fill="#ff5a4d"/><circle class="th-bulb" style="--d:.8s" cx="626" cy="336" r="3.6" fill="#ffd35a"/>
      <path class="th-bulb" d="M625 304l3 7 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1z" fill="#ffd35a"/></g>
    <rect x="574" y="384" width="20" height="14" rx="2" fill="#e5483d"/><path d="M584 384V398M574 391H594" stroke="#ffd35a" stroke-width="3"/>
    <rect x="652" y="388" width="16" height="10" rx="2" fill="#4a9a66"/><path d="M660 388V398M652 393H668" stroke="#ffe9a0" stroke-width="2.5"/>
    </g>
    <!-- hanging plant -->
    <path d="M556 214V262" stroke="#8a5a32" stroke-width="2.5"/>
    <g class="th-sway"><rect x="540" y="258" width="32" height="26" rx="9" fill="#d98c5f"/>
      <path d="M548 262C530 280 534 308 540 320M556 262C556 288 560 312 556 332M566 262C584 280 580 304 574 318" fill="none" stroke="#5aa84f" stroke-width="7" stroke-linecap="round"/>
      <circle cx="540" cy="322" r="6" fill="#74bb62"/><circle cx="556" cy="334" r="6" fill="#74bb62"/><circle cx="574" cy="320" r="6" fill="#74bb62"/></g>
    <!-- loft ceiling lamp -->
    <path d="M276 224V268" stroke="#8a5a32" stroke-width="2.5"/>
    <circle class="th-glow" cx="276" cy="284" r="62" fill="url(#th-lamp)"/>
    <path d="M254 292C254 270 264 266 276 266S298 270 298 292Z" fill="#e9a94c"/><ellipse cx="276" cy="293" rx="14" ry="4" fill="#ffe9a0"/>
    <!-- lower: kitchen wall -->
    <rect x="124" y="446" width="40" height="84" rx="8" fill="#c98f55"/><rect x="130" y="452" width="28" height="72" rx="5" fill="#bfe6f2"/><path d="M144 452V524M130 488H158" stroke="#c98f55" stroke-width="4"/>
    <rect x="172" y="520" width="126" height="9" rx="4" fill="#b9814a"/>
    <rect x="180" y="486" width="22" height="34" rx="6" fill="#e0a45a"/><rect x="178" y="480" width="26" height="9" rx="4" fill="#a56f3e"/>
    <rect x="212" y="492" width="22" height="28" rx="6" fill="#9fb86a"/><rect x="210" y="486" width="26" height="9" rx="4" fill="#a56f3e"/>
    <rect x="246" y="484" width="22" height="36" rx="6" fill="#e9c36c"/><rect x="244" y="478" width="26" height="9" rx="4" fill="#a56f3e"/>
    <rect x="276" y="498" width="18" height="22" rx="5" fill="#d98c5f"/>
    <path d="M172 556H290" stroke="#8a5a32" stroke-width="4" stroke-linecap="round"/>
    <circle cx="190" cy="578" r="11" fill="#7c6a5c"/><circle cx="190" cy="578" r="5" fill="#f3d6a4"/><path d="M190 556v11" stroke="#8a5a32" stroke-width="3"/>
    <circle cx="224" cy="578" r="9" fill="#a8a29a"/><path d="M224 556v13" stroke="#8a5a32" stroke-width="3"/>
    <path d="M260 556v26" stroke="#8a5a32" stroke-width="3"/><ellipse cx="260" cy="590" rx="6" ry="10" fill="#8a847c"/>
    <!-- lower: picture and lamp -->
    <rect x="306" y="462" width="62" height="48" rx="6" fill="#b9814a"/><rect x="312" y="468" width="50" height="36" rx="3" fill="#cfe7f0"/>
    <path d="M312 498L330 480L342 492L350 484L362 498V504H312Z" fill="#8fbb6f"/><circle cx="352" cy="478" r="5" fill="#ffe08a"/>
    <path d="M418 414V478" stroke="#8a5a32" stroke-width="2.5"/>
    <circle class="th-glow" cx="418" cy="500" r="68" fill="url(#th-lamp)"/>
    <path d="M394 506C394 482 404 478 418 478S442 482 442 506Z" fill="#e9a94c"/><ellipse cx="418" cy="507" rx="16" ry="4" fill="#ffe9a0"/>
    <!-- lower: rug, sofa back -->
    <ellipse cx="392" cy="690" rx="160" ry="14" fill="#f8e8c6"/><ellipse cx="392" cy="690" rx="120" ry="9" fill="none" stroke="#e5c78e" stroke-width="3"/>
    <rect x="548" y="578" width="136" height="80" rx="22" fill="#f3dd9a"/>
    <path d="M572 586V650M600 586V650M628 586V650M656 586V650M552 612H680M552 636H680" stroke="#e8c978" stroke-width="3" opacity=".8"/>
  </g>
  <!-- roof -->
  <path d="M60 342L400 80L740 342" fill="none" stroke="#3f566c" stroke-width="80" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M60 336L400 74L740 336" fill="none" stroke="#55708a" stroke-width="72" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M96 318L400 84L704 318" fill="none" stroke="#6a869f" stroke-width="10" stroke-linecap="round" opacity=".7"/>
  <path d="M64 384L400 122L736 384" fill="none" stroke="#3b4a3e" stroke-width="2.4" stroke-linecap="round" opacity=".8"/><circle class="th-bulb" style="--d:0.00s" cx="92" cy="371" r="5.5" fill="#ff5a4d"/><circle class="th-bulb" style="--d:0.35s" cx="120" cy="344" r="5.5" fill="#ffd35a"/><circle class="th-bulb" style="--d:0.70s" cx="148" cy="328" r="5.5" fill="#5ad07a"/><circle class="th-bulb" style="--d:1.05s" cx="176" cy="301" r="5.5" fill="#5aa8ff"/><circle class="th-bulb" style="--d:0.00s" cx="204" cy="284" r="5.5" fill="#ff5a4d"/><circle class="th-bulb" style="--d:0.35s" cx="232" cy="257" r="5.5" fill="#ffd35a"/><circle class="th-bulb" style="--d:0.70s" cx="260" cy="240" r="5.5" fill="#5ad07a"/><circle class="th-bulb" style="--d:1.05s" cx="288" cy="213" r="5.5" fill="#5aa8ff"/><circle class="th-bulb" style="--d:0.00s" cx="316" cy="196" r="5.5" fill="#ff5a4d"/><circle class="th-bulb" style="--d:0.35s" cx="344" cy="170" r="5.5" fill="#ffd35a"/><circle class="th-bulb" style="--d:0.70s" cx="372" cy="153" r="5.5" fill="#5ad07a"/><circle class="th-bulb" style="--d:1.05s" cx="428" cy="153" r="5.5" fill="#5aa8ff"/><circle class="th-bulb" style="--d:0.00s" cx="456" cy="170" r="5.5" fill="#ff5a4d"/><circle class="th-bulb" style="--d:0.35s" cx="484" cy="196" r="5.5" fill="#ffd35a"/><circle class="th-bulb" style="--d:0.70s" cx="512" cy="213" r="5.5" fill="#5ad07a"/><circle class="th-bulb" style="--d:1.05s" cx="540" cy="240" r="5.5" fill="#5aa8ff"/><circle class="th-bulb" style="--d:0.00s" cx="568" cy="257" r="5.5" fill="#ff5a4d"/><circle class="th-bulb" style="--d:0.35s" cx="596" cy="284" r="5.5" fill="#ffd35a"/><circle class="th-bulb" style="--d:0.70s" cx="624" cy="301" r="5.5" fill="#5ad07a"/><circle class="th-bulb" style="--d:1.05s" cx="652" cy="328" r="5.5" fill="#5aa8ff"/><circle class="th-bulb" style="--d:0.00s" cx="680" cy="344" r="5.5" fill="#ff5a4d"/><circle class="th-bulb" style="--d:0.35s" cx="708" cy="371" r="5.5" fill="#ffd35a"/>
  <g class="th-winter"><path d="M52 296L400 33L748 296" fill="none" stroke="#fff" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/><path d="M58 292L400 38L742 292" fill="none" stroke="#e3f0f8" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" opacity=".7"/>
  </g>
  <g transform="translate(176 246) rotate(-37.7)"><rect x="-38" y="-24" width="76" height="48" rx="8" fill="#d9b27a"/><rect x="-31" y="-17" width="62" height="34" rx="4" fill="#bfe6f2"/><path d="M0-17V17M-31 0H31" stroke="#d9b27a" stroke-width="5"/></g>
  <path d="M92 360C70 410 90 440 76 500C62 560 92 590 80 640" fill="none" stroke="#3f8a5a" stroke-width="7" stroke-linecap="round"/>
  <g fill="#4a9a66"><ellipse cx="80" cy="420" rx="12" ry="7" transform="rotate(-30 80 420)"/><ellipse cx="94" cy="470" rx="12" ry="7" transform="rotate(25 94 470)"/><ellipse cx="72" cy="530" rx="12" ry="7" transform="rotate(-20 72 530)"/><ellipse cx="88" cy="590" rx="12" ry="7" transform="rotate(30 88 590)"/><ellipse cx="82" cy="380" rx="11" ry="6" transform="rotate(20 82 380)"/></g>
  <circle class="th-bulb" cx="76" cy="425" r="4.5" fill="#ff5a4d"/><circle class="th-bulb" style="--d:.6s" cx="92" cy="480" r="4.5" fill="#ffd35a"/><circle class="th-bulb" style="--d:1.1s" cx="74" cy="540" r="4.5" fill="#ff5a4d"/><circle class="th-bulb" style="--d:.3s" cx="86" cy="600" r="4.5" fill="#ffd35a"/>
</svg>`;

const HOUSE_FRONT = `
<svg class="th-svg th-front" viewBox="${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}" aria-hidden="true">
  <!-- bed blanket -->
  <rect x="204" y="378" width="132" height="24" rx="10" fill="#8fbb7a"/>
  <path d="M236 380V400M268 380V400M300 380V400M206 390H334" stroke="#a9cf94" stroke-width="3"/>
  <!-- kitchen counter, stove and pot -->
  <rect x="128" y="610" width="170" height="80" rx="9" fill="#c98f55"/><rect x="124" y="602" width="178" height="16" rx="7" fill="#ecc994"/>
  <path d="M214 622V690M171 640H256" stroke="#a56f3e" stroke-width="3"/><circle cx="196" cy="660" r="3.5" fill="#6f4a28"/><circle cx="232" cy="660" r="3.5" fill="#6f4a28"/>
  <path d="M134 622C134 640 132 650 138 666" fill="none" stroke="#f5d86a" stroke-width="11" stroke-linecap="round"/>
  <g class="th-pot" transform="translate(52 0)"><rect x="186" y="578" width="58" height="30" rx="8" fill="#6d6a68"/><rect x="180" y="574" width="70" height="10" rx="5" fill="#85817e"/>
    <circle class="th-puff" cx="204" cy="560" r="9" fill="#fff"/><circle class="th-puff" style="--d:.9s" cx="220" cy="560" r="8" fill="#fff"/><circle class="th-puff" style="--d:1.6s" cx="212" cy="560" r="7" fill="#fff"/></g>
  <!-- table and laptop -->
  <rect x="296" y="628" width="182" height="16" rx="8" fill="#b9783f"/><rect x="296" y="628" width="182" height="5" rx="3" fill="#d59a5d"/>
  <rect x="312" y="642" width="11" height="48" rx="3" fill="#9c6633"/><rect x="452" y="642" width="11" height="48" rx="3" fill="#9c6633"/>
  <rect x="356" y="586" width="46" height="36" rx="5" fill="#dfe3e6"/><rect x="348" y="620" width="62" height="8" rx="3" fill="#c3c9cd"/>
  <circle cx="379" cy="604" r="5" fill="#f3f5f6"/>
  <rect x="436" y="610" width="18" height="20" rx="5" fill="#fff"/><path d="M454 616c9 0 9 10 0 10" fill="none" stroke="#fff" stroke-width="3"/>
  <circle class="th-puff th-puff-small" cx="445" cy="602" r="4" fill="#fff"/>
  <!-- sofa front -->
  <rect x="540" y="620" width="30" height="58" rx="12" fill="#f0d27e"/><rect x="662" y="620" width="30" height="58" rx="12" fill="#f0d27e"/>
  <rect x="560" y="650" width="112" height="30" rx="12" fill="#f6e3a6"/>
  <rect x="546" y="676" width="12" height="14" rx="3" fill="#a56f3e"/><rect x="674" y="676" width="12" height="14" rx="3" fill="#a56f3e"/>
  <!-- foreground bushes and flowers -->
  <g transform="translate(70 716)"><circle cx="0" cy="-14" r="26" fill="#4a9560"/><circle cx="32" cy="-10" r="22" fill="#56a46a"/><circle cx="14" cy="-28" r="22" fill="#62b075"/><ellipse class="th-winter" cx="14" cy="-48" rx="26" ry="8" fill="#fff"/></g>
  <g transform="translate(735 716)"><circle cx="0" cy="-14" r="26" fill="#4a9560"/><circle cx="-30" cy="-8" r="22" fill="#56a46a"/><circle cx="-12" cy="-28" r="22" fill="#62b075"/><ellipse class="th-winter" cx="-12" cy="-48" rx="26" ry="8" fill="#fff"/></g>
  <g class="th-bloom">
    <path d="M52 708l19-24 15 23 13-21M678 716l38-17 9 18 23-29" fill="none" stroke="#abcb56" stroke-width="9" stroke-linejoin="round"/>
    <circle cx="71" cy="682" r="11" fill="#fff7cd"/><circle cx="102" cy="689" r="9" fill="#ff9571"/>
    <circle cx="743" cy="690" r="11" fill="#ffd655"/><circle cx="711" cy="698" r="10" fill="#fff7cd"/>
  </g>
  <g class="th-winter"><rect x="132" y="716" width="30" height="26" rx="4" fill="#e5483d"/><path d="M147 716V742M132 729H162" stroke="#ffd35a" stroke-width="4"/><path d="M147 716c-8-10-16-4-8 0zM147 716c8-10 16-4 8 0z" fill="#ffd35a"/>
  <rect x="166" y="726" width="22" height="18" rx="3" fill="#4a9a66"/><path d="M177 726V744M166 735H188" stroke="#fff5cf" stroke-width="3"/>
  <rect x="628" y="722" width="26" height="22" rx="4" fill="#5aa8ff"/><path d="M641 722V744M628 733H654" stroke="#fff" stroke-width="3.5"/></g>
</svg>`;

interface Resident {
  role: string;
  kind: string;
  color?: string;
  accessory: string;
  cx: number;
  foot: number;
  extra?: string;
}

const SANTA =
  '<svg class="th-santa" viewBox="0 0 50 44" aria-hidden="true"><path d="M4 36C8 12 24 2 42 10c-6 2-8 8-8 12l10 14z" fill="#e5483d"/><rect x="2" y="32" width="44" height="10" rx="5" fill="#fff"/><circle cx="43" cy="10" r="6" fill="#fff"/></svg>';

const RESIDENTS: Resident[] = [
  {
    role: 'sleeper',
    kind: 'yellow',
    accessory: 'none',
    cx: 232,
    foot: 392,
    extra: '<span class="th-z" style="--d:0s">z</span><span class="th-z" style="--d:1s">Z</span>',
  },
  {
    role: 'gardener',
    kind: 'red',
    color: '#ee8fb0',
    accessory: 'flower',
    cx: 506,
    foot: 398,
    extra:
      '<svg class="th-can" viewBox="0 0 60 44" aria-hidden="true"><path d="M8 14h28v22a6 6 0 0 1-6 6H14a6 6 0 0 1-6-6z" fill="#6aa3c8"/><path d="M36 20L56 8l2 5-20 14z" fill="#5b93b8"/><path d="M12 14c0-9 20-9 20 0" fill="none" stroke="#4f86ab" stroke-width="3"/><rect x="6" y="12" width="32" height="5" rx="2" fill="#8dbfde"/></svg><i class="th-drop" style="--d:0s"></i><i class="th-drop" style="--d:.35s"></i><i class="th-drop" style="--d:.7s"></i>' +
      SANTA,
  },
  {
    role: 'cook',
    kind: 'green',
    accessory: 'none',
    cx: 172,
    foot: 632,
    extra:
      '<svg class="th-hat" viewBox="0 0 60 48" aria-hidden="true"><path d="M10 44V30C-2 28-2 6 16 8c4-8 24-8 28 0 18-2 18 20 6 22v14z" fill="#fff"/><path d="M10 38h40" stroke="#e6e1d6" stroke-width="3"/></svg><svg class="th-spoon" viewBox="0 0 12 50" aria-hidden="true"><rect x="5" y="8" width="3" height="40" rx="1.5" fill="#a56f3e"/><ellipse cx="6.5" cy="8" rx="5" ry="7" fill="#c58f58"/></svg>',
  },
  { role: 'coder', kind: 'red', accessory: 'none', cx: 386, foot: 652, extra: SANTA },
  {
    role: 'reader',
    kind: 'blue',
    accessory: 'glasses',
    cx: 618,
    foot: 654,
    extra:
      '<svg class="th-book" viewBox="0 0 56 40" aria-hidden="true"><path d="M2 8c12-4 20-2 26 3v27c-6-5-14-7-26-3z" fill="#e9c36c"/><path d="M54 8c-12-4-20-2-26 3v27c6-5 14-7 26-3z" fill="#f6dd96"/><path d="M28 11v27" stroke="#a56f3e" stroke-width="2.5"/></svg>' +
      SANTA,
  },
];

const RESIDENT_W = 204;
const RESIDENT_H = (RESIDENT_W * 172) / 240;

/** Fills the title's meadow and house, and paints each resident with the game's own Deckos. */
export function mountTitleArt(painter: PropsPainter, season: Season): void {
  const sky = document.getElementById('title-meadow');
  const house = document.getElementById('title-house');
  if (!sky || !house || house.childElementCount) return;
  sky.replaceChildren(meadow(season));
  house.dataset.season = season;
  const snow = document.getElementById('title-snow');
  if (snow && !snow.childElementCount) {
    const r = rng(11);
    snow.innerHTML = Array.from({ length: 64 }, () => {
      const size = 4 + r() * 6;
      const fall = 7 + r() * 7;
      return `<i style="--x:${(r() * 100).toFixed(1)}%;--s:${size.toFixed(1)}px;--t:${fall.toFixed(1)}s;--d:-${(r() * fall).toFixed(1)}s;--w:${((r() - 0.5) * 90).toFixed(0)}px"></i>`;
    }).join('');
  }
  const people = RESIDENTS.map((who, i) => {
    const left = pct(who.cx - RESIDENT_W / 2 - VIEW.x, VIEW.w);
    const top = pct(who.foot - RESIDENT_H * 0.9 - VIEW.y, VIEW.h);
    return `<div class="th-who th-${who.role}" style="left:${left};top:${top};width:${pct(RESIDENT_W, VIEW.w)};--i:${i}"><canvas width="240" height="172" aria-hidden="true"></canvas>${who.extra ?? ''}</div>`;
  }).join('');
  house.innerHTML = `${HOUSE_BACK}${people}${HOUSE_FRONT}`;
  for (const [i, canvas] of house.querySelectorAll<HTMLCanvasElement>('canvas').entries()) {
    const who = RESIDENTS[i]!;
    painter.portrait(canvas, who.kind, who.accessory, who.color ?? avatarColor(undefined, who.kind));
  }
}

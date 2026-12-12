// Entry point: wires the game state, HUD, overlay painter, weather and the Phaser scene together.
import Phaser from 'phaser';
import { cellAt } from '../shared/gardening';
import { villageMap } from '../shared/village';
import { Game } from './app';
import { APP_MODE, controlMainWindow, DESKTOP, FRAMELESS } from './desktop';
import { PropsPainter } from './render/props';
import { type Client, VillageScene } from './render/scene';
import { Atmosphere } from './render/weather';
import { applySavedTheme, mountAppSettings } from './ui/app-settings';
import { canvasEl, el } from './ui/dom';
import { createHud } from './ui/hud';

document.documentElement.classList.toggle('app', APP_MODE);
document.documentElement.classList.toggle('desktop', DESKTOP);
document.documentElement.classList.toggle('frameless', FRAMELESS);
if (FRAMELESS) {
  const titlebar = document.getElementById('appTitlebar')!;
  titlebar.hidden = false;
  titlebar.addEventListener('pointerdown', (event) => {
    if (
      event.button === 0 &&
      event.isPrimary &&
      event.target instanceof Element &&
      event.target.closest('[data-window-drag-region]') &&
      !event.target.closest('button')
    ) {
      controlMainWindow('drag');
    }
  });
  document.getElementById('tbMin')!.onclick = () => controlMainWindow('minimize');
  document.getElementById('tbClose')!.onclick = () => controlMainWindow('close');
}
if (APP_MODE) applySavedTheme();

const game = new Game();
const painter = new PropsPainter();
const atmosphere = new Atmosphere(canvasEl('weather'));
const stage = el('stage');

let scene: VillageScene | null = null;
const hud = createHud(
  game,
  painter,
  () => scene?.game.canvas.focus({ preventScroll: true }),
  () => {
    scene?.enter();
    // In the small app window the house is the home screen: go straight in, and stay.
    if (APP_MODE && !game.indoors) game.act('home');
  },
);
if (APP_MODE) mountAppSettings(game);
const client: Client = {
  game,
  painter,
  atmosphere,
  input: hud.input,
  refreshHud: (_now, sky) => hud.refresh(sky),
};
scene = new VillageScene(client);
game.screenOf = (point) => scene!.toScreen(point.x, point.y);

// Canvas keeps alpha cutouts intact across the tested browsers; Phaser 4's WebGL path clipped quads.
// The scene supplies a HiDPI backing store and prefilters the painted character textures.
new Phaser.Game({
  type: Phaser.CANVAS,
  parent: 'field',
  backgroundColor: '#9daf7a',
  width: stage.clientWidth,
  height: stage.clientHeight,
  scale: { mode: Phaser.Scale.NONE },
  input: { keyboard: false },
  scene,
});

// `?test` exposes a read-only-ish handle for automated checks; nothing in the game uses it.
if (!__IOS_SOLO__ && new URLSearchParams(location.search).has('test')) {
  (globalThis as unknown as Window).deckoTest = {
    bounds: { ...villageMap.bounds },
    places: game.places,
    clear: (x, y) => game.isClear(x, y),
    go: (goal, action) => game.go(goal, action),
    get: () =>
      ({
        p: { ...game.p },
        ...game.state,
        slot: game.slot,
        activeRoom: game.activeRoom,
        visibleHomes: scene?.visibleHomes() ?? [],
        visibleHomeTextures: scene?.visibleHomeTextures() ?? [],
        owner: game.owner,
        netStatus: game.netStatus,
        route: game.route.length,
        butterflies: { ...game.butterflies.page },
        idle: game.idle,
        autoWorking: game.autoWorking,
        riding: game.riding,
        pet: game.petShown,
        xp: game.state.xp,
        inHut: game.hut
          ? { status: game.hut.status, acorns: game.hut.acorns.length, cell: game.hut.player.from }
          : null,
        inClimb: game.climb
          ? { status: game.climb.status, y: game.climb.y, rest: game.climb.rest, vine: game.climb.vine >= 0 }
          : null,
        tool: game.tool,
        season: game.season,
        snowPrints: scene?.inspectSnow() ?? 0,
        snowRuts: scene?.inspectSnowRuts() ?? 0,
        waterBursts: game.fx.filter((f) => f.kind === 'water').length,
        friends: game.npcs.map(({ spec, x, y, mode, visible }) => ({
          id: spec.id,
          slot: spec.slot,
          x,
          y,
          mode,
          visible,
        })),
        peers: [...game.peers.values()].map(({ id, name, x, y, busy, sleeping, riding, pet, climb, autoWorking }) => ({
          id,
          name,
          x,
          y,
          busy,
          sleeping,
          riding,
          pet,
          climb,
          autoWorking,
        })),
        cam: scene ? { ...scene.view.cam } : null,
        scale: scene?.zoom ?? 0,
      }) satisfies DeckoTestSnapshot,
    act: (key) => game.act(key),
    hut: () => game.hut,
    climb: () => game.climb,
    sync: () => game.sync(),
    imageSizes: () => scene?.imageSizes() ?? {},
    renderer: () => scene?.rendererName() ?? 'none',
    avatar: () => scene?.inspectPlayer() ?? null,
    houseDecko: () => scene?.inspectHouseDecko() ?? null,
    canLayPath: (point) =>
      game.layout.garden.landAction(game.state.ground, 'path', cellAt(point), game.worldNow())?.op === 'lay',
    groundAt: (point) => game.layout.garden.groundKind(game.state.ground, cellAt(point), game.worldNow()),
    objectAt: (point) => game.layout.garden.objectAt(game.state.ground, cellAt(point))?.kind ?? null,
  };
}

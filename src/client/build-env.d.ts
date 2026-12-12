// Build-time constants, replaced by `scripts/build.ts` for each output target.
declare const __BUILD_TARGET__: 'web' | 'solo' | 'ios';
declare const __IOS_SOLO__: boolean;

// Bun's bundler turns image imports into hashed URLs; the single-file build inlines them as data URLs.
declare module '*.webp' {
  const url: string;
  export default url;
}

interface DeckoTestSnapshot {
  p: { x: number; y: number };
  map?: import('../shared/map-recipe').MapRecipe;
  coins: number;
  start: number;
  paid: number;
  fruit: number;
  fish: number;
  pocket: import('../shared/pocket').Pocket;
  fishing: import('../shared/fishing').Fishing | null;
  ground: import('../shared/gardening').GroundState;
  tool: import('../shared/gardening').Tool;
  waterBursts: number;
  potted: boolean;
  bought: boolean;
  harvest: number;
  kind: string;
  color: string;
  accessory: string;
  roof: string;
  decor: string;
  weather: string;
  season: string;
  snowPrints: number;
  snowRuts: number;
  time: string;
  lowMotion: boolean;
  messages: unknown[];
  slot: number;
  activeRoom: string;
  visibleHomes: number[];
  visibleHomeTextures: (string | null)[];
  owner: string | null;
  netStatus: string;
  route: number;
  butterflies: import('./butterfly-walk').WalkPage;
  idle: 'awake' | 'sleeping' | 'going-home';
  autoWorking: boolean;
  riding: boolean;
  pet: boolean;
  xp: number;
  hunger: number;
  inHut: { status: 'play' | 'caught' | 'escaped'; acorns: number; cell: number } | null;
  inClimb: { status: 'play' | 'done'; y: number; rest: number; vine: boolean } | null;
  friends: { id: string; slot: number; x: number; y: number; mode: string; visible: boolean }[];
  peers: Pick<
    import('../shared/protocol').Presence,
    'id' | 'name' | 'x' | 'y' | 'busy' | 'sleeping' | 'riding' | 'pet' | 'climb' | 'autoWorking'
  >[];
  cam: { x: number; y: number } | null;
  scale: number;
}

interface DeckoTestHandle {
  canLayPath(point: { x: number; y: number }): boolean;
  bounds: Readonly<import('../shared/map').Rect>;
  places: Record<string, { x: number; y: number; label?: string }>;
  clear(x: number, y: number): boolean;
  go(goal: { x: number; y: number }, action?: (() => void) | null): boolean;
  get(): DeckoTestSnapshot;
  act(key?: string | null): void;
  /** The live snake-hut run, for tests that need to set up a chase. */
  hut(): import('../shared/hut').HutRun | null;
  /** The live acorn-tree climb, for tests that need to place the Decko. */
  climb(): import('../shared/climb').ClimbRun | null;
  sync(): void;
  /** Loaded source image sizes; a failed load shows up as Phaser's 64x64 placeholder. */
  imageSizes(): Record<string, { w: number; h: number }>;
  renderer(): 'webgl' | 'canvas' | 'other' | 'none';
  houseDecko(): { x: number; y: number; held: boolean; shadow: boolean; reaction: string } | null;
  avatar(): {
    view: string;
    left: boolean;
    y: number;
    shadowY: number;
    depth: number;
    frame: string;
    width: number;
    faceWidth: number;
    faceTexture: string;
    held: { tool: string; x: number; y: number; rotation: number; behind: boolean } | null;
    cart: boolean;
    /** The chameleon's shown colour, or null when it is not on the head. */
    pet: string | null;
    grabbed: boolean;
    contact: boolean;
    contactLean: number;
  } | null;
  groundAt(point: { x: number; y: number }): import('../shared/gardening').GroundKind;
  objectAt(point: { x: number; y: number }): import('../shared/gardening').GridObject['kind'] | null;
}

interface Window {
  /** Present when the page is opened with `?test`. */
  deckoTest: DeckoTestHandle;
}

declare const __IOS_TEST_PORT__: string;
declare const __GRID_PREVIEW__: boolean;
declare const __UPGRADE_SAVED_ISLANDS__: boolean;

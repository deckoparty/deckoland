// Tuning values shared by the authoritative server and the offline solo mode.

/** One focus session lasts a minute. */
export const FOCUS_MS = 60_000;
export const IDLE_SLEEP_MS = 30_000;
export const IDLE_WALK_HOME_MS = 90_000;
/** Crops mature fourteen seconds after planting. */
export const GROW_MS = 14_000;
/** Coins drip in while focusing: two every five seconds. */
export const COIN_EVERY_MS = 5_000;
export const COINS_PER_TICK = 2;
export const POT_PRICE = 15;
export const STARTING_COINS = 8;
/** A cart is bought once per resident per world and rides at 1.6× walking speed. */
export const CART_PRICE = 60;
export const CART_SPEED = 1.6;

export const MAX_PLAYERS = 6;
export const WORLD_TITLE_MAX_LENGTH = 32;
export const MAX_HISTORY = 40;
export const MAX_SPACES = 64;
export const MAX_CONNECTIONS = 100;

/** A socket must send `join` within this window or be closed. */
export const PENDING_JOIN_MS = 6_500;
/** Token-bucket rate limit: messages in flight and refill per millisecond. */
export const TOKEN_BUCKET = 30;
export const TOKEN_REFILL_PER_MS = 0.015;
export const MAX_MESSAGE_BYTES = 2048;
export const MAX_MOVE_TURNS = 32;
export const CHAT_COOLDOWN_MS = 450;
export const CHAT_MAX_LENGTH = 140;
export const NAME_MAX_LENGTH = 24;

export const ROOM_PATTERN = /^[a-zA-Z0-9_-]{1,32}$/;
export const INVITE_PATTERN = /^[0-9a-f]{32}$/;
export const TOKEN_PATTERN = /^[a-f0-9-]{36}$/;
export const ACTION_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export const PLAYABLE_DECKOS = ['red', 'yellow', 'blue', 'green'] as const;
export type DeckoKind = (typeof PLAYABLE_DECKOS)[number] | 'pink' | 'purple' | 'mint' | 'coral';
export const DECKO_KINDS: readonly DeckoKind[] = ['red', 'yellow', 'blue', 'green', 'pink', 'purple', 'mint', 'coral'];

export type Accessory = 'none' | 'leaf' | 'flower' | 'glasses';
export const ACCESSORIES: readonly Accessory[] = ['none', 'leaf', 'flower', 'glasses'];

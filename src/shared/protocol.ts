// Wire format for the `/village` WebSocket. The server validates every inbound
// message with these schemas; the client imports the inferred types.

import { z } from 'zod';
import { AVATAR_COLOR_PATTERN } from './avatar';
import { carrySchema } from './carry';
import { ACTION_ID_PATTERN, MAX_MOVE_TURNS, PLAYABLE_DECKOS } from './content';
import type { Catches, Fishing } from './fishing';
import type { GroundState } from './gardening';
import { HOME_STYLES, type HomeStyle } from './house-style';
import { type MailResponse, mailOpen, mailSend } from './mail';
import { type MapRecipe, mapRecipeSchema } from './map-recipe';
import type { Pocket } from './pocket';

export const moveFields = z.object({
  x: z.number(),
  y: z.number(),
  /** Intermediate footpoints only when a straight move would cut a corner. */
  via: z
    .array(z.object({ x: z.number(), y: z.number() }))
    .max(MAX_MOVE_TURNS)
    .optional(),
  sleeping: z.boolean().optional(),
  riding: z.boolean().optional(),
  pet: z.boolean().optional(),
  /** Spot on the acorn tree (tile units, y up) while climbing in a shared village. */
  climb: z.object({ x: z.number(), y: z.number() }).optional(),
});

export const jumpMessage = z.object({
  type: z.literal('elevation-jump'),
  sequence: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  from: z.number().int().nonnegative().max(9_999),
  to: z.number().int().nonnegative().max(9_999),
});

export const joinSchema = z.object({
  type: z.literal('join'),
  room: z.string(),
  name: z.string(),
  token: z.string().optional(),
  session: z.string().optional(),
  kind: z.enum(PLAYABLE_DECKOS).optional(),
  color: z.string().regex(AVATAR_COLOR_PATTERN).optional(),
  homeStyle: z.enum(HOME_STYLES).optional(),
  create: z.boolean().optional(),
  title: z.string().optional(),
  resume: z.boolean().optional(),
});

// Only the first resident of a new world can import a solo save. The ordinary
// join path must never turn a failed import into a new empty island.
export const MAX_VILLAGE_IMPORT_BYTES = 1024 * 1024;
export const importVillageSchema = z.object({
  type: z.literal('import-village'),
  room: z.string(),
  name: z.string(),
  title: z.string(),
  kind: z.string().optional(),
  color: z.string().optional(),
  homeStyle: z.enum(HOME_STYLES).optional(),
  account: z.boolean(),
  scope: z.string().optional(),
  map: mapRecipeSchema.nullable(),
  carry: carrySchema,
});
export type ImportVillageMessage = z.infer<typeof importVillageSchema>;

/** Action payloads stay loosely typed here; `applyAction` reports bad fields as a failed result. */
export const actionSchema = z.object({
  type: z.literal('action'),
  id: z.string().regex(ACTION_ID_PATTERN),
  action: z.string(),
  index: z.unknown().optional(),
  rotation: z.unknown().optional(),
  op: z.unknown().optional(),
  x: z.unknown().optional(),
  y: z.unknown().optional(),
  kind: z.unknown().optional(),
  color: z.unknown().optional(),
  accessory: z.unknown().optional(),
  roof: z.unknown().optional(),
  decor: z.unknown().optional(),
  name: z.unknown().optional(),
  food: z.unknown().optional(),
});

export const passkeyMode = z.enum(['register', 'sign-in']);
export const passkeyStart = z.object({ type: z.literal('passkey-start'), mode: passkeyMode });
export const passkeyFinish = z.object({
  type: z.literal('passkey-finish'),
  response: z.object({ id: z.string() }).passthrough(),
});
export type PasskeyMode = z.infer<typeof passkeyMode>;

export const clientMessageSchema = z.discriminatedUnion('type', [
  joinSchema,
  importVillageSchema,
  moveFields.extend({ type: z.literal('move') }),
  jumpMessage,
  z.object({ type: z.literal('chat'), text: z.string() }),
  z.object({ type: z.literal('sync') }),
  actionSchema,
  passkeyStart,
  passkeyFinish,
  mailOpen,
  mailSend,
]);

export const homeOptionSchema = z.string().regex(/^[a-z0-9_-]{1,20}$|^#[a-f0-9]{6}$/);

export const plotIndexSchema = z.number().int().min(0);

export type ClientMessage = z.infer<typeof clientMessageSchema>;
export type JoinMessage = z.infer<typeof joinSchema>;
export type ActionMessage = z.infer<typeof actionSchema>;

// ---- server -> client

export interface SelfState {
  name: string;
  hasPasskey: boolean;
  coins: number;
  bought: boolean;
  potted: boolean;
  harvest: number;
  fruit: number;
  fish: number;
  catches: Catches;
  pocket: Pocket;
  fishing: Fishing | null;
  busyUntil: number;
  focusStarted: number;
  /** Growth: experience (level 1..999 derives from it) and the two needs, 0..100. */
  xp: number;
  affection: number;
  hunger: number;
  autoWorking?: boolean;
  /** Private boundary of the current earning minute; never part of presence. */
  homePaidAt?: number;
  kind: string;
  color: string;
  accessory: string;
  roof: string;
  decor: string;
}

export interface HomeView {
  homeStyle?: HomeStyle;
  slot: number;
  name: string;
  roof: string;
  decor: string;
  potted: boolean;
  busy: boolean;
  busyUntil: number;
}

export interface WorldState {
  title: string;
  rev: number;
  plots: number[];
  ground: GroundState;
  homes: HomeView[];
  serverNow?: number;
}

export interface Presence {
  id: string;
  name: string;
  slot: number;
  kind: string;
  color: string;
  busy: boolean;
  sleeping?: boolean;
  riding?: boolean;
  /** A baby chameleon on the Decko's head (only for a resident who owns one). */
  pet?: boolean;
  /** Climbing the acorn tree: the spot on the tree, so others see the climber there. */
  climb?: { x: number; y: number };
  autoWorking?: boolean;
  accessory: string;
  roof: string;
  decor: string;
  x?: number;
  y?: number;
}

export interface ActionResult {
  id: string;
  ok: boolean;
  message: string;
}

export interface ChatEntry {
  /** Server acceptance time in Unix milliseconds. Old history has no timestamp. */
  sentAt?: number;
  type: 'chat';
  id: string;
  name: string;
  text: string;
}

export type ServerMessage =
  | ({
      type: 'welcome';
      id: string;
      slot: number;
      token: string | null;
      session?: string;
      peers: Presence[];
      messages: ChatEntry[];
      map?: MapRecipe;
      position?: { x: number; y: number };
      serverNow?: number;
    } & {
      self: SelfState;
      world: WorldState;
    })
  | { type: 'elevation-position'; x: number; y: number }
  | { type: 'elevation-jump-result'; sequence: number; ok: boolean; x: number; y: number; hunger: number }
  | { type: 'world'; world: WorldState }
  | ({ type: 'state' | 'result' } & Partial<ActionResult> & { self: SelfState; world?: WorldState; serverNow?: number })
  | ({ type: 'presence' } & Presence)
  | { type: 'leave'; id: string }
  | ChatEntry
  | MailResponse
  | { type: 'effect'; action: string; id: string; actorId: string; name: string; x: number; y: number; index?: number }
  | { type: 'error'; message: string };

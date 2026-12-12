// SQLite-backed persistence for one village Durable Object.
// The whole village (plots, profiles, chat history) is one JSON row; migrations
// are versioned so later schema changes can split account data from village data.

import { z } from 'zod';
import { catchesSchema, fishingSchema } from '../shared/fishing';
import { expandLegacyBeds, groundSchema } from '../shared/gardening';
import { MAX_LEVEL, MAX_STAT, xpAt } from '../shared/growth';
import { readHomeStyle } from '../shared/house-style';
import { LEGACY_CAREER_MAX } from '../shared/income';
import { mapRecipeSchema } from '../shared/map-recipe';
import { pocketSchema, starterPocket } from '../shared/pocket';
import { PLOT_COUNT } from '../shared/village';
import { emptySpace, type Space } from './rules';

type SqlValue = ArrayBuffer | string | number | null;
export interface VillageSql {
  exec<Row extends Record<string, SqlValue>>(query: string, ...bindings: SqlValue[]): { toArray(): Row[] };
}

interface Migration {
  tag: string;
  statements: string[];
}

export const MIGRATIONS: readonly Migration[] = [
  {
    tag: '0001_village_world',
    statements: [
      'CREATE TABLE IF NOT EXISTS village_world (key INTEGER PRIMARY KEY CHECK (key=1), payload TEXT NOT NULL)',
    ],
  },
  {
    tag: '0002_village_letters',
    statements: [
      'CREATE TABLE IF NOT EXISTS village_letters (sequence INTEGER PRIMARY KEY AUTOINCREMENT, recipient TEXT NOT NULL, author TEXT NOT NULL, request_id TEXT NOT NULL, sender TEXT NOT NULL, body TEXT NOT NULL, sent_at INTEGER NOT NULL, unread INTEGER NOT NULL DEFAULT 1, UNIQUE (author, request_id))',
      'CREATE INDEX IF NOT EXISTS village_letters_recipient ON village_letters (recipient, sequence DESC)',
      'CREATE INDEX IF NOT EXISTS village_letters_author ON village_letters (author, sequence DESC)',
    ],
  },
  {
    tag: '0003_village_gifts',
    statements: [
      // Retain delivery keys after the 100-letter inbox rolls over. Never retain the body here.
      'CREATE TABLE IF NOT EXISTS village_gifts (author TEXT NOT NULL, request_id TEXT NOT NULL, recipient TEXT NOT NULL, gift TEXT NOT NULL, PRIMARY KEY (author, request_id))',
    ],
  },
];

export function migrate(sql: VillageSql): void {
  sql.exec('CREATE TABLE IF NOT EXISTS schema_migrations (tag TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)');
  const applied = new Set(
    sql
      .exec<{ tag: string }>('SELECT tag FROM schema_migrations')
      .toArray()
      .map((row) => row.tag),
  );
  for (const migration of MIGRATIONS) {
    if (applied.has(migration.tag)) continue;
    for (const statement of migration.statements) sql.exec(statement);
    sql.exec('INSERT INTO schema_migrations (tag, applied_at) VALUES (?, ?)', migration.tag, Date.now());
  }
}

const receiptSchema = z.object({ id: z.string(), ok: z.boolean(), message: z.string() });

const profileSchema = z.object({
  hash: z.string(),
  account: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
  slot: z.number(),
  name: z.string(),
  passkey: z.object({ id: z.string(), userHandle: z.string(), publicKey: z.string(), counter: z.number() }).optional(),
  passkeySession: z.object({ hash: z.string(), until: z.number() }).optional(),
  kind: z.string(),
  color: z.string().default(''),
  accessory: z.string(),
  roof: z.string(),
  homeStyle: z.unknown().optional().transform(readHomeStyle),
  decor: z.string(),
  coins: z.number(),
  bought: z.boolean(),
  potted: z.boolean(),
  harvest: z.number(),
  fruit: z.number().default(0),
  fish: z.number().default(0),
  catches: catchesSchema.default({}),
  pocket: pocketSchema.default(() => starterPocket()),
  fishing: fishingSchema.nullable().default(null),
  focusStarted: z.number(),
  busyUntil: z.number(),
  paid: z.number(),
  career: z.number().int().min(0).max(LEGACY_CAREER_MAX).optional().catch(undefined),
  xp: z.number().min(0).max(xpAt(MAX_LEVEL)).catch(0),
  affection: z.number().min(0).max(MAX_STAT).catch(50),
  hunger: z.number().min(0).max(MAX_STAT).catch(70),
  growthAt: z.number().nonnegative().catch(0),
  elevationDebits: z
    .array(
      z.object({
        actorId: z.string().max(64),
        sequence: z.number().int().positive(),
        from: z.number().int().nonnegative(),
        to: z.number().int().nonnegative(),
        x: z.number(),
        y: z.number(),
      }),
    )
    .max(12)
    .optional()
    .catch(undefined),
  walkAt: z.number().nonnegative().catch(0),
  homePaidAt: z.number().int().nonnegative().catch(0),
  receipts: z.array(receiptSchema),
});

const spaceSchema = z.object({
  title: z.string().default(''),
  map: z.unknown(),
  rev: z.number(),
  plots: z.array(z.number()),
  ground: groundSchema.optional(),
  profiles: z.array(profileSchema),
  messages: z.array(
    z.object({
      type: z.literal('chat'),
      id: z.string(),
      name: z.string(),
      text: z.string(),
      sentAt: z.number().optional(),
    }),
  ),
});

/** Keeps a stored space usable after the map changes its plot count. */
function normalizePlots(plots: number[]): number[] {
  return Array.from({ length: PLOT_COUNT }, (_, i) => plots[i] ?? 0);
}

export class VillageStore {
  private readonly sql: VillageSql;

  constructor(sql: VillageSql) {
    this.sql = sql;
    migrate(sql);
  }

  read(): Space {
    const row = this.sql.exec<{ payload: string }>('SELECT payload FROM village_world WHERE key=1').toArray()[0];
    if (!row) return emptySpace();
    const parsed = spaceSchema.safeParse(JSON.parse(row.payload));
    if (!parsed.success) {
      console.error('village_world payload failed validation; starting from an empty space', parsed.error.message);
      return emptySpace();
    }
    // Don't overwrite edits on a map this build cannot reconstruct.
    const map = mapRecipeSchema.optional().parse(parsed.data.map);
    const plots = normalizePlots(parsed.data.plots);
    return { ...parsed.data, map, plots, ground: parsed.data.ground ?? expandLegacyBeds(plots) };
  }

  write(space: Space): void {
    this.sql.exec(
      'INSERT INTO village_world (key, payload) VALUES (1, ?) ON CONFLICT(key) DO UPDATE SET payload = excluded.payload',
      JSON.stringify(space),
    );
  }
}

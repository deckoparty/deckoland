import { z } from 'zod';
import { ACTION_ID_PATTERN, MAX_PLAYERS } from './content';
import type { Point } from './map';
import type { Pocket } from './pocket';

// One stackable item per delivery. No coins, progression, pets or permanent tools.
export const GIFT_ITEMS = {
  seeds: 'seeds',
  tree: 'saplings',
  flowers: 'flowers',
  fence: 'fences',
  bench: 'benches',
  mat: 'mats',
  lantern: 'lanterns',
  mailbox: 'mailboxes',
  wood: 'wood',
  stone: 'stone',
} as const satisfies Record<string, keyof Pocket>;
export type Gift = keyof typeof GIFT_ITEMS;

export const LETTER_LENGTH = 240;
export const MAIL_REACH = 56;
export const INBOX_LIMIT = 100;

export function houseMailbox(door: Point): Point {
  // Opposite the flowerpot. Part of the house lot, not an editable ground cell.
  return { x: door.x - 43, y: door.y + 4 };
}

const id = z.string().regex(ACTION_ID_PATTERN);
export const mailOpen = z.object({ type: z.literal('mail-open'), id });
export const mailSend = z.object({
  type: z.literal('mail-send'),
  id,
  slot: z
    .number()
    .int()
    .min(0)
    .max(MAX_PLAYERS - 1),
  text: z.string().max(LETTER_LENGTH * 2),
  gift: z.enum(Object.keys(GIFT_ITEMS) as Gift[]).optional(),
  fromHouse: z
    .number()
    .int()
    .min(0)
    .max(MAX_PLAYERS - 1)
    .optional(),
  dropbox: z.number().int().min(0).max(9999).optional(),
});

export type MailRequest = z.infer<typeof mailOpen> | z.infer<typeof mailSend>;

export interface Letter {
  sequence: number;
  sender: string;
  text: string;
  sentAt: number;
  unread: boolean;
  gift?: Gift | null;
}

export type MailResponse =
  | { type: 'mail-unread'; count: number }
  | { type: 'mail-inbox'; id: string; letters: Letter[] }
  | { type: 'mail-result'; id: string; ok: boolean; message: string };

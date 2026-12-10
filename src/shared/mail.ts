import { z } from 'zod';
import { ACTION_ID_PATTERN, MAX_PLAYERS } from './content';
import type { Point } from './map';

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
  dropbox: z.number().int().min(0).max(9999).optional(),
});

export type MailRequest = z.infer<typeof mailOpen> | z.infer<typeof mailSend>;

export interface Letter {
  sequence: number;
  sender: string;
  text: string;
  sentAt: number;
  unread: boolean;
}

export type MailResponse =
  | { type: 'mail-unread'; count: number }
  | { type: 'mail-inbox'; id: string; letters: Letter[] }
  | { type: 'mail-result'; id: string; ok: boolean; message: string };

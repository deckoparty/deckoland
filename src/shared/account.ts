export const EMAIL_CODE_SECONDS = 600;
export const EMAIL_RESEND_SECONDS = 30;

export interface AccountWorld {
  id: string;
  title: string;
  name: string;
  founder: boolean;
}

export interface SoloWorld {
  id: string;
  title: string;
  revision: number;
}

export interface AccountState {
  /** Google OAuth availability for existing web clients. */
  available: boolean;
  decko?: boolean;
  provider?: 'decko' | 'google';
  scope?: string;
  solo?: SoloWorld[];
  signedIn: boolean;
  worlds: AccountWorld[];
}

export interface AccountWorld {
  id: string;
  title: string;
  name: string;
  founder: boolean;
}

export interface AccountState {
  available: boolean;
  signedIn: boolean;
  worlds: AccountWorld[];
}

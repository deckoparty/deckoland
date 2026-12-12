import { type CloudSave, cloudProfile, cloudSave } from '../shared/solo-cloud';
import { SAVE_CONFLICT } from './solo-save';

const LOST = '계정에 저장하지 못했어요. 창을 닫기 전에 다시 저장하거나 이 기기에 사본을 남겨 주세요.';
export const ACCOUNT_CHANGED = '로그인한 계정이 바뀌었거나 세션이 끝났어요. 같은 계정으로 다시 로그인해 주세요.';

async function request(scope: string, payload: unknown) {
  const body = JSON.stringify(payload);
  return fetch('/api/account/solo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-deckoland-scope': scope },
    body,
    signal: AbortSignal.timeout(10000),
    keepalive: new TextEncoder().encode(body).length < 60000,
  });
}

export async function loadCloud(scope: string, id: string): Promise<CloudSave> {
  const result = await request(scope, { op: 'read', id });
  if (result.status === 401) throw new Error(ACCOUNT_CHANGED);
  if (!result.ok) throw new Error('read');
  const save = cloudSave.parse(await result.json());
  if (save.id !== id) throw new Error('id');
  return save;
}

type Snapshot = Pick<CloudSave, 'title' | 'data'>;

// Only one write may be in flight. A slow response acknowledges its snapshot,
// never edits made since. No server-only island is indexed as a local guest save.
export class CloudSlot {
  issue = '';
  private revision: number;
  private saved: string;
  private pending?: Snapshot;
  private writing?: Promise<void>;

  constructor(
    private scope: string,
    readonly id: string,
    initial?: CloudSave,
  ) {
    this.revision = initial?.revision ?? 0;
    this.saved = initial ? JSON.stringify({ title: initial.title, data: initial.data }) : '';
  }

  get busy() {
    return !!this.writing;
  }

  save(state: unknown, title: string) {
    if (this.issue === SAVE_CONFLICT) return;
    const data = cloudProfile.safeParse(state);
    if (!data.success) {
      this.issue = '마을 데이터를 확인하지 못했어요. 이 기기에 사본을 남겨 주세요.';
      return;
    }
    const snapshot = { title, data: data.data };
    if (!this.writing && JSON.stringify(snapshot) === this.saved && !this.issue) return;
    this.pending = snapshot;
    this.writing ??= this.drain().finally(() => {
      this.writing = undefined;
    });
  }

  async flush() {
    await this.writing;
  }

  private async drain() {
    while (this.pending) {
      const snapshot = this.pending;
      this.pending = undefined;
      const json = JSON.stringify(snapshot);
      if (!this.issue && json === this.saved) continue;
      try {
        const response = await request(this.scope, {
          op: 'save',
          id: this.id,
          revision: this.revision,
          ...snapshot,
        });
        if (!response.ok) {
          this.issue =
            response.status === 409
              ? SAVE_CONFLICT
              : response.status === 401
                ? ACCOUNT_CHANGED
                : response.status === 422
                  ? '한 계정에 혼자 마을을 32개까지 저장할 수 있어요.'
                  : LOST;
          return;
        }
        const { revision } = await response.json();
        if (!Number.isSafeInteger(revision) || revision <= 0) throw new Error('revision');
        this.revision = revision;
        this.saved = json;
        this.issue = '';
      } catch {
        this.issue = LOST;
        return;
      }
    }
  }
}

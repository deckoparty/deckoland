// Each upgrade is bought once per resident per world. The rate is derived, never client supplied.
export const INCOME_MINUTE_MS = 60_000;

const upgrades = [
  { label: '일 배우기', price: 30, rate: 30 },
  { label: '새 자격증 따기', price: 75, rate: 38 },
  { label: '더 좋은 일자리로 옮기기', price: 150, rate: 48 },
] as const;

export const MAX_CAREER = upgrades.length;

export function careerLevel(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MAX_CAREER ? value : 0;
}

export const incomeRate = (level: number): number => upgrades[careerLevel(level) - 1]?.rate ?? 24;
export const nextCareer = (level: number) => upgrades[careerLevel(level)];

export interface IncomeWallet {
  coins: number;
  career: number;
}

/** Returns the last settled minute boundary, leaving any partial minute intact. */
export function settleIncome(wallet: IncomeWallet, since: number, now: number): number {
  if (!since) return 0;
  const minutes = Math.max(0, Math.floor((now - since) / INCOME_MINUTE_MS));
  wallet.coins += minutes * incomeRate(wallet.career);
  return since + minutes * INCOME_MINUTE_MS;
}

export function improveCareer(wallet: IncomeWallet) {
  const next = nextCareer(wallet.career);
  if (!next) return { ok: false, message: '이미 가장 높은 수입을 받고 있어요.' };
  if (wallet.coins < next.price) return { ok: false, message: `${next.price}코인이 필요해요.` };
  wallet.coins -= next.price;
  wallet.career = careerLevel(wallet.career) + 1;
  return { ok: true, message: `이제 1분마다 ${next.rate}코인을 벌어요.` };
}

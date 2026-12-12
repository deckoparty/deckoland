// One coin per full minute at home, regardless of level or legacy career.
export const INCOME_MINUTE_MS = 60_000;
export const BASE_INCOME = 1;

// Retained from the former career system for save compatibility only.
export const LEGACY_CAREER_MAX = 3;
export function retainedCareer(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= LEGACY_CAREER_MAX
    ? value
    : undefined;
}

export const incomeRate = (): number => BASE_INCOME;

export interface IncomeWallet {
  coins: number;
}

/** Returns the last settled minute boundary, leaving any partial minute intact. */
export function settleIncome(wallet: IncomeWallet, since: number, now: number): number {
  if (!since) return 0;
  const minutes = Math.max(0, Math.floor((now - since) / INCOME_MINUTE_MS));
  wallet.coins += minutes * incomeRate();
  return since + minutes * INCOME_MINUTE_MS;
}

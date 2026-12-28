import { TRIP_CURRENCIES, type Currency } from '../data/currencies';
import type { Trip } from '../types';

/** Half a halala rounds the same way for the one who owes and the one who is owed. */
const toHalalas = (amount: number) => (Math.sign(amount) * Math.round(Math.abs(amount) * 100)) / 100 || 0;

/** 1,200 or 66.67: the exact amount, without a needless ".00". */
export function formatAmount(amount: number): string {
  return toHalalas(amount).toLocaleString('en-US', { maximumFractionDigits: 2 });
}

/** The currency a trip's amounts are shown in. Before the trip has one, it's
 * the one this phone is set to. */
export function tripCurrency(trip: Pick<Trip, 'currency'> | undefined, phoneCurrency: Currency): Currency {
  const code = trip?.currency;
  if (!code) return phoneCurrency;
  return TRIP_CURRENCIES.find((c) => c.code === code) ?? { code, name: code, flag: '', symbol: code };
}

/** Who answers for a person's part. Family without an account counts on
 * whoever added them: nobody collects from a child. Everyone else is their own. */
function accountOf(trip: Trip): (id: string) => string {
  const family = new Map((trip.people ?? []).flatMap((p) => (p.source === 'family' && p.addedBy ? [[p.id, p.addedBy]] : [])));
  return (id) => family.get(id) ?? id;
}

/** What one person's own part of the trip costs, their family's included, whoever paid. */
export function ownShare(trip: Trip, personId: string): number {
  const account = accountOf(trip);
  return toHalalas(
    trip.budgetItems.reduce((sum, item) => {
      if (item.splitBetween.length === 0) return item.paidBy && account(item.paidBy) === personId ? sum + item.amount : sum;
      const parts = item.splitBetween.filter((id) => account(id) === personId).length;
      return sum + (item.amount * parts) / item.splitBetween.length;
    }, 0),
  );
}

/** What others still owe me, and what I still owe. Never taken from each other:
 * they are different people, and each is waiting for their own. */
export type WalletSides = { currency: Currency; owedToMe: number; owedByMe: number };

/** Every trip with something still open with anyone. */
export function walletBalances(trips: Trip[], meId: string | undefined, phoneCurrency: Currency): (WalletSides & { trip: Trip })[] {
  if (!meId) return [];
  return trips.flatMap((trip) => {
    const open = openBalances(trip, meId);
    if (open.length === 0) return [];
    const side = (sign: 1 | -1) => toHalalas(open.reduce((sum, b) => sum + Math.max(0, sign * b.net), 0));
    return [{ trip, currency: tripCurrency(trip, phoneCurrency), owedToMe: side(1), owedByMe: side(-1) }];
  });
}

/** The two totals of each currency: riyals and liras don't add up. */
export function walletTotals(trips: Trip[], meId: string | undefined, phoneCurrency: Currency): WalletSides[] {
  const byCode = new Map<string, WalletSides>();
  for (const { currency, owedToMe, owedByMe } of walletBalances(trips, meId, phoneCurrency)) {
    const sum = byCode.get(currency.code);
    byCode.set(currency.code, {
      currency,
      owedToMe: toHalalas((sum?.owedToMe ?? 0) + owedToMe),
      owedByMe: toHalalas((sum?.owedByMe ?? 0) + owedByMe),
    });
  }
  return [...byCode.values()];
}

/** Everyone `meId` still has something to settle with, people who left the trip
 * included. `net` above zero is owed to me, below zero is owed by me. */
export function openBalances(trip: Trip, meId: string): { personId: string; net: number }[] {
  const account = accountOf(trip);
  const net = new Map<string, number>();
  const add = (personId: string, amount: number) => net.set(personId, (net.get(personId) ?? 0) + amount);
  for (const { amount, paidBy, splitBetween } of trip.budgetItems) {
    if (!paidBy || splitBetween.length === 0) continue;
    const share = amount / splitBetween.length;
    const payer = account(paidBy);
    for (const person of splitBetween.map(account)) {
      if (person === payer) continue;
      if (payer === meId) add(person, share);
      else if (person === meId) add(payer, -share);
    }
  }
  for (const { fromId, toId, amount } of trip.settlements ?? []) {
    const [from, to] = [account(fromId), account(toId)];
    if (from === to) continue;
    if (to === meId) add(from, -amount);
    else if (from === meId) add(to, amount);
  }
  return [...net]
    .map(([personId, amount]) => ({ personId, net: toHalalas(amount) }))
    // Under 5 halalas is only what's left from dividing.
    .filter(({ net: amount }) => Math.abs(amount) >= 0.05);
}

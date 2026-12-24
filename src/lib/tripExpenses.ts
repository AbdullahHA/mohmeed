import { TRIP_CURRENCIES, type Currency } from '../data/currencies';
import type { Trip } from '../types';

const toHalalas = (amount: number) => Math.round(amount * 100) / 100;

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

/** What one person's own part of the trip costs, whoever paid. */
export function ownShare(trip: Trip, personId: string): number {
  return toHalalas(
    trip.budgetItems.reduce((sum, item) => {
      if (item.splitBetween.length === 0) return item.paidBy === personId ? sum + item.amount : sum;
      return item.splitBetween.includes(personId) ? sum + item.amount / item.splitBetween.length : sum;
    }, 0),
  );
}

/** Everyone `meId` still has something to settle with, people who left the trip
 * included. `net` above zero is owed to me, below zero is owed by me. */
export function openBalances(trip: Trip, meId: string): { personId: string; net: number }[] {
  const net = new Map<string, number>();
  const add = (personId: string, amount: number) => net.set(personId, (net.get(personId) ?? 0) + amount);
  for (const { amount, paidBy, splitBetween } of trip.budgetItems) {
    if (!paidBy || splitBetween.length === 0) continue;
    const share = amount / splitBetween.length;
    if (paidBy === meId) {
      for (const personId of splitBetween) if (personId !== meId) add(personId, share);
    } else if (splitBetween.includes(meId)) {
      add(paidBy, -share);
    }
  }
  for (const { fromId, toId, amount } of trip.settlements ?? []) {
    if (toId === meId) add(fromId, -amount);
    else if (fromId === meId) add(toId, amount);
  }
  return [...net]
    .map(([personId, amount]) => ({ personId, net: toHalalas(amount) }))
    // Under 5 halalas is only what's left from dividing.
    .filter(({ net: amount }) => Math.abs(amount) >= 0.05);
}

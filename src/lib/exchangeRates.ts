import AsyncStorage from '@react-native-async-storage/async-storage';

const CACHE_PREFIX = 'yalla-nsafer:fx:';
// Free, no-key, broad-coverage endpoint (includes SAR/AED/QAR/KWD/BHD/OMR/EGP,
// which ECB-based feeds like Frankfurter don't carry). Rates refresh daily
// upstream, which is a traveler-currency-converter's normal cadence.
const API_URL = (base: string) => `https://open.er-api.com/v6/latest/${base}`;

export type ExchangeRates = {
  base: string;
  rates: Record<string, number>;
  fetchedAt: number;
  stale: boolean;
};

async function readCache(base: string): Promise<ExchangeRates | null> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_PREFIX + base);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { rates: Record<string, number>; fetchedAt: number };
    return { base, rates: parsed.rates, fetchedAt: parsed.fetchedAt, stale: true };
  } catch {
    return null;
  }
}

/** Offline with no saved rates for `base`: work them out from any other
 * currency's saved rates (base→X = other→X ÷ other→base), newest first. */
async function readCacheViaOther(base: string): Promise<ExchangeRates | null> {
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(CACHE_PREFIX));
    const saved = await Promise.all(keys.map((k) => readCache(k.slice(CACHE_PREFIX.length))));
    const usable = saved
      .filter((c): c is ExchangeRates => !!c && c.rates[base] > 0)
      .sort((a, b) => b.fetchedAt - a.fetchedAt)[0];
    if (!usable) return null;
    const toBase = usable.rates[base];
    const rates = Object.fromEntries(Object.entries(usable.rates).map(([code, r]) => [code, r / toBase]));
    return { base, rates, fetchedAt: usable.fetchedAt, stale: true };
  } catch {
    return null;
  }
}

async function writeCache(base: string, rates: Record<string, number>, fetchedAt: number) {
  try {
    await AsyncStorage.setItem(CACHE_PREFIX + base, JSON.stringify({ rates, fetchedAt }));
  } catch {
    // best-effort cache, fine if it fails
  }
}

/**
 * Fetches live exchange rates for `base` and falls back to the last
 * successfully cached rates for that base (marked `stale: true`) if the
 * network call fails. Returns null only when there is neither a live
 * result nor any cache to fall back to.
 */
export async function fetchExchangeRates(base: string): Promise<ExchangeRates | null> {
  try {
    const response = await fetch(API_URL(base));
    const data = await response.json();
    if (data?.result === 'success' && data?.rates) {
      const fetchedAt = Date.now();
      await writeCache(base, data.rates, fetchedAt);
      return { base, rates: data.rates, fetchedAt, stale: false };
    }
    return (await readCache(base)) ?? (await readCacheViaOther(base));
  } catch {
    return (await readCache(base)) ?? (await readCacheViaOther(base));
  }
}

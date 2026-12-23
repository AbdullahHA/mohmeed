import { supabase } from './supabase';

export type DupCandidate = { id: string; name: string; destination_id: string; latitude: number; longitude: number };
export type DupPair = { a: DupCandidate; b: DupCandidate; distanceM: number };

function normalizeName(name: string) {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

const MAX_DISTANCE_M = 150;

// Real rule: same destination + same normalized name + under 150m apart.
// This is an exact-name match (not fuzzy), which keeps it honest about what
// it actually detects — a spelling variant won't be caught.
export function findDuplicates(places: DupCandidate[]): DupPair[] {
  const pairs: DupPair[] = [];
  const byKey = new Map<string, DupCandidate[]>();
  for (const p of places) {
    if (p.latitude == null || p.longitude == null) continue;
    const key = `${p.destination_id}::${normalizeName(p.name)}`;
    const list = byKey.get(key) ?? [];
    list.push(p);
    byKey.set(key, list);
  }
  for (const group of byKey.values()) {
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const distanceM = haversineMeters(group[i].latitude, group[i].longitude, group[j].latitude, group[j].longitude);
        if (distanceM <= MAX_DISTANCE_M) pairs.push({ a: group[i], b: group[j], distanceM: Math.round(distanceM) });
      }
    }
  }
  return pairs;
}

// Moves everything attached to the duplicate (trip items, recommendations,
// ratings, events, lists, status) to the kept place, then deletes the
// duplicate. One transaction in the database: see migration 0078.
export async function mergePlaces(keeperId: string, duplicateId: string) {
  return supabase.rpc('merge_places', { _keeper_id: keeperId, _duplicate_id: duplicateId });
}

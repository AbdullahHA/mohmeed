import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ImageSourcePropType } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import { destinations as localDestinations, type Destination } from '../data/destinations';
import { places as localPlaces, type Place } from '../data/places';

const CACHE_KEY = 'yalla-nsafer:content-cache:v1';

type ContentCache = { destinations: Destination[]; places: Place[] };

type ContentState = {
  destinations: Destination[];
  places: Place[];
  loading: boolean;
  synced: boolean;
  offline: boolean;
  refresh: () => Promise<void>;
  /** Loads a place someone shared that isn't in the list, and adds it. */
  openSharedPlace: (placeId: string) => Promise<boolean>;
};

const ContentContext = createContext<ContentState | undefined>(undefined);

function mapDestinationRow(row: any): Destination {
  return {
    id: row.id,
    name: row.name,
    country: row.country ?? '',
    tagline: row.tagline,
    image: { uri: row.image_url } as ImageSourcePropType,
    trending: row.trending ?? false,
    bestMonths: row.best_months ?? [],
    whyVisit: row.why_visit ?? '',
    topHotels: row.top_hotels ?? [],
    topRestaurants: row.top_restaurants ?? [],
    interests: row.interests ?? [],
    latitude: row.latitude ?? undefined,
    longitude: row.longitude ?? undefined,
  };
}

// The first places were seeded with "مزدحم الآن" and "هادئ الآن", which nothing
// ever updates, so they'd claim a crowd at 3am. "الافتراضي" is an empty field.
function placeTag(category: string | null): string {
  if (!category || category === 'الافتراضي' || category.endsWith(' الآن')) return '';
  return category;
}

function mapPlaceRow(row: any): Place {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    image: { uri: row.image_url } as ImageSourcePropType,
    rating: Number(row.rating),
    priceLevel: row.price_level,
    category: placeTag(row.category),
    type: row.type ?? 'experiences',
    coordinate: { latitude: row.latitude, longitude: row.longitude },
    website: row.website ?? undefined,
    destinationId: row.destination_id,
  };
}

// The server answers with 1,000 rows at most, however many there are.
const PAGE = 1000;
async function fetchAllPlaces(): Promise<any[]> {
  const rows: any[] = [];
  for (;;) {
    const { data, error } = await supabase
      .from('places')
      .select('*')
      .order('id')
      .range(rows.length, rows.length + PAGE - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return rows;
  }
}

export function ContentProvider({ children }: { children: React.ReactNode }) {
  const [destinations, setDestinations] = useState<Destination[]>(localDestinations);
  const [places, setPlaces] = useState<Place[]>(localPlaces);
  const [loading, setLoading] = useState(true);
  const [synced, setSynced] = useState(false);
  const [offline, setOffline] = useState(false);
  const latestRef = useRef({ destinations, places });
  latestRef.current = { destinations, places };

  const refresh = useCallback(async () => {
    try {
      const [destRes, placeRows] = await Promise.all([
        supabase.from('destinations').select('*').order('sort_order', { ascending: true }),
        fetchAllPlaces(),
      ]);
      if (destRes.error) throw destRes.error;
      let nextDestinations = latestRef.current.destinations;
      let nextPlaces = latestRef.current.places;
      if (destRes.data && destRes.data.length > 0) {
        // Merge rather than replace: a destination only seeded locally (not
        // yet synced to the DB) must not vanish just because other rows exist.
        const liveDestinations = destRes.data.map(mapDestinationRow);
        const liveIds = new Set(liveDestinations.map((d) => d.id));
        nextDestinations = [...liveDestinations, ...localDestinations.filter((d) => !liveIds.has(d.id))];
        setDestinations(nextDestinations);
      }
      if (placeRows.length > 0) {
        // Merge rather than replace: the `places` table only holds what's been admin-seeded
        // or cached from a live Google search, so most bundled places (e.g.
        // a destination nobody has searched in yet) have no DB row at all —
        // replacing the whole list would silently drop them from the app.
        const livePlaces = placeRows.map(mapPlaceRow);
        const liveIds = new Set(livePlaces.map((p) => p.id));
        nextPlaces = [...livePlaces, ...localPlaces.filter((p) => !liveIds.has(p.id))];
        setPlaces(nextPlaces);
      }
      setSynced(true);
      setOffline(false);
      const cache: ContentCache = { destinations: nextDestinations, places: nextPlaces };
      AsyncStorage.setItem(CACHE_KEY, JSON.stringify(cache)).catch(() => {});
    } catch {
      // Network/Supabase unavailable — fall back to the last cached sync (or bundled content).
      setOffline(true);
    } finally {
      setLoading(false);
    }
  }, []);

  const openSharedPlace = useCallback(async (placeId: string) => {
    let { data, error } = await supabase.rpc('open_shared_place', { _id: placeId });
    // A database without migration 0090.
    if (error) ({ data, error } = await supabase.from('places').select('*').eq('id', placeId));
    const row = error ? null : (data as any[] | null)?.[0];
    if (!row) return false;
    const place = mapPlaceRow(row);
    setPlaces((prev) => (prev.some((p) => p.id === place.id) ? prev : [...prev, place]));
    return true;
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(CACHE_KEY);
        if (raw) {
          const cache: ContentCache = JSON.parse(raw);
          if (cache.destinations?.length) setDestinations(cache.destinations);
          if (cache.places?.length) setPlaces(cache.places);
        }
      } catch {
        // Corrupt cache — ignore and keep the bundled fallback.
      }
      refresh();
    })();
  }, [refresh]);

  return (
    <ContentContext.Provider value={{ destinations, places, loading, synced, offline, refresh, openSharedPlace }}>
      {children}
    </ContentContext.Provider>
  );
}

export function useContent() {
  const ctx = useContext(ContentContext);
  if (!ctx) throw new Error('useContent must be used within a ContentProvider');
  return ctx;
}

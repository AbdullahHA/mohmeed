import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ImageSourcePropType } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import { destinations as localDestinations, type Destination } from '../data/destinations';
import { places as localPlaces, type Place } from '../data/places';
import { googleRating, loadPeopleRatings, withPeopleRating, type PeopleRating } from '../lib/placeRatings';
import { NEUTRAL_COVER } from '../lib/tripDestination';
import { useAuth } from './AuthContext';

const CACHE_KEY = 'yalla-nsafer:content-cache:v1';

type ContentCache = { destinations: Destination[]; places: Place[]; hidden?: string[] };

type ContentState = {
  /** What the app offers: without cities the dashboard hid, or their places. */
  destinations: Destination[];
  places: Place[];
  /** With hidden ones this phone knows. For what someone already has: trips, stamps, favourites. */
  allDestinations: Destination[];
  allPlaces: Place[];
  isHiddenCity: (id: string | null | undefined) => boolean;
  /** A city someone already has. A hidden one always has a name here. */
  cityOf: (id: string | null | undefined) => Destination | undefined;
  loading: boolean;
  synced: boolean;
  offline: boolean;
  refresh: () => Promise<void>;
  /** Loads a place someone shared that isn't in the list, and adds it. */
  openSharedPlace: (placeId: string) => Promise<boolean>;
  /** After someone rated a place. */
  reloadRatings: () => Promise<void>;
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
    timezone: row.time_zone ?? undefined,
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
    rating: googleRating(row.id, row.rating),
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

/** The cities the dashboard hid, or null when the answer didn't arrive. */
async function fetchHiddenCities(): Promise<string[] | null> {
  const { data, error } = await supabase.rpc('hidden_destinations');
  if (!error) return (data ?? []) as string[];
  // A database without migration 0093 hides nothing.
  return error.code === 'PGRST202' || error.code === '42883' ? [] : null;
}

export function ContentProvider({ children }: { children: React.ReactNode }) {
  const [allDestinations, setDestinations] = useState<Destination[]>(localDestinations);
  const [listedPlaces, setPlaces] = useState<Place[]>(localPlaces);
  const [people, setPeople] = useState<Map<string, PeopleRating>>(new Map());
  const [hidden, setHidden] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [synced, setSynced] = useState(false);
  const [offline, setOffline] = useState(false);
  const latestRef = useRef({ destinations: allDestinations, places: listedPlaces, hidden });
  latestRef.current = { destinations: allDestinations, places: listedPlaces, hidden };

  const userId = useAuth().session?.user.id;
  const userRef = useRef(userId);
  userRef.current = userId;
  const reloadRatings = useCallback(async () => {
    if (!userId) return setPeople(new Map());
    const found = await loadPeopleRatings();
    if (found && userRef.current === userId) setPeople(found);
  }, [userId]);
  useEffect(() => {
    void reloadRatings();
  }, [reloadRatings]);
  const allPlaces = useMemo(() => listedPlaces.map((p) => withPeopleRating(p, people.get(p.id))), [listedPlaces, people]);

  const refresh = useCallback(async () => {
    try {
      const [destRes, placeRows, hiddenIds] = await Promise.all([
        supabase.from('destinations').select('*').order('sort_order', { ascending: true }),
        fetchAllPlaces(),
        fetchHiddenCities(),
      ]);
      if (destRes.error) throw destRes.error;
      // Staff still get the hidden rows, marked. Everyone else only gets the ids.
      const marked = (destRes.data ?? []).filter((d) => d.is_hidden).map((d) => d.id as string);
      const nextHidden = [...new Set([...(hiddenIds ?? latestRef.current.hidden), ...marked])];
      const isHidden = new Set(nextHidden);
      setHidden(nextHidden);
      let nextDestinations = latestRef.current.destinations;
      let nextPlaces = latestRef.current.places;
      if (destRes.data && destRes.data.length > 0) {
        // Merge rather than replace: a destination only seeded locally (not
        // yet synced to the DB) must not vanish just because other rows exist.
        const liveDestinations = destRes.data.map(mapDestinationRow);
        const liveIds = new Set(liveDestinations.map((d) => d.id));
        // A hidden city no longer comes from the server. What this phone last
        // knew about it stays, for the trips and stamps that have it.
        const kept = nextDestinations.filter((d) => isHidden.has(d.id) && !liveIds.has(d.id));
        kept.forEach((d) => liveIds.add(d.id));
        nextDestinations = [...liveDestinations, ...kept, ...localDestinations.filter((d) => !liveIds.has(d.id))];
        setDestinations(nextDestinations);
      }
      if (placeRows.length > 0) {
        // Merge rather than replace: the `places` table only holds what's been admin-seeded
        // or cached from a live Google search, so most bundled places (e.g.
        // a destination nobody has searched in yet) have no DB row at all —
        // replacing the whole list would silently drop them from the app.
        const livePlaces = placeRows.map(mapPlaceRow);
        const liveIds = new Set(livePlaces.map((p) => p.id));
        const kept = nextPlaces.filter((p) => isHidden.has(p.destinationId) && !liveIds.has(p.id));
        kept.forEach((p) => liveIds.add(p.id));
        nextPlaces = [...livePlaces, ...kept, ...localPlaces.filter((p) => !liveIds.has(p.id))];
        setPlaces(nextPlaces);
      }
      setSynced(true);
      setOffline(false);
      const cache: ContentCache = { destinations: nextDestinations, places: nextPlaces, hidden: nextHidden };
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
          // Older versions kept every number the row had.
          if (cache.places?.length) setPlaces(cache.places.map((p) => ({ ...p, rating: googleRating(p.id, p.rating) })));
          if (cache.hidden) setHidden(cache.hidden);
        }
      } catch {
        // Corrupt cache — ignore and keep the bundled fallback.
      }
      refresh();
    })();
  }, [refresh]);

  const refreshAll = useCallback(async () => {
    await Promise.all([refresh(), reloadRatings()]);
  }, [refresh, reloadRatings]);

  const hiddenCities = useMemo(() => new Set(hidden), [hidden]);
  const destinations = useMemo(() => allDestinations.filter((d) => !hiddenCities.has(d.id)), [allDestinations, hiddenCities]);
  const places = useMemo(() => allPlaces.filter((p) => !hiddenCities.has(p.destinationId)), [allPlaces, hiddenCities]);
  const isHiddenCity = useCallback((id: string | null | undefined) => !!id && hiddenCities.has(id), [hiddenCities]);
  const cityOf = useCallback(
    (id: string | null | undefined): Destination | undefined => {
      const known = allDestinations.find((d) => d.id === id);
      if (known || !id || !hiddenCities.has(id)) return known;
      return {
        id,
        name: 'مدينة غير معروضة',
        country: '',
        tagline: '',
        image: NEUTRAL_COVER,
        bestMonths: [],
        whyVisit: '',
        topHotels: [],
        topRestaurants: [],
        interests: [],
      };
    },
    [allDestinations, hiddenCities]
  );

  return (
    <ContentContext.Provider value={{ destinations, places, allDestinations, allPlaces, isHiddenCity, cityOf, loading, synced, offline, refresh: refreshAll, openSharedPlace, reloadRatings }}>
      {children}
    </ContentContext.Provider>
  );
}

export function useContent() {
  const ctx = useContext(ContentContext);
  if (!ctx) throw new Error('useContent must be used within a ContentProvider');
  return ctx;
}

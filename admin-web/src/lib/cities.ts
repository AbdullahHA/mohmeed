import { supabase } from './supabase';
import { foldArabic } from './foldArabic';

export type City = { id: string; name: string; time_zone: string | null };

export async function fetchCities(): Promise<City[]> {
  const { data } = await supabase.from('destinations').select('id,name,time_zone').order('sort_order');
  return data ?? [];
}

const nameKey = (name: string) => foldArabic(name.replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/\s+/g, ' ')).toLowerCase();

/** The city with this name, however it was spelled. Same rule as findDestinationByName in the app. */
export function findCity(cities: City[], name: string): City | undefined {
  const key = nameKey(name);
  return key ? cities.find((c) => nameKey(c.name) === key) : undefined;
}

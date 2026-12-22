// Live status flags for a place/destination (product-roadmap-brainstorm.md
// item 12, "تنبيهات حالة الأماكن"). Backed by public.place_status_flags
// (supabase/migrations/0072_place_status_flags.sql) — exactly one row per
// place and one per destination, publicly readable. Admins set these from
// the admin-web dashboard; this file only reads.
import { supabase } from './supabase';

export type PlaceStatus = 'open' | 'closing_soon' | 'booking_ending' | 'closed';

export type PlaceStatusFlag = {
  id: string;
  placeId: string | null;
  destinationId: string | null;
  status: PlaceStatus;
  note: string | null;
};

export const PLACE_STATUS_LABELS: Record<PlaceStatus, string> = {
  open: 'مفتوح',
  closing_soon: 'يوشك الإغلاق',
  booking_ending: 'الحجوزات تنتهي قريبًا',
  closed: 'مغلق',
};

function mapRow(row: any): PlaceStatusFlag {
  return {
    id: row.id,
    placeId: row.place_id ?? null,
    destinationId: row.destination_id ?? null,
    status: row.status,
    note: row.note ?? null,
  };
}

/** The active status flag for a single place, or null if none is set. */
export async function fetchPlaceStatusFlag(placeId: string): Promise<PlaceStatusFlag | null> {
  const { data, error } = await supabase
    .from('place_status_flags')
    .select('id,place_id,destination_id,status,note')
    .eq('place_id', placeId)
    .maybeSingle();
  if (error || !data) return null;
  return mapRow(data);
}

/** The active status flag for a single destination, or null if none is set. */
export async function fetchDestinationStatusFlag(destinationId: string): Promise<PlaceStatusFlag | null> {
  const { data, error } = await supabase
    .from('place_status_flags')
    .select('id,place_id,destination_id,status,note')
    .eq('destination_id', destinationId)
    .maybeSingle();
  if (error || !data) return null;
  return mapRow(data);
}

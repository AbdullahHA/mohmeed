import { supabase } from './supabase';

// Matches supabase/migrations/0074_tour_guides.sql. Only approved guides are
// ever listed, so `status` isn't part of it.
export type TourGuideRow = {
  id: string;
  /** The app account behind the guide. Null only on listings from the old web form. */
  applicant_id: string | null;
  full_name: string;
  bio: string;
  destination_id: string;
  languages: string[];
  specialties: string[];
  price_label: string;
  photo_url: string | null;
  rating_avg: number;
  rating_count: number;
};

const GUIDE_COLUMNS =
  'id,applicant_id,full_name,bio,destination_id,languages,specialties,price_label,photo_url,rating_avg,rating_count';

/** Approved guides, best rated first. Signed-in users only (RLS returns none to a guest). */
export async function loadApprovedGuides(destinationId?: string): Promise<TourGuideRow[]> {
  let query = supabase
    .from('tour_guides')
    .select(GUIDE_COLUMNS)
    .eq('status', 'approved');
  if (destinationId) query = query.eq('destination_id', destinationId);
  const { data, error } = await query.order('rating_avg', { ascending: false });
  if (error) throw error;
  return (data ?? []) as TourGuideRow[];
}

/** How many approved guides there are, without downloading them. */
export async function countApprovedGuides(): Promise<number> {
  const { count } = await supabase
    .from('tour_guides')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'approved');
  return count ?? 0;
}

export type GuideStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export type MyGuideApplication = {
  id: string;
  status: GuideStatus;
  full_name: string;
  bio: string;
  destination_id: string;
  languages: string[];
  specialties: string[];
  price_label: string;
  contact: { phone: string; license_number: string | null } | null;
};

/** The signed-in user's own guide application, or null if they never applied. */
export async function loadMyGuideApplication(userId: string): Promise<MyGuideApplication | null> {
  const { data, error } = await supabase
    .from('tour_guides')
    .select('id,status,full_name,bio,destination_id,languages,specialties,price_label,contact:tour_guide_contacts(phone,license_number)')
    .eq('applicant_id', userId)
    .maybeSingle();
  if (error) throw error;
  return data as unknown as MyGuideApplication | null;
}

export async function loadGuide(guideId: string): Promise<TourGuideRow | null> {
  const { data, error } = await supabase.from('tour_guides').select(GUIDE_COLUMNS).eq('id', guideId).maybeSingle();
  if (error) throw error;
  return data as TourGuideRow | null;
}

/** The approved listing of this user, if they are a guide. */
export async function loadApprovedGuideOf(userId: string): Promise<TourGuideRow | null> {
  const { data } = await supabase
    .from('tour_guides')
    .select(GUIDE_COLUMNS)
    .eq('applicant_id', userId)
    .eq('status', 'approved')
    .maybeSingle();
  return data as TourGuideRow | null;
}

/** The approved guide listing behind a user's profile, if they are a guide. */
export async function loadApprovedGuideId(userId: string): Promise<string | null> {
  const { data } = await supabase
    .from('tour_guides')
    .select('id')
    .eq('applicant_id', userId)
    .eq('status', 'approved')
    .maybeSingle();
  return (data?.id as string | undefined) ?? null;
}

/** Turns Arabic-Indic digits, spaces and dashes into a plain phone number. */
export function normalizePhone(raw: string): string {
  return raw
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[\s\-()]/g, '');
}

export function isValidPhone(phone: string): boolean {
  return /^\+?[0-9]{8,15}$/.test(phone);
}

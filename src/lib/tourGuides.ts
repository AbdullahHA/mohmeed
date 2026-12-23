import { supabase } from './supabase';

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

import type { Ionicons } from '@expo/vector-icons';
import type { VisitedVisibility } from '../context/AuthContext';
import { supabase } from './supabase';

export const VISIT_CHOICES: { value: VisitedVisibility; icon: keyof typeof Ionicons.glyphMap; label: string }[] = [
  { value: 'everyone', icon: 'globe-outline', label: 'الكل' },
  { value: 'friends', icon: 'people', label: 'أصدقائي' },
  { value: 'me', icon: 'lock-closed', label: 'أنا بس' },
];

export const visitChoice = (value: VisitedVisibility) => VISIT_CHOICES.find((c) => c.value === value) ?? VISIT_CHOICES[1];

/** Whether I may see where this person has been. The database hides the cities
 * either way; this is for telling «خاصة» from «ما سافر». A database without
 * migration 0095 shows them to everyone. */
export async function canSeeVisits(userId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('can_see_visits', { _user_id: userId });
  return error ? true : data !== false;
}

import { useAuth } from '../context/AuthContext';

/** The country the phone is set to, "SA", or null when it doesn't say. */
function phoneRegion(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale.match(/[-_]([A-Z]{2})\b/)?.[1] ?? null;
  } catch {
    return null;
  }
}

/** Whether the national occasions are this person's own. */
export default function useIsSaudi(): boolean {
  const { profile } = useAuth();
  const countries = [profile?.nationality, profile?.countryOfResidence].filter(Boolean);
  // Nationality is typed by hand: سعودي، السعودية
  return countries.length > 0 ? countries.some((c) => /سعود|saudi/i.test(c!)) : phoneRegion() === 'SA';
}

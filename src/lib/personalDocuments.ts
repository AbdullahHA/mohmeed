import type { Ionicons } from '@expo/vector-icons';
import { COUNTRIES } from '../data/countries';
import { canonicalCountry } from '../data/countryFlags';
import type { Destination } from '../data/destinations';
import { countOf, DAYS } from './arabicCount';
import { formatTripDate, toIsoDate } from './tripDates';
import { findDestinationByName } from './tripDestination';
import type { PersonalDocument, PersonalDocumentKind, Trip } from '../types';

// Shared between PersonalDocumentsScreen (the full list) and the HomeScreen
// expiry banner, so both read "expiring soon" the exact same way — a single
// 90-day threshold, matched against today's date (not the device's cached
// "now" from some earlier render).
export const DOCUMENT_EXPIRY_WARNING_DAYS = 90;

export type DocumentExpiryStatus = 'valid' | 'expiring_soon' | 'expired';

export const DOCUMENT_KIND_META: Record<
  PersonalDocumentKind,
  { label: string; icon: keyof typeof Ionicons.glyphMap }
> = {
  passport: { label: 'جواز سفر', icon: 'book-outline' },
  national_id: { label: 'هوية وطنية', icon: 'card-outline' },
  visa: { label: 'تأشيرة', icon: 'document-outline' },
  insurance: { label: 'تأمين سفر', icon: 'shield-checkmark-outline' },
  other: { label: 'وثيقة أخرى', icon: 'folder-outline' },
};

// Whole days between today and the document's expiry date — negative once
// it's already past. Computed from local midnight so "today" is never
// double-counted as expired a few hours early.
export function daysUntilExpiry(expiryDate: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const expiry = new Date(`${expiryDate}T00:00:00`);
  return Math.round((expiry.getTime() - today.getTime()) / 86400000);
}

export function getDocumentExpiryStatus(expiryDate: string): DocumentExpiryStatus {
  const days = daysUntilExpiry(expiryDate);
  if (days < 0) return 'expired';
  if (days <= DOCUMENT_EXPIRY_WARNING_DAYS) return 'expiring_soon';
  return 'valid';
}

/** Many countries turn away a passport with less than six months left. */
const PASSPORT_MONTHS = 6;

/** Citizens and most residents travel between these without a passport. */
const GULF = ['السعودية', 'الإمارات العربية المتحدة', 'الكويت', 'البحرين', 'قطر', 'عمان'];

/** The trips a passport or a visa matters for. One whose country we don't know
 * is left out: a wrong warning is worse than none. */
export function tripsAbroad(trips: Trip[], destinations: Destination[]): Trip[] {
  return trips.filter((trip) => {
    const country = canonicalCountry(findDestinationByName(destinations, trip.destination)?.country ?? trip.destination);
    return !!country && COUNTRIES.includes(country) && !GULF.includes(country);
  });
}

const isDate = (iso: string) => /^\d{4}-\d{2}-\d{2}$/.test(iso);
const atTen = (iso: string, daysBefore: number) => {
  const date = new Date(`${iso}T10:00:00`);
  date.setDate(date.getDate() - daysBefore);
  return date;
};

/** The first trip ahead that this passport is too short for, or that the
 * document runs out before the end of. */
export function tripNeedingDocument(document: PersonalDocument, trips: Trip[]): Trip | null {
  if (document.kind !== 'passport' && document.kind !== 'visa') return null;
  const today = toIsoDate(new Date());
  return (
    trips
      .filter((t) => isDate(t.startDate) && isDate(t.endDate) && t.endDate >= today)
      .sort((a, b) => a.startDate.localeCompare(b.startDate))
      .find((t) => {
        const until = new Date(`${t.endDate}T00:00:00`);
        if (document.kind === 'passport') until.setMonth(until.getMonth() + PASSPORT_MONTHS);
        return document.expiryDate < toIsoDate(until);
      }) ?? null
  );
}

/** A passport that stops a trip comes first. A visa that ran out may be from an
 * old trip, so it never hides anything else. */
function getUrgentPersonalDocuments(documents: PersonalDocument[], trips: Trip[]): PersonalDocument[] {
  const rank = (d: PersonalDocument) => {
    if (d.kind === 'visa' && daysUntilExpiry(d.expiryDate) < 0) return 3;
    if (!tripNeedingDocument(d, trips)) return 2;
    return d.kind === 'passport' ? 0 : 1;
  };
  return documents
    .filter((d) => getDocumentExpiryStatus(d.expiryDate) !== 'valid' || tripNeedingDocument(d, trips))
    .sort((a, b) => rank(a) - rank(b) || a.expiryDate.localeCompare(b.expiryDate));
}

/** Past this, a document that ran out is one its owner knows about or no longer uses. */
const OLD_AFTER_DAYS = 30;

/** The one document Home shows, and what turns «وثائقي» red. One that ran out
 * over a month ago stays on the documents page, unless it is the passport for a trip ahead. Closing one puts
 * it away only while no trip ahead needs it. */
export function homeDocument(
  documents: PersonalDocument[],
  trips: Trip[],
  isClosed: (document: PersonalDocument) => boolean = () => false
): PersonalDocument | undefined {
  return getUrgentPersonalDocuments(documents, trips).find((d) => {
    const needed = !!tripNeedingDocument(d, trips);
    const recent = daysUntilExpiry(d.expiryDate) >= -OLD_AFTER_DAYS || (d.kind === 'passport' && needed);
    return recent && (needed || !isClosed(d));
  });
}

/** For a document still valid today but too short for a trip ahead: which trip,
 * how long is left and when to renew it. */
export function documentTripNote(document: PersonalDocument, trips: Trip[]): { label: string; note: string } | null {
  const days = daysUntilExpiry(document.expiryDate);
  const trip = days < 0 ? null : tripNeedingDocument(document, trips);
  if (!trip) return null;
  const [short, renew] = document.kind === 'passport' ? ['قصير', 'جدّده'] : ['قصيرة', 'جدّدها'];
  const left = days === 0 ? 'آخر يوم اليوم' : `باقي ${countOf(days, DAYS)}`;
  return {
    label: `${short} على رحلة ${trip.destination}`,
    note: trip.startDate > toIsoDate(new Date()) ? `${left}، ${renew} قبل ${formatTripDate(trip.startDate)}` : left,
  };
}

/** What to say on the home page about a document that needs a look. */
export function documentWarning(document: PersonalDocument, trips: Trip[]): string {
  const days = daysUntilExpiry(document.expiryDate);
  if (days < 0) return `«${document.title}» انتهت صلاحيتها`;
  const trip = tripNeedingDocument(document, trips);
  if (trip) {
    return document.kind === 'passport'
      ? `جوازك باقي عليه أقل من 6 أشهر بعد رحلة ${trip.destination}، وبعض الدول ما تقبله`
      : `«${document.title}» تنتهي قبل ما تخلص رحلة ${trip.destination}`;
  }
  return days === 0 ? `«${document.title}» تنتهي اليوم` : `«${document.title}» تنتهي بعد ${countOf(days, DAYS)}`;
}

/** Only the kind is said: these show on a locked phone. */
export function nextDocumentReminders(documents: PersonalDocument[], trips: Trip[]) {
  const now = Date.now();
  const reminders: { at: Date; title: string; body: string }[] = [];
  for (const document of documents) {
    if (!isDate(document.expiryDate)) continue;
    const { label } = DOCUMENT_KIND_META[document.kind];
    for (const days of [DOCUMENT_EXPIRY_WARNING_DAYS, 30, 7]) {
      reminders.push({
        at: atTen(document.expiryDate, days),
        title: `صلاحية ${label} قربت تنتهي`,
        body: `باقي ${countOf(days, DAYS)} على نهاية الصلاحية. جدّدها بدري.`,
      });
    }
    const trip = tripNeedingDocument(document, trips);
    if (trip) {
      reminders.push({
        at: atTen(trip.startDate, 45),
        title: `تأكد من صلاحية ${label} قبل رحلتك`,
        body:
          document.kind === 'passport'
            ? `الجواز باقي عليه أقل من 6 أشهر بعد رحلة ${trip.destination}، وبعض الدول ما تقبله.`
            : `تنتهي قبل ما تخلص رحلة ${trip.destination}.`,
      });
    }
  }
  // The phone keeps 64 at most, and the trips need them too.
  return reminders
    .filter((r) => r.at.getTime() > now)
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .slice(0, 6);
}

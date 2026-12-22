import type { Ionicons } from '@expo/vector-icons';
import type { PersonalDocument, PersonalDocumentKind } from '../types';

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

export function getUrgentPersonalDocuments(documents: PersonalDocument[]): PersonalDocument[] {
  return documents
    .filter((d) => getDocumentExpiryStatus(d.expiryDate) !== 'valid')
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
}

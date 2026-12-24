import * as ImagePicker from 'expo-image-picker';
import { supabase } from './supabase';
import { toIsoDate } from './tripDates';
import { canSeeDocument, readSavedDocuments, saveDocuments, savePoint } from './savedTripDocuments';
import type { TripDocument, TripDocumentVisibility } from '../types';

export async function pickTripDocumentImage(): Promise<ImagePicker.ImagePickerAsset | null> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85 });
  return result.canceled ? null : (result.assets?.[0] ?? null);
}

/**
 * Uploads to the trip-documents bucket under a path that encodes visibility
 * (shared docs are readable by any trip member, private docs only by their
 * owner, enforced by storage RLS) and returns that path. Call it when saving,
 * with the visibility the document is saved with: a photo uploaded before the
 * choice was final could land where the whole trip can read it.
 */
export async function uploadTripDocumentImage(
  tripId: string,
  ownerId: string,
  visibility: TripDocumentVisibility,
  asset: ImagePicker.ImagePickerAsset
): Promise<string> {
  const response = await fetch(asset.uri);
  const bytes = await response.arrayBuffer();
  const ext = asset.uri.match(/\.([a-z0-9]{1,5})(?:\?|$)/i)?.[1] ?? 'jpg';
  const path =
    visibility === 'private'
      ? `${tripId}/private/${ownerId}/${Date.now()}.${ext}`
      : `${tripId}/shared/${Date.now()}.${ext}`;

  const { error } = await supabase.storage
    .from('trip-documents')
    .upload(path, bytes, { contentType: asset.mimeType ?? 'image/jpeg' });
  if (error) throw error;

  return path;
}

export async function getTripDocumentSignedUrl(path: string): Promise<string | null> {
  const { data, error } = await supabase.storage.from('trip-documents').createSignedUrl(path, 60 * 60);
  if (error || !data) return null;
  return data.signedUrl;
}

const LOCAL_TIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

/** "2026-12-05T14:30": the time printed on the ticket, with no time zone. */
export function toLocalDateTime(date: Date): string {
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${toIsoDate(date)}T${hours}:${minutes}`;
}

/** When a booking starts. Rows saved before the picker existed had the typed
 * time stored in `starts_at` as if it were UTC (three hours off in Riyadh), so
 * the time as typed, kept in `data`, wins when it's there. */
export function documentStartsAt(row: { starts_at: string | null; data?: Record<string, string> | null }): string | null {
  const typed = row.data?.startsAt;
  if (typed && LOCAL_TIME_RE.test(typed)) {
    const date = new Date(typed);
    if (!Number.isNaN(date.getTime())) return date.toISOString();
  }
  return row.starts_at;
}

export function mapDocumentRow(row: any): TripDocument {
  return {
    id: row.id,
    tripId: row.trip_id,
    ownerId: row.owner_id,
    kind: row.kind,
    visibility: row.visibility,
    title: row.title,
    data: row.data ?? {},
    fileUrl: row.file_url,
    startsAt: documentStartsAt(row),
    endsAt: row.ends_at,
    createdAt: new Date(row.created_at).getTime(),
  };
}

/** The trip's documents this person may see, or null when they didn't arrive.
 * What arrives is kept on the phone. */
export async function fetchTripDocuments(userId: string, tripId: string): Promise<TripDocument[] | null> {
  const point = savePoint();
  const { data, error } = await supabase
    .from('trip_documents')
    .select('*')
    .eq('trip_id', tripId)
    .order('created_at', { ascending: false });
  if (error || !data) return null;
  const docs = data.map(mapDocumentRow).filter((doc) => canSeeDocument(doc, userId));
  await saveDocuments(userId, tripId, docs, point);
  return docs;
}

/** From the server, or the copy on the phone. Null when neither has them. */
export async function tripDocumentsAnywhere(userId: string, tripId: string): Promise<TripDocument[] | null> {
  return (await fetchTripDocuments(userId, tripId)) ?? readSavedDocuments(userId, tripId);
}

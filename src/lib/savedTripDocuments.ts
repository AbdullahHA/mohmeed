import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import type { TripDocument } from '../types';

// A trip's documents, kept on the phone for the airport and the plane: the text
// of each one, and the photos already opened. Stored like the personal
// documents (AsyncStorage, which stays out of iCloud backups) and removed on
// signing out, on leaving or deleting the trip, and with the document itself.

const DOCS = 'yalla-nsafer:trip-docs:';
const PHOTO = 'yalla-nsafer:trip-doc-photo:';

const docsKey = (userId: string, tripId: string) => `${DOCS}${userId}:${tripId}`;
const photoKey = (userId: string, tripId: string, docId: string) => `${PHOTO}${userId}:${tripId}:${docId}`;

// Android keeps 6 MB for the whole app and can't read back a bigger piece than
// 2 MB, so a large photo there would push out the saved trips.
const MAX_PHOTO_CHARS = Platform.OS === 'android' ? 1_500_000 : 14_000_000;

// Raised when copies are removed, so an answer still on its way doesn't write
// them back.
let removals = 0;
/** Take before asking the server, and hand it back when saving the answer. */
export const savePoint = () => removals;

export function canSeeDocument(doc: Pick<TripDocument, 'visibility' | 'ownerId'>, userId: string): boolean {
  return doc.visibility === 'shared' || doc.ownerId === userId;
}

async function removeWhere(matches: (key: string) => boolean): Promise<void> {
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter(matches);
    if (keys.length > 0) await AsyncStorage.multiRemove(keys);
  } catch {
    // Unreadable storage has nothing to show either.
  }
}

/** Null when this phone has no copy, which isn't the same as no documents. */
export async function readSavedDocuments(userId: string, tripId: string): Promise<TripDocument[] | null> {
  try {
    const raw = await AsyncStorage.getItem(docsKey(userId, tripId));
    if (!raw) return null;
    return (JSON.parse(raw) as TripDocument[]).filter((doc) => canSeeDocument(doc, userId));
  } catch {
    return null;
  }
}

export async function saveDocuments(userId: string, tripId: string, docs: TripDocument[], point: number): Promise<void> {
  if (point !== removals) return;
  const own = docs.filter((doc) => canSeeDocument(doc, userId));
  const photos = photoKey(userId, tripId, '');
  const wanted = new Set(own.map((doc) => photos + doc.id));
  await AsyncStorage.setItem(docsKey(userId, tripId), JSON.stringify(own)).catch(() => {});
  await removeWhere((key) => key.startsWith(photos) && !wanted.has(key));
}

export async function readSavedPhoto(userId: string, tripId: string, docId: string): Promise<string | null> {
  return AsyncStorage.getItem(photoKey(userId, tripId, docId)).catch(() => null);
}

/** Keeps a photo that was just opened. */
export async function savePhoto(userId: string, doc: TripDocument, url: string): Promise<void> {
  if (!canSeeDocument(doc, userId)) return;
  const point = savePoint();
  try {
    const response = await fetch(url);
    if (!response.ok) return;
    const blob = await response.blob();
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    if (point !== removals || data.length > MAX_PHOTO_CHARS) return;
    await AsyncStorage.setItem(photoKey(userId, doc.tripId, doc.id), data);
  } catch {
    // It opens from the server next time.
  }
}

export async function forgetDocument(userId: string, tripId: string, docId: string): Promise<void> {
  removals += 1;
  const point = savePoint();
  const docs = await readSavedDocuments(userId, tripId);
  if (docs) await saveDocuments(userId, tripId, docs.filter((doc) => doc.id !== docId), point);
}

export async function forgetTripDocuments(userId: string, tripId: string): Promise<void> {
  removals += 1;
  const photos = photoKey(userId, tripId, '');
  await removeWhere((key) => key === docsKey(userId, tripId) || key.startsWith(photos));
}

/** Someone taken out of a trip by its organizer keeps nothing of it either. */
export async function keepDocumentsOnlyOf(userId: string, tripIds: string[]): Promise<void> {
  const own = [`${DOCS}${userId}:`, `${PHOTO}${userId}:`];
  await removeWhere((key) => {
    const prefix = own.find((p) => key.startsWith(p));
    return !!prefix && !tripIds.includes(key.slice(prefix.length).split(':')[0]);
  });
}

/** For signing out: the next person on this phone shouldn't find them. */
export async function forgetAllTripDocuments(): Promise<void> {
  removals += 1;
  await removeWhere((key) => key.startsWith(DOCS) || key.startsWith(PHOTO));
}

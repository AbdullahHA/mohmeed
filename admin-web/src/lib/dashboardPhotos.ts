import { supabase } from './supabase';
import { friendlyDbError } from './friendlyError';
import { shrinkImage } from './shrinkImage';

/** Shrinks a photo, stores it in our own storage, and returns its address. */
export async function storePhoto(photo: Blob, maxSize: number): Promise<string> {
  const small = await shrinkImage(photo, maxSize).catch(() => {
    throw new Error('ما قدرنا نقرأ هذي الصورة. جرّب صورة JPG أو PNG.');
  });
  const path = `${crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage.from('dashboard-photos').upload(path, small, { contentType: 'image/jpeg' });
  if (error) {
    throw new Error(
      /bucket not found/i.test(error.message)
        ? 'رفع الصور يحتاج تحديث قاعدة البيانات. شغّل آخر ملف SQL في Supabase ثم أعد المحاولة.'
        : `تعذّر رفع الصورة. ${friendlyDbError(error)}`
    );
  }
  return supabase.storage.from('dashboard-photos').getPublicUrl(path).data.publicUrl;
}

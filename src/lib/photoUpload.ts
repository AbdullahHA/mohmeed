import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import type { ImagePickerAsset } from 'expo-image-picker';
import { supabase } from './supabase';

// The short side in pixels, so a tall screenshot stays readable. A photo is
// never made bigger than it is.
const SIZES = {
  avatar: { shortSide: 512, quality: 0.8 },
  cover: { shortSide: 900, quality: 0.8 },
  photo: { shortSide: 1200, quality: 0.8 },
  // For a grid of three across.
  small: { shortSide: 400, quality: 0.75 },
  // Small print on a ticket or a passport has to stay clear.
  document: { shortSide: 1800, quality: 0.88 },
} as const;

/** The size it is saved in, picked for what the photo is of. */
export type PhotoKind = keyof typeof SIZES;

/** The longest side after shrinking. Works whichever way the phone was held. */
export function longestSide(width: number, height: number, kind: PhotoKind): number {
  const { shortSide } = SIZES[kind];
  const short = Math.min(width, height);
  // The picker didn't say how big it is.
  if (!(short > 0)) return shortSide * 2;
  return Math.ceil(Math.max(width, height) * Math.min(1, shortSide / short));
}

/** The photo drawn again, smaller: only the picture is left, without where or
 * when it was taken. Throws rather than hand back the original. */
async function shrink(asset: ImagePickerAsset, kind: PhotoKind): Promise<ArrayBuffer> {
  const longest = longestSide(asset.width, asset.height, kind);
  const context = ImageManipulator.manipulate(asset.uri, { maxWidth: longest, maxHeight: longest });
  try {
    const image = await context.renderAsync();
    try {
      const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: SIZES[kind].quality });
      return await (await fetch(saved.uri)).arrayBuffer();
    } finally {
      image.release();
    }
  } finally {
    context.release();
  }
}

/** The only way a photo leaves the phone. `path` has no extension; returns the
 * path it was saved under. */
export async function uploadPhoto(
  bucket: string,
  path: string,
  asset: ImagePickerAsset,
  kind: PhotoKind,
  upsert = false
): Promise<string> {
  const bytes = await shrink(asset, kind);
  const fullPath = `${path}.jpg`;
  const { error } = await supabase.storage.from(bucket).upload(fullPath, bytes, { contentType: 'image/jpeg', upsert });
  if (error) throw error;
  return fullPath;
}

/** Where a post's small copy sits, from the path or the link of the photo.
 * One posted before 1.0.5 has none. */
export const smallCopy = (path: string): string => path.replace(/\.jpg(?=$|\?)/, '_s.jpg');

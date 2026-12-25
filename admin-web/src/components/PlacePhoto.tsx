import { useEffect, useState } from 'react';
import { Glyph } from './IconTile';

// Same colors and icons the app shows for a place without a photo
// (src/components/PlaceImage.tsx). Spelled out so Tailwind finds the classes.
const TILES = {
  food: 'bg-cat-food',
  cafe: 'bg-cat-cafe',
  events: 'bg-cat-events',
  experiences: 'bg-cat-experiences',
  shopping: 'bg-cat-shopping',
  nature: 'bg-cat-nature',
  landmarks: 'bg-cat-landmarks',
  hotels: 'bg-cat-hotels',
};

/** A place's photo, or its type's color and icon when the photo is missing or dead. */
export default function PlacePhoto({ src, type }: { src: string | null; type: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  const known = (type in TILES ? type : 'landmarks') as keyof typeof TILES;

  if (src && !failed) {
    return <img src={src} alt="" onError={() => setFailed(true)} className="h-10 w-10 shrink-0 rounded-md object-cover" />;
  }
  return (
    <span title="ما له صورة شغالة" className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-white ${TILES[known]}`}>
      <Glyph name={known} size={22} />
    </span>
  );
}

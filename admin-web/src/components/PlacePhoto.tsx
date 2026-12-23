import { useEffect, useState } from 'react';

// Same colors and icons the app shows for a place without a photo
// (src/components/PlaceImage.tsx).
const TILES: Record<string, { bg: string; paths: string[] }> = {
  food: { bg: 'bg-cat-food', paths: ['M3 2v7a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2V2', 'M7 2v20', 'M21 15V2a5 5 0 0 0-5 5v6a2 2 0 0 0 2 2h3Zm0 0v7'] },
  cafe: { bg: 'bg-cat-cafe', paths: ['M17 8h1a4 4 0 1 1 0 8h-1', 'M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z', 'M6 2v2M10 2v2M14 2v2'] },
  events: { bg: 'bg-cat-events', paths: ['M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z', 'M3 10h18M8 3v4M16 3v4'] },
  experiences: { bg: 'bg-cat-experiences', paths: ['M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2Z'] },
  shopping: { bg: 'bg-cat-shopping', paths: ['M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z', 'M3 6h18', 'M16 10a4 4 0 0 1-8 0'] },
  nature: { bg: 'bg-cat-nature', paths: ['M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10Z', 'M2 21c0-3 1.9-5.4 5.1-6C9.5 14.5 12 13 13 12'] },
  landmarks: { bg: 'bg-cat-landmarks', paths: ['M5 21V4', 'M5 4h13l-3 4 3 4H5'] },
  hotels: { bg: 'bg-cat-hotels', paths: ['M2 4v16', 'M2 8h18a2 2 0 0 1 2 2v10', 'M2 17h20', 'M6 8v9'] },
};

/** A place's photo, or its type's color and icon when the photo is missing or dead. */
export default function PlacePhoto({ src, type }: { src: string | null; type: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  const tile = TILES[type] ?? TILES.landmarks;

  if (src && !failed) {
    return <img src={src} alt="" onError={() => setFailed(true)} className="h-10 w-10 shrink-0 rounded-md object-cover" />;
  }
  return (
    <span title="ما له صورة شغالة" className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-white ${tile.bg}`}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {tile.paths.map((d) => <path key={d} d={d} />)}
      </svg>
    </span>
  );
}

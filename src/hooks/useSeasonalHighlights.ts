import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { seasonalHighlights as localHighlights, type SeasonalHighlight } from '../data/seasonalHighlights';

/** "لفتات الموسم" for this month, as set in the dashboard. */
export default function useSeasonalHighlights(month: number): SeasonalHighlight[] {
  const [highlights, setHighlights] = useState(localHighlights);

  useEffect(() => {
    let active = true;
    supabase
      .from('seasonal_highlights')
      .select('id,label,image_url,destination_id,months')
      .eq('is_active', true)
      .order('sort_order')
      .then(({ data, error }) => {
        if (!active || error || !data) return;
        setHighlights(
          data.map((row: any) => ({
            id: row.id,
            label: row.label,
            imageUrl: row.image_url,
            destinationId: row.destination_id,
            months: row.months ?? [],
          }))
        );
      });
    return () => {
      active = false;
    };
  }, []);

  return highlights.filter((h) => h.months.length === 0 || h.months.includes(month));
}

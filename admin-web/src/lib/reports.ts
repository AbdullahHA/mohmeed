import { supabase } from './supabase';

export type ReportTab = 'open' | 'reviewed';
export type ReportTable = 'user_reports' | 'community_reports';
/** Null when the count could not be read. */
export type ReportCounts = Record<ReportTab, number | null>;

export async function countReports(table: ReportTable): Promise<ReportCounts> {
  const [open, reviewed] = await Promise.all(
    (['open', 'reviewed'] as const).map((status) =>
      supabase.from(table).select('id', { count: 'exact', head: true }).eq('status', status)
    )
  );
  return { open: open.count, reviewed: reviewed.count };
}

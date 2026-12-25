import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { HANDLED_READ_HEADER, supabase } from '../lib/supabase';
import { downloadCsv } from '../lib/csv';
import DataTable, { type DataTableColumn } from '../components/DataTable';
import { StatusBadge, type FlagStatus } from '../components/StatusFlagEditor';

type Row = { id: string; name: string; country: string; tagline: string; image_url: string; is_hidden?: boolean; status?: FlagStatus; statusEnds?: string | null };

const COLUMNS = 'id,name,country,tagline,image_url';

export default function Destinations() {
  const navigate = useNavigate();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [flaggedOnly, setFlaggedOnly] = useState(false);

  const load = async () => {
    const readDestinations = async (): Promise<Row[]> => {
      const withHidden = await supabase
        .from('destinations')
        .select(`${COLUMNS},is_hidden`)
        .setHeader(HANDLED_READ_HEADER, '1')
        .order('sort_order', { ascending: true });
      if (!withHidden.error) return withHidden.data;
      // The older columns until 0093_release_103b.sql is run.
      const { data } = await supabase.from('destinations').select(COLUMNS).order('sort_order', { ascending: true });
      return data ?? [];
    };
    const [destinations, { data: flags }] = await Promise.all([
      readDestinations(),
      supabase.from('place_status_flags').select('destination_id,status,expires_at').not('destination_id', 'is', null),
    ]);
    const flagByDestination: Record<string, { status: FlagStatus; expires_at: string | null }> = {};
    (flags ?? []).forEach((f) => (flagByDestination[f.destination_id] = f));
    setRows(destinations.map((d) => ({ ...d, status: flagByDestination[d.id]?.status, statusEnds: flagByDestination[d.id]?.expires_at })));
  };

  useEffect(() => {
    load();
  }, []);

  const visibleRows = useMemo(() => (flaggedOnly ? (rows ?? []).filter((d) => !!d.status) : rows), [rows, flaggedOnly]);

  const columns: DataTableColumn<Row>[] = [
    {
      key: 'name',
      label: 'الوجهة',
      sortValue: (d) => d.name,
      render: (d) => (
        <div className="flex items-center gap-3">
          <img src={d.image_url} alt="" className="h-10 w-10 shrink-0 rounded-md object-cover" />
          <span className="font-bold text-foreground">{d.name}</span>
          {d.is_hidden ? <span className="badge bg-muted text-muted-foreground">مخفية</span> : null}
        </div>
      ),
    },
    { key: 'country', label: 'الدولة', sortValue: (d) => d.country, render: (d) => d.country },
    { key: 'tagline', label: 'الوصف القصير', className: 'text-muted-foreground', render: (d) => d.tagline },
    {
      key: 'status',
      label: 'الحالة',
      render: (d) =>
        d.status ? (
          <StatusBadge status={d.status} expiresAt={d.statusEnds ?? null} />
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        ),
    },
  ];

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-foreground">الوجهات</h1>
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={() => setFlaggedOnly((v) => !v)}
            className={`rounded-lg whitespace-nowrap border px-4 py-2 text-xs font-bold transition-colors ${
              flaggedOnly ? 'border-gold bg-gold-soft text-gold-ink' : 'border-border text-foreground hover:bg-muted'
            }`}
          >
            {flaggedOnly ? 'عرض الكل' : 'عرض المحدَّد عليها حالة فقط'}
          </button>
          <button
            onClick={() =>
              downloadCsv(
                'destinations',
                rows ?? [],
                [
                  { key: 'id', label: 'المعرّف' },
                  { key: 'name', label: 'الاسم' },
                  { key: 'country', label: 'الدولة' },
                  { key: 'tagline', label: 'الوصف القصير' },
                ]
              )
            }
            disabled={!rows || rows.length === 0}
            className="rounded-lg whitespace-nowrap border border-border px-4 py-2 text-xs font-bold text-foreground transition-colors hover:bg-muted disabled:opacity-50"
          >
            تصدير CSV
          </button>
          <button
            onClick={() => navigate('/destinations/new')}
            className="rounded-lg whitespace-nowrap bg-primary px-4 py-2 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary/90"
          >
            + وجهة جديدة
          </button>
        </div>
      </div>
      <DataTable
        columns={columns}
        rows={visibleRows}
        rowKey={(d) => d.id}
        onRowClick={(d) => navigate(`/destinations/${d.id}`)}
        emptyMessage={flaggedOnly ? 'ما فيه وجهات عليها حالة حاليًا' : 'ما فيه وجهات بعد'}
        searchPlaceholder="بحث بالاسم أو الدولة..."
        searchFields={(d) => [d.name, d.country, d.tagline]}
      />
    </div>
  );
}

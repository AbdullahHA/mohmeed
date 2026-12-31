import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { downloadCsv } from '../lib/csv';
import { logAction } from '../lib/auditLog';
import { useConfirm } from '../context/ConfirmContext';
import DataTable, { type DataTableColumn } from '../components/DataTable';
import ImportFromGooglePlaces from '../components/ImportFromGooglePlaces';
import PlacePhoto from '../components/PlacePhoto';
import { fetchAll } from '../lib/fetchAll';
import { findDuplicates, mergePlaces, type DupPair } from '../lib/placeDuplicates';
import { StatusBadge, type FlagStatus } from '../components/StatusFlagEditor';
import { friendlyDbError } from '../lib/friendlyError';
import { countOf, PLACES } from '../lib/arabicCount';
import { PLACE_DELETE_NOTE } from '../lib/deleteNotes';

type Row = {
  id: string;
  name: string;
  image_url: string;
  destination_id: string;
  type: string;
  rating: number;
  updated_at: string;
  latitude: number;
  longitude: number;
  /** Missing until 0090_release_102.sql is run. */
  visible_to_all?: boolean;
  status?: FlagStatus;
  statusEnds?: string | null;
};

const TYPE_LABELS: Record<string, string> = {
  food: 'مطاعم',
  cafe: 'كافيهات',
  events: 'فعاليات',
  experiences: 'تجارب',
  shopping: 'تسوّق',
  nature: 'طبيعة',
  landmarks: 'معالم',
  hotels: 'فنادق',
};

export default function Places() {
  const navigate = useNavigate();
  const confirm = useConfirm();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [destNames, setDestNames] = useState<Record<string, string>>({});
  const [importOpen, setImportOpen] = useState(false);
  const [merging, setMerging] = useState<string | null>(null);
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);

  const load = async () => {
    const [data, { data: destinations }, { data: flags }] = await Promise.all([
      fetchAll((from, to) =>
        supabase
          .from('places')
          .select('*')
          .order('updated_at', { ascending: false })
          .order('id')
          .range(from, to)
      ),
      supabase.from('destinations').select('id,name'),
      supabase.from('place_status_flags').select('place_id,status,expires_at').not('place_id', 'is', null),
    ]);
    const names: Record<string, string> = {};
    (destinations ?? []).forEach((d: any) => (names[d.id] = d.name));
    setDestNames(names);
    const flagByPlace: Record<string, { status: FlagStatus; expires_at: string | null }> = {};
    (flags ?? []).forEach((f) => (flagByPlace[f.place_id] = f));
    setRows(data.map((p) => ({ ...p, status: flagByPlace[p.id]?.status, statusEnds: flagByPlace[p.id]?.expires_at })));
  };

  useEffect(() => {
    load();
  }, []);

  const duplicates = useMemo(() => (rows ? findDuplicates(rows) : []), [rows]);

  const merge = async (pair: DupPair, keep: 'a' | 'b') => {
    const keeper = keep === 'a' ? pair.a : pair.b;
    const loser = keep === 'a' ? pair.b : pair.a;
    if (!(await confirm({ title: `دمج "${loser.name}" داخل "${keeper.name}"؟`, description: 'ما ينرجع.', confirmLabel: 'دمج', destructive: true }))) return;
    setMerging(pair.a.id + pair.b.id);
    setBulkError(null);
    const { error } = await mergePlaces(keeper.id, loser.id);
    if (error) {
      setMerging(null);
      setBulkError(`ما اندمج المكانان ولا انحذف شي: ${friendlyDbError(error)}`);
      return;
    }
    logAction({ type: 'content', action: 'دمج مكانين مكررين', target: `${loser.name} ← ${keeper.name}` });
    setMerging(null);
    load();
  };

  const columns: DataTableColumn<Row>[] = [
    {
      key: 'name',
      label: 'المكان',
      sortValue: (p) => p.name,
      render: (p) => (
        <div className="flex items-center gap-3">
          <PlacePhoto src={p.image_url} type={p.type} />
          <span className="font-bold text-foreground">{p.name}</span>
          {p.visible_to_all === false ? <span className="badge bg-muted text-muted-foreground">خاص باللي فتحه</span> : null}
        </div>
      ),
    },
    { key: 'type', label: 'النوع', render: (p) => TYPE_LABELS[p.type] ?? p.type },
    { key: 'destination', label: 'الوجهة', render: (p) => destNames[p.destination_id] ?? p.destination_id },
    {
      key: 'rating',
      label: 'التقييم',
      className: 'num',
      sortValue: (p) => p.rating,
      render: (p) =>
        p.rating > 0 ? (
          <span className="inline-flex items-center gap-1">
            <span>{p.rating}</span>
            <span className="text-gold-ink">★</span>
          </span>
        ) : (
          <span className="text-muted-foreground">بدون</span>
        ),
    },
    {
      key: 'status',
      label: 'الحالة',
      render: (p) =>
        p.status ? (
          <StatusBadge status={p.status} expiresAt={p.statusEnds ?? null} />
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        ),
    },
    {
      key: 'updated_at',
      label: 'آخر تحديث',
      className: 'num text-xs text-muted-foreground',
      sortValue: (p) => new Date(p.updated_at).getTime(),
      render: (p) => new Date(p.updated_at).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn'),
    },
  ];

  const visibleRows = useMemo(() => (flaggedOnly ? (rows ?? []).filter((p) => !!p.status) : rows), [rows, flaggedOnly]);

  const bulkDelete = async (selectedRows: Row[], clearSelection: () => void) => {
    setBulkError(null);
    if (!(await confirm({ title: `حذف ${countOf(selectedRows.length, PLACES)} نهائيًا؟`, description: PLACE_DELETE_NOTE, confirmLabel: 'حذف', destructive: true }))) return;
    const { error: deleteError } = await supabase
      .from('places')
      .delete()
      .in('id', selectedRows.map((r) => r.id));
    if (deleteError) {
      setBulkError(friendlyDbError(deleteError));
      return;
    }
    logAction({ type: 'content', action: 'حذف أماكن (دفعة)', target: selectedRows.map((r) => r.name).join('، ') });
    clearSelection();
    load();
  };

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-foreground">الأماكن</h1>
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
                'places',
                rows ?? [],
                [
                  { key: 'id', label: 'المعرّف' },
                  { key: 'name', label: 'الاسم' },
                  { key: 'type', label: 'النوع' },
                  { key: 'destination_id', label: 'الوجهة' },
                ]
              )
            }
            disabled={!rows || rows.length === 0}
            className="rounded-lg whitespace-nowrap border border-border px-4 py-2 text-xs font-bold text-foreground transition-colors hover:bg-muted disabled:opacity-50"
          >
            تصدير CSV
          </button>
          <button
            onClick={() => setImportOpen(true)}
            className="rounded-lg whitespace-nowrap border border-border px-4 py-2 text-xs font-bold text-foreground transition-colors hover:bg-muted"
          >
            استيراد من Google Places
          </button>
          <button
            onClick={() => navigate('/places/new')}
            className="rounded-lg whitespace-nowrap bg-primary px-4 py-2 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary/90"
          >
            + مكان جديد
          </button>
        </div>
      </div>

      {duplicates.length > 0 ? (
        <div className="mb-6 rounded-md border border-gold/40 bg-gold-soft p-4">
          <div className="mb-2 text-xs font-bold text-gold-ink">{duplicates.length} تكرارات محتملة (نفس الاسم ونفس الوجهة وأقل من 150م)</div>
          <div className="flex flex-col gap-2">
            {duplicates.map((pair) => {
              const busy = merging === pair.a.id + pair.b.id;
              return (
                <div key={pair.a.id + pair.b.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-card p-2.5 text-xs">
                  <span className="text-foreground">
                    {pair.a.name} <span className="text-muted-foreground">({destNames[pair.a.destination_id]})</span> — متباعدين {pair.distanceM}م
                  </span>
                  <div className="flex gap-2">
                    <button
                      onClick={() => merge(pair, 'a')}
                      disabled={busy}
                      className="rounded-sm whitespace-nowrap border border-border px-2.5 py-1 font-bold text-foreground transition-colors hover:bg-muted disabled:opacity-50"
                    >
                      الاحتفاظ بالأول
                    </button>
                    <button
                      onClick={() => merge(pair, 'b')}
                      disabled={busy}
                      className="rounded-sm whitespace-nowrap border border-border px-2.5 py-1 font-bold text-foreground transition-colors hover:bg-muted disabled:opacity-50"
                    >
                      الاحتفاظ بالثاني
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {bulkError ? <p className="mb-3 text-sm text-destructive">{bulkError}</p> : null}

      <DataTable
        columns={columns}
        rows={visibleRows}
        rowKey={(p) => p.id}
        onRowClick={(p) => navigate(`/places/${p.id}`)}
        emptyMessage={flaggedOnly ? 'ما فيه أماكن عليها حالة حاليًا' : 'ما فيه أماكن بعد'}
        searchPlaceholder="بحث بالاسم أو النوع أو الوجهة..."
        searchFields={(p) => [p.name, TYPE_LABELS[p.type] ?? p.type, destNames[p.destination_id]]}
        selectable
        bulkActions={[{ label: 'حذف المحدد', onClick: bulkDelete, destructive: true }]}
      />

      {importOpen ? <ImportFromGooglePlaces onClose={() => setImportOpen(false)} /> : null}
    </div>
  );
}

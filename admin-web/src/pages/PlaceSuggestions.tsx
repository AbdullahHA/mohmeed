import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { HANDLED_READ_HEADER, supabase } from '../lib/supabase';
import { fetchAll } from '../lib/fetchAll';
import { foldArabic } from '../lib/foldArabic';
import { friendlyDbError } from '../lib/friendlyError';
import { logAction } from '../lib/auditLog';
import { answerSuggestion } from '../lib/placeSuggestions';
import { ANSWERS_SUGGESTIONS, canAccess } from '../lib/roles';
import { usePreviewRole } from '../context/PreviewRoleContext';
import { useConfirm } from '../context/ConfirmContext';
import { useToast } from '../context/ToastContext';
import DataTable, { type DataTableColumn } from '../components/DataTable';

type Suggestion = {
  id: string;
  profile_id: string;
  name: string;
  city: string;
  destination_id: string | null;
  why: string | null;
  status: 'pending' | 'accepted' | 'rejected';
  created_at: string;
};
type City = { id: string; name: string };
type MissedSearch = { words: string; times: number; last_at: string };
type Tab = 'suggestions' | 'searches';

const TABS: { key: Tab; label: string }[] = [
  { key: 'suggestions', label: 'اقتراحات الأماكن' },
  { key: 'searches', label: 'وش يدورون وما يلقون' },
];

const PRIMARY =
  'rounded-lg whitespace-nowrap bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 max-sm:min-h-11';

const formatDay = (iso: string) => new Date(iso).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn');

export default function PlaceSuggestions() {
  const { displayRole } = usePreviewRole();
  const canAnswer = ANSWERS_SUGGESTIONS.includes(displayRole);
  const [chosen, setChosen] = useState<Tab>('suggestions');
  const tab = canAnswer ? chosen : 'searches';

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-bold text-foreground">اقتراحات الناس</h1>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">
          {tab === 'suggestions'
            ? 'أماكن اقترحها الناس من التطبيق. القبول يفتح لك نموذج المكان، وما يطلع شي للناس إلا بعد ما تكمله وتحفظه.'
            : 'كلمات بحثوا عنها في التطبيق وما طلع لهم شي، والأكثر أول. محفوظة بدون اسم اللي بحث.'}
        </p>
      </div>

      {canAnswer ? (
        <div className="mb-4 flex flex-wrap gap-2">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setChosen(t.key)}
              aria-pressed={tab === t.key}
              className={`rounded-lg whitespace-nowrap border px-4 py-2 text-xs font-bold transition-colors ${
                tab === t.key ? 'border-primary bg-secondary text-primary-ink' : 'border-border text-foreground hover:bg-muted'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      ) : null}

      {tab === 'suggestions' ? <Suggestions /> : <MissedSearches canClear={canAnswer} canAdd={canAccess(displayRole, '/places')} />}
    </div>
  );
}

function LoadFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" className="surface-card mb-4 flex items-center justify-between gap-3 p-4 text-sm text-destructive">
      <span>ما قدرنا نحمّل القائمة.</span>
      <button type="button" onClick={onRetry} className="shrink-0 font-bold underline">
        إعادة المحاولة
      </button>
    </div>
  );
}

async function readSuggestions() {
  const [rows, { data: cities }] = await Promise.all([
    fetchAll<Suggestion>((from, to) =>
      supabase
        .from('place_suggestions')
        .select('id,profile_id,name,city,destination_id,why,status,created_at')
        .order('created_at')
        .order('id')
        .range(from, to)
        .setHeader(HANDLED_READ_HEADER, '1')
    ),
    supabase.from('destinations').select('id,name'),
  ]);
  const ids = [...new Set(rows.map((r) => r.profile_id))];
  const { data: people } = ids.length ? await supabase.from('profiles').select('id,name').in('id', ids) : { data: [] };
  return { rows, cities: (cities ?? []) as City[], names: new Map((people ?? []).map((p) => [p.id as string, p.name as string])) };
}

function Suggestions() {
  const navigate = useNavigate();
  const confirm = useConfirm();
  const { showToast } = useToast();
  const [loaded, setLoaded] = useState<Awaited<ReturnType<typeof readSuggestions>> | null>(null);
  const [failed, setFailed] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const load = () => setVersion((v) => v + 1);

  useEffect(() => {
    let active = true;
    readSuggestions().then(
      (result) => {
        if (!active) return;
        setFailed(false);
        setLoaded(result);
      },
      () => {
        if (active) setFailed(true);
      }
    );
    return () => {
      active = false;
    };
  }, [version]);

  const cityOf = (r: Suggestion) =>
    loaded?.cities.find((c) => c.id === r.destination_id) ?? loaded?.cities.find((c) => foldArabic(c.name) === foldArabic(r.city));

  const accept = (r: Suggestion) =>
    navigate('/places/new', {
      state: { name: r.name, destination_id: cityOf(r)?.id ?? '', suggestion: { id: r.id, name: r.name, city: r.city, why: r.why } },
    });

  const reject = async (r: Suggestion) => {
    if (!(await confirm({ title: `رفض اقتراح "${r.name}"؟`, confirmLabel: 'رفض', destructive: true }))) return;
    setBusyId(r.id);
    const result = await answerSuggestion(r.id, 'rejected');
    setBusyId(null);
    if (typeof result === 'object') {
      showToast(`ما قدرنا نرفض الاقتراح: ${result.error}`);
      return;
    }
    if (result === 'saved') logAction({ type: 'content', action: 'رفض اقتراح مكان', target: `${r.name} — ${r.city}` });
    showToast(result === 'saved' ? 'انرفض الاقتراح' : 'الاقتراح انحذف مع حساب صاحبه');
    load();
  };

  const nameColumn: DataTableColumn<Suggestion> = {
    key: 'name',
    label: 'المكان',
    render: (r) => (
      <div>
        <div className="font-bold">{r.name}</div>
        {r.why ? <div className="mt-0.5 text-xs leading-5 text-muted-foreground">{r.why}</div> : null}
      </div>
    ),
  };
  const byColumn: DataTableColumn<Suggestion> = {
    key: 'by',
    label: 'من',
    className: 'text-xs text-muted-foreground',
    render: (r) => `${loaded?.names.get(r.profile_id) ?? 'حساب غير معروف'} · ${formatDay(r.created_at)}`,
  };

  const pendingColumns: DataTableColumn<Suggestion>[] = [
    nameColumn,
    {
      key: 'city',
      label: 'المدينة',
      render: (r) => (
        <div className="flex flex-wrap items-center gap-2">
          {r.city}
          {cityOf(r) ? null : <span className="badge bg-gold-soft text-gold-ink">مو في التطبيق</span>}
        </div>
      ),
    },
    byColumn,
    {
      key: 'actions',
      label: '',
      render: (r) => (
        <div className="flex gap-2">
          <button onClick={() => accept(r)} disabled={busyId === r.id} className={PRIMARY}>
            قبول وتعبئة المكان
          </button>
          <button onClick={() => reject(r)} disabled={busyId === r.id} className="btn-danger-sm">
            رفض
          </button>
        </div>
      ),
    },
  ];
  const answeredColumns: DataTableColumn<Suggestion>[] = [
    nameColumn,
    { key: 'city', label: 'المدينة', render: (r) => r.city },
    byColumn,
    {
      key: 'status',
      label: 'الحالة',
      render: (r) => (
        <span className={`badge ${r.status === 'accepted' ? 'bg-success-soft text-success-ink' : 'bg-muted text-muted-foreground'}`}>
          {r.status === 'accepted' ? 'انضاف' : 'مرفوض'}
        </span>
      ),
    },
  ];

  const pending = loaded?.rows.filter((r) => r.status === 'pending') ?? null;
  // Newest first: these are only looked back at.
  const answered = loaded?.rows.filter((r) => r.status !== 'pending').reverse() ?? [];

  return (
    <>
      {failed ? <LoadFailed onRetry={load} /> : null}
      {failed && !loaded ? null : (
        <DataTable columns={pendingColumns} rows={pending} rowKey={(r) => r.id} emptyMessage="ما فيه اقتراحات تنتظرك" />
      )}
      {answered.length > 0 ? (
        <>
          <h2 className="mt-8 mb-3 text-sm font-bold text-foreground">اقتراحات سابقة</h2>
          <DataTable columns={answeredColumns} rows={answered} rowKey={(r) => r.id} />
        </>
      ) : null}
    </>
  );
}

function MissedSearches({ canClear, canAdd }: { canClear: boolean; canAdd: boolean }) {
  const navigate = useNavigate();
  const confirm = useConfirm();
  const { showToast } = useToast();
  const [rows, setRows] = useState<MissedSearch[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busyWords, setBusyWords] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const load = () => setVersion((v) => v + 1);

  useEffect(() => {
    let active = true;
    fetchAll<MissedSearch>((from, to) =>
      supabase
        .from('missed_searches')
        .select('words,times,last_at')
        .order('times', { ascending: false })
        .order('last_at', { ascending: false })
        .order('words')
        .range(from, to)
        .setHeader(HANDLED_READ_HEADER, '1')
    ).then(
      (result) => {
        if (!active) return;
        setFailed(false);
        setRows(result);
      },
      () => {
        if (active) setFailed(true);
      }
    );
    return () => {
      active = false;
    };
  }, [version]);

  const remove = async (r: MissedSearch) => {
    if (
      !(await confirm({
        title: `حذف «${r.words}» من القائمة؟`,
        description: 'ترجع تطلع هنا لو أحد بحث عنها مرة ثانية وما لقاها.',
        confirmLabel: 'حذف',
        destructive: true,
      }))
    )
      return;
    setBusyWords(r.words);
    const { data, error } = await supabase.from('missed_searches').delete().eq('words', r.words).select('words');
    setBusyWords(null);
    if (error) {
      showToast(`ما قدرنا نحذفها: ${friendlyDbError(error)}`);
      return;
    }
    if (data.length) logAction({ type: 'content', action: 'حذف كلمة من البحث الناقص', target: r.words });
    showToast(data.length ? 'انحذفت' : 'محذوفة من قبل');
    load();
  };

  const columns: DataTableColumn<MissedSearch>[] = [
    { key: 'words', label: 'وش كتبوا', render: (r) => <span className="font-bold">{r.words}</span> },
    { key: 'times', label: 'كم مرة', className: 'num', sortValue: (r) => r.times, render: (r) => r.times },
    {
      key: 'last',
      label: 'آخر مرة',
      className: 'num text-xs text-muted-foreground',
      sortValue: (r) => new Date(r.last_at).getTime(),
      render: (r) => formatDay(r.last_at),
    },
  ];
  const actions: DataTableColumn<MissedSearch> = {
    key: 'actions',
    label: '',
    render: (r) => (
      <div className="flex gap-2">
        {canAdd ? (
          <button onClick={() => navigate('/places/new', { state: { name: r.words, searchedFor: r.words } })} className={PRIMARY}>
            أضفه كمكان
          </button>
        ) : null}
        {canClear ? (
          <button onClick={() => remove(r)} disabled={busyWords === r.words} className="btn-danger-sm">
            حذف
          </button>
        ) : null}
      </div>
    ),
  };

  return (
    <>
      {failed ? <LoadFailed onRetry={load} /> : null}
      {failed && !rows ? null : (
        <DataTable
          columns={canAdd || canClear ? [...columns, actions] : columns}
          rows={rows}
          rowKey={(r) => r.words}
          emptyMessage="ما فيه بحث بدون نتيجة"
          searchPlaceholder="بحث في الكلمات..."
          searchFields={(r) => [r.words]}
        />
      )}
    </>
  );
}

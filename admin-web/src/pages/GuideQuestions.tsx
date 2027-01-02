import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { fetchAll } from '../lib/fetchAll';
import { downloadCsv } from '../lib/csv';
import { logAction } from '../lib/auditLog';
import { canAccess } from '../lib/roles';
import { friendlyDbError } from '../lib/friendlyError';
import { usePreviewRole } from '../context/PreviewRoleContext';
import { useConfirm } from '../context/ConfirmContext';
import { useToast } from '../context/ToastContext';
import DataTable, { type DataTableColumn } from '../components/DataTable';
import Drawer from '../components/Drawer';

type Status = 'open' | 'done' | 'ignored';
type Row = {
  id: number;
  question: string;
  destination_id: string | null;
  city: string | null;
  place_type: string | null;
  asked_count: number;
  status: Status;
  answer: string | null;
  last_asked_at: string;
};
type City = { key: string; name: string; destinationId: string | null; asked: number; types: Map<string, number> };

type Tab = Status | 'all';
type Reply = { id: number; question_id: number; reply: string; source: 'ai' | 'app'; created_at: string; liked: number; disliked: number };
type Votes = { liked: number; disliked: number };

const REPLY_COLUMNS = 'id,question_id,reply,source,created_at,liked,disliked';

const SOURCE_LABELS: Record<Reply['source'], string> = { ai: 'ذكاء اصطناعي', app: 'من بيانات التطبيق' };

const TABS: { key: Tab; label: string; empty: string }[] = [
  { key: 'open', label: 'ما لها جواب', empty: 'ما فيه أسئلة ناقصة. الأسئلة تبدأ توصل من نسخة التطبيق 86.' },
  { key: 'done', label: 'لها جواب', empty: 'ما فيه أسئلة مجاوبة بعد' },
  { key: 'ignored', label: 'متجاهلة', empty: 'ما تجاهلت أي سؤال' },
  { key: 'all', label: 'الكل', empty: 'ما فيه أسئلة بعد' },
];

const TYPE_LABELS: Record<string, string> = {
  food: 'مطاعم',
  cafe: 'كافيهات',
  events: 'فعاليات',
  experiences: 'تجارب',
  shopping: 'تسوّق',
  nature: 'طبيعة',
  landmarks: 'معالم',
  hotels: 'فنادق',
  packages: 'رحلات جاهزة',
  tour_guides: 'مرشدين',
};

const MAX_ANSWER = 6000;
// Asked about from the app, but not a type of place.
const NOT_PLACES = ['packages', 'tour_guides'];
const NO_CITY = '';

const cityKey = (r: Row) => r.destination_id ?? r.city ?? NO_CITY;

function groupByCity(rows: Row[]): City[] {
  const cities = new Map<string, City>();
  for (const r of rows) {
    const key = cityKey(r);
    const city = cities.get(key) ?? { key, name: r.city ?? 'بدون مدينة', destinationId: r.destination_id, asked: 0, types: new Map() };
    city.asked += r.asked_count;
    const type = r.place_type ? TYPE_LABELS[r.place_type] ?? r.place_type : 'أسئلة عامة';
    city.types.set(type, (city.types.get(type) ?? 0) + r.asked_count);
    cities.set(key, city);
  }
  return [...cities.values()].sort((a, b) => b.asked - a.asked);
}

/** The thumbs on سند's replies, added up for each question. Null when they can't be read. */
async function readVotes(): Promise<Map<number, Votes> | null> {
  try {
    const rated = await fetchAll<Votes & { question_id: number }>((from, to) =>
      supabase.from('guide_replies').select('question_id,liked,disliked').or('liked.gt.0,disliked.gt.0').order('id').range(from, to)
    );
    const votes = new Map<number, Votes>();
    for (const r of rated) {
      const sum = votes.get(r.question_id) ?? { liked: 0, disliked: 0 };
      votes.set(r.question_id, { liked: sum.liked + r.liked, disliked: sum.disliked + r.disliked });
    }
    return votes;
  } catch {
    return null;
  }
}

export default function GuideQuestions() {
  const navigate = useNavigate();
  const confirm = useConfirm();
  const { showToast } = useToast();
  const { displayRole } = usePreviewRole();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('open');
  const [city, setCity] = useState<string | null>(null);
  const [selected, setSelected] = useState<Row | null>(null);
  const [answer, setAnswer] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [replies, setReplies] = useState<Reply[]>([]);
  const [votes, setVotes] = useState<Map<number, Votes> | null>(null);
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    readVotes().then(setVotes);
    try {
      setRows(
        await fetchAll<Row>((from, to) =>
          supabase
            .from('guide_questions')
            .select('id,question,destination_id,city,place_type,asked_count,status,answer,last_asked_at')
            .order('asked_count', { ascending: false })
            .order('id')
            .range(from, to)
        )
      );
    } catch (e) {
      setError(friendlyDbError(e as Error));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const inTab = useMemo(() => rows?.filter((r) => tab === 'all' || r.status === tab) ?? null, [rows, tab]);
  const cities = useMemo(() => groupByCity(inTab ?? []), [inTab]);
  // What people disliked comes first. The rest keep the most asked first.
  const visible = useMemo(() => {
    const shown = (city === null ? inTab : inTab?.filter((r) => cityKey(r) === city)) ?? null;
    const disliked = (r: Row) => votes?.get(r.id)?.disliked ?? 0;
    return shown && [...shown].sort((a, b) => disliked(b) - disliked(a));
  }, [inTab, city, votes]);
  const close = useCallback(() => setSelected(null), []);

  const openRow = (r: Row) => {
    setSelected(r);
    setAnswer(r.answer ?? '');
    setSaveError(null);
    setReplies([]);
  };

  const selectedId = selected?.id;
  useEffect(() => {
    if (selectedId === undefined) return;
    let active = true;
    supabase
      .from('guide_replies')
      .select(REPLY_COLUMNS)
      .eq('question_id', selectedId)
      .order('disliked', { ascending: false })
      .order('id', { ascending: false })
      .then(({ data }) => {
        if (active) setReplies((data ?? []) as Reply[]);
      });
    return () => {
      active = false;
    };
  }, [selectedId]);

  const exportAll = async () => {
    if (!rows || exporting) return;
    setExporting(true);
    try {
      const all = await fetchAll<Reply>((from, to) =>
        supabase.from('guide_replies').select(REPLY_COLUMNS).order('id').range(from, to)
      ).catch((e: Error) => {
        // Before the replies table exists, the file still holds the questions.
        if (/guide_replies/.test(e.message)) return [];
        throw e;
      });
      const byQuestion = new Map<number, Reply[]>();
      for (const r of all) byQuestion.set(r.question_id, [...(byQuestion.get(r.question_id) ?? []), r]);
      const day = (iso: string) => iso.slice(0, 10);
      downloadCsv(
        `sanad-${day(new Date().toISOString())}.csv`,
        rows.flatMap((q) => {
          const base = {
            question: q.question,
            city: q.city ?? '',
            type: q.place_type ? TYPE_LABELS[q.place_type] ?? q.place_type : '',
            asked: q.asked_count,
            last: day(q.last_asked_at),
            answer: q.answer ?? '',
          };
          const kept = byQuestion.get(q.id);
          return kept
            ? kept.map((r) => ({ ...base, reply: r.reply, source: SOURCE_LABELS[r.source], at: day(r.created_at), liked: String(r.liked), disliked: String(r.disliked) }))
            : [{ ...base, reply: '', source: '', at: '', liked: '', disliked: '' }];
        }),
        [
          { key: 'question', label: 'السؤال' },
          { key: 'city', label: 'المدينة أو الدولة' },
          { key: 'type', label: 'النوع' },
          { key: 'asked', label: 'كم مرة انسأل' },
          { key: 'last', label: 'آخر مرة' },
          { key: 'answer', label: 'الجواب المعتمد' },
          { key: 'reply', label: 'رد سند' },
          { key: 'source', label: 'مصدر الرد' },
          { key: 'at', label: 'تاريخ الرد' },
          { key: 'liked', label: 'عجبت' },
          { key: 'disliked', label: 'ما عجبت' },
        ]
      );
      logAction({ type: 'content', action: 'تنزيل أسئلة سند وأجوبتها', target: `${rows.length} سؤال` });
    } catch (e) {
      showToast(friendlyDbError(e as Error));
    } finally {
      setExporting(false);
    }
  };

  const save = async (row: Row, change: { status: Status; answer?: string | null }, action: string) => {
    if (saving) return;
    setSaving(true);
    setSaveError(null);
    // select() so a change the database refused isn't reported as saved.
    const { data, error: failed } = await supabase.from('guide_questions').update(change).eq('id', row.id).select('id');
    setSaving(false);
    if (failed || !data?.length) {
      setSaveError(failed ? friendlyDbError(failed) : 'ما انحفظ. أعد تحميل الصفحة وحاول مرة ثانية.');
      return;
    }
    logAction({ type: 'content', action, target: row.question });
    setRows((prev) => prev?.map((r) => (r.id === row.id ? { ...r, ...change } : r)) ?? null);
    setSelected(null);
    showToast('انحفظ');
  };

  const removeAnswer = async (row: Row) => {
    if (!(await confirm({ title: 'حذف الجواب؟', description: 'سند يرجع يجاوب على السؤال بنفسه.', confirmLabel: 'حذف', destructive: true }))) return;
    save(row, { answer: null, status: 'open' }, 'حذف جواب من سند');
  };

  const addPlace = (destinationId: string | null, type: string | null) =>
    type === 'events' ? navigate('/events/new') : navigate('/places/new', { state: { ...(destinationId ? { destination_id: destinationId } : {}), ...(type ? { type } : {}) } });

  const columns: DataTableColumn<Row>[] = [
    { key: 'question', label: 'السؤال', render: (r) => <span className="font-bold">{r.question}</span> },
    { key: 'city', label: 'المدينة أو الدولة', render: (r) => r.city ?? '—' },
    { key: 'type', label: 'النوع', render: (r) => (r.place_type ? TYPE_LABELS[r.place_type] ?? r.place_type : '—') },
    { key: 'asked', label: 'كم مرة انسأل', className: 'num', sortValue: (r) => r.asked_count, render: (r) => r.asked_count },
    ...(['disliked', 'liked'] as const).map((key) => ({
      key,
      label: key === 'disliked' ? 'ما عجبت' : 'عجبت',
      className: 'num',
      sortValue: (r: Row) => votes?.get(r.id)?.[key] ?? 0,
      render: (r: Row) => {
        const count = votes?.get(r.id)?.[key] ?? 0;
        if (!votes) return '—';
        return key === 'disliked' && count > 0 ? <span className="badge bg-destructive-soft text-destructive-ink">{count}</span> : count;
      },
    })),
    {
      key: 'last',
      label: 'آخر مرة',
      className: 'num text-xs text-muted-foreground',
      sortValue: (r) => new Date(r.last_asked_at).getTime(),
      render: (r) => new Date(r.last_asked_at).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn'),
    },
  ];

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-foreground">أسئلة سند</h1>
        <SmallButton disabled={!rows?.length || exporting} onClick={exportAll}>
          {exporting ? 'جاري التنزيل...' : 'تنزيل الأسئلة والأجوبة (Excel)'}
        </SmallButton>
      </div>
      <p className="mb-6 mt-1 max-w-2xl text-sm text-muted-foreground">
        هنا اللي يسأل عنه الناس، ومعه رد سند عليهم. اضغط السؤال وتقدر تعتمد رد سند أو تعدله، ويصير جواب محفوظ يطلع للكل. اللي ردوده ما عجبت الناس يطلع أول. الأسئلة محفوظة بدون اسم اللي سألها.
      </p>

      {error ? (
        <div role="alert" className="surface-card p-5 text-sm font-semibold text-destructive">{error}</div>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap gap-2">
            {TABS.map((t) => (
              <button
                key={t.key}
                onClick={() => {
                  setTab(t.key);
                  setCity(null);
                }}
                aria-pressed={tab === t.key}
                className={`rounded-lg whitespace-nowrap border px-4 py-2 text-xs font-bold transition-colors ${
                  tab === t.key ? 'border-primary bg-secondary text-primary-ink' : 'border-border text-foreground hover:bg-muted'
                }`}
              >
                {t.label} <span className="num">({rows?.filter((r) => t.key === 'all' || r.status === t.key).length ?? 0})</span>
              </button>
            ))}
          </div>

          {tab === 'open' && cities.length > 0 ? (
            <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {cities.slice(0, 9).map((c) => (
                <div key={c.key} className={`surface-card flex flex-col gap-2 p-4 ${city === c.key ? 'ring-2 ring-primary' : ''}`}>
                  <button onClick={() => setCity(city === c.key ? null : c.key)} aria-pressed={city === c.key} className="flex flex-col gap-1 text-right">
                    <span className="flex w-full items-center justify-between gap-2">
                      <span className="text-sm font-bold text-foreground">{c.name}</span>
                      <span className="num text-sm font-bold text-primary-ink">{c.asked}</span>
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {[...c.types].sort((a, b) => b[1] - a[1]).map(([type, count]) => `${type} ${count}`).join(' · ')}
                    </span>
                  </button>
                  {c.destinationId ? (
                    <button onClick={() => addPlace(c.destinationId, null)} className="self-start text-xs font-bold text-primary-ink">
                      + أضف مكان
                    </button>
                  ) : c.key !== NO_CITY ? (
                    <span className="flex items-center gap-2 text-xs">
                      <span className="badge bg-gold-soft text-gold-ink">مو في التطبيق</span>
                      {canAccess(displayRole, '/destinations') ? (
                        <button onClick={() => navigate('/destinations/new')} className="font-bold text-primary-ink">
                          + أضفها وجهة
                        </button>
                      ) : null}
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}

          <DataTable
            columns={columns}
            rows={visible}
            rowKey={(r) => String(r.id)}
            onRowClick={openRow}
            emptyMessage={TABS.find((t) => t.key === tab)!.empty}
            searchPlaceholder="بحث في الأسئلة أو المدن..."
            searchFields={(r) => [r.question, r.city, r.answer]}
          />
        </>
      )}

      <Drawer open={!!selected} unsaved={!!selected && answer.trim() !== (selected.answer ?? '').trim()} onClose={close} title="السؤال">
        {selected ? (
          <div className="flex flex-col gap-4">
            <div>
              <p className="text-base font-bold text-foreground">{selected.question}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {selected.city ?? 'بدون مدينة'} · انسأل <span className="num">{selected.asked_count}</span> مرة
              </p>
            </div>
            <div>
              <label htmlFor="guide-answer" className="mb-1 block text-xs font-semibold text-muted-foreground">
                جواب سند على هالسؤال
              </label>
              <textarea
                id="guide-answer"
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                rows={7}
                maxLength={MAX_ANSWER}
                className="input"
              />
              <p className="mt-1 text-xs text-muted-foreground">يطلع كما هو لكل من يسأل نفس السؤال، مثل "أفضل مطاعم العلا" و"مطاعم في العلا". ولو صار عندنا 3 أماكن أو أكثر تناسب السؤال، تطلع بطاقاتها بداله.</p>
            </div>
            <button
              onClick={() => save(selected, { answer: answer.trim(), status: 'done' }, 'كتابة جواب لسند')}
              disabled={saving || !answer.trim() || answer.trim() === selected.answer}
              className="rounded-lg whitespace-nowrap bg-primary px-5 py-2 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
            >
              {saving ? 'جاري الحفظ...' : 'حفظ الجواب'}
            </button>
            {saveError ? <p role="alert" className="text-sm text-destructive">{saveError}</p> : null}
            <div className="flex flex-wrap gap-2 border-t border-border pt-4">
              {selected.place_type === 'events' ? (
                <SmallButton onClick={() => addPlace(null, 'events')}>+ أضف فعالية</SmallButton>
              ) : selected.destination_id && !NOT_PLACES.includes(selected.place_type ?? '') ? (
                <SmallButton onClick={() => addPlace(selected.destination_id, selected.place_type)}>+ أضف مكان</SmallButton>
              ) : null}
              {selected.status === 'open' ? (
                <>
                  <SmallButton disabled={saving} onClick={() => save(selected, { status: 'done' }, 'إنهاء سؤال من أسئلة سند')}>عبّيت الأماكن</SmallButton>
                  <SmallButton disabled={saving} onClick={() => save(selected, { status: 'ignored' }, 'تجاهل سؤال من أسئلة سند')}>تجاهل</SmallButton>
                </>
              ) : null}
              {selected.status === 'ignored' ? (
                <SmallButton
                  disabled={saving}
                  onClick={() => save(selected, { status: selected.answer ? 'done' : 'open' }, 'إرجاع سؤال من أسئلة سند')}
                >
                  رجّعه للقائمة
                </SmallButton>
              ) : null}
              {selected.answer ? <SmallButton disabled={saving} onClick={() => removeAnswer(selected)}>حذف الجواب</SmallButton> : null}
            </div>
            {replies.length > 0 ? (
              <div className="flex flex-col gap-3 border-t border-border pt-4">
                <h2 className="text-sm font-bold text-foreground">ردود سند على هالسؤال</h2>
                {replies.map((r) => (
                  <div key={r.id} className="rounded-md border border-border p-3">
                    <div className="mb-2 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span className={`badge ${r.source === 'ai' ? 'bg-secondary text-primary-ink' : 'bg-success-soft text-success-ink'}`}>
                        {SOURCE_LABELS[r.source]}
                      </span>
                      <span className="num">{new Date(r.created_at).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn')}</span>
                    </div>
                    <p className="whitespace-pre-line text-sm text-foreground">{r.reply}</p>
                    {r.liked + r.disliked > 0 ? (
                      <div className="mt-2 flex flex-wrap gap-2 text-xs">
                        {r.disliked > 0 ? <span className="num badge bg-destructive-soft text-destructive-ink">ما عجبت {r.disliked}</span> : null}
                        {r.liked > 0 ? <span className="num badge bg-success-soft text-success-ink">عجبت {r.liked}</span> : null}
                      </div>
                    ) : null}
                    {r.source === 'ai' ? (
                      <div className="mt-3">
                        <SmallButton
                          onClick={() => {
                            setAnswer(r.reply);
                            document.getElementById('guide-answer')?.focus();
                          }}
                        >
                          حطه في خانة الجواب
                        </SmallButton>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </Drawer>
    </div>
  );
}

function SmallButton(props: React.ComponentProps<'button'>) {
  return (
    <button
      {...props}
      className="rounded-lg whitespace-nowrap border border-border px-3 py-2 text-xs font-bold text-foreground transition-colors hover:bg-muted disabled:opacity-50"
    />
  );
}

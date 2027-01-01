import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { HANDLED_READ_HEADER, supabase } from '../lib/supabase';
import LoadFailed from '../components/LoadFailed';
import IconTile, { IconPicker } from '../components/IconTile';
import { emojiIcon } from '../lib/glyphs';
import { useToast } from '../context/ToastContext';
import DataTable, { type DataTableColumn } from '../components/DataTable';
import { logAction } from '../lib/auditLog';
import { useConfirm } from '../context/ConfirmContext';
import { friendlyDbError, saveFailure } from '../lib/friendlyError';
import { COMMUNITY_DELETE_NOTE } from '../lib/deleteNotes';
import { missingFields } from '../lib/missingFields';
import { countOf, MEMBERS } from '../lib/arabicCount';

type Row = { id: string; name: string; tagline: string; emoji: string; color: string; destination_id?: string | null; question?: string | null };

const linkOf = (id: string) => `https://abdullahha.github.io/mohmeed/go/#c=${encodeURIComponent(id)}`;

const QUESTION_LIMIT = 200;

const EMPTY: Row = { id: '', name: '', tagline: '', emoji: '🧭', color: '#0151e3' };

export default function Communities() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  const [editing, setEditing] = useState<Row | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cities, setCities] = useState<{ id: string; name: string }[]>([]);
  const [failed, setFailed] = useState(false);
  const confirm = useConfirm();
  const { showToast } = useToast();

  const load = async () => {
    const [list, cityList, members] = await Promise.all([
      supabase.from('communities').select('*').order('name').setHeader(HANDLED_READ_HEADER, '1'),
      supabase.from('destinations').select('id,name').order('name').setHeader(HANDLED_READ_HEADER, '1'),
      supabase.rpc('community_member_counts'),
    ]);
    // Without the cities a community would show "بدون", and its form couldn't keep its city.
    const loadFailed = !!(list.error ?? cityList.error);
    setFailed(loadFailed);
    if (loadFailed) return;
    setRows(list.data ?? []);
    setCities(cityList.data ?? []);
    setCounts(
      members.error
        ? null
        : Object.fromEntries(((members.data ?? []) as { community_id: string; members: number }[]).map((m) => [m.community_id, Number(m.members)]))
    );
  };

  useEffect(() => {
    load();
  }, []);

  const openNew = () => {
    setEditing(EMPTY);
    setIsNew(true);
    setError(null);
  };

  const openEdit = (row: Row) => {
    setEditing(row);
    setIsNew(false);
    setError(null);
  };

  const handleSave = async () => {
    if (!editing) return;
    const missing = missingFields({ المعرّف: editing.id, الاسم: editing.name });
    if (missing) return setError(missing);
    setSaving(true);
    setError(null);
    const before = (isNew ? null : rows?.find((r) => r.id === editing.id)?.question) ?? null;
    const question = editing.question?.trim() || null;
    // Sent only when changed: a community's own moderator can set it from the app too.
    const questionChange = question === before ? {} : { question, question_at: question ? new Date().toISOString() : null };
    const payload = {
      name: editing.name.trim(),
      tagline: editing.tagline.trim(),
      emoji: editing.emoji.trim() || '🧭',
      color: editing.color.trim() || '#0151e3',
      destination_id: editing.destination_id || null,
      ...questionChange,
    };
    const saved = isNew
      ? await supabase.from('communities').insert({ id: editing.id.trim(), ...payload })
      : await supabase.from('communities').update(payload).eq('id', editing.id).select('id');
    setSaving(false);
    const saveError = saveFailure(saved);
    if (saveError) return setError(saveError);
    logAction({
      type: 'content',
      action: isNew ? 'إضافة مجتمع' : 'تحديث مجتمع',
      target: payload.name,
      ...(question === before ? {} : { diff: { question: { before, after: question } } }),
    });
    setEditing(null);
    load();
  };

  const copyLink = async (row: Row) => {
    try {
      await navigator.clipboard.writeText(linkOf(row.id));
      showToast(`انتسخ رابط ${row.name}`);
    } catch {
      showToast('ما قدرنا ننسخ الرابط، حاول مرة ثانية');
    }
  };

  const handleDelete = async (row: Row) => {
    if (!(await confirm({ title: `حذف مجتمع "${row.name}" نهائيًا؟`, description: COMMUNITY_DELETE_NOTE, confirmLabel: 'حذف', destructive: true }))) return;
    const { error: deleteError } = await supabase.from('communities').delete().eq('id', row.id);
    if (deleteError) {
      setError(friendlyDbError(deleteError));
      return;
    }
    logAction({ type: 'content', action: 'حذف مجتمع', target: row.name });
    load();
  };

  const columns: DataTableColumn<Row>[] = [
    {
      key: 'name',
      label: 'المجتمع',
      render: (c) => (
        <div className="flex items-center gap-3">
          <IconTile emoji={c.emoji} color={c.color} />
          <div>
            <div className="font-bold text-foreground">{c.name}</div>
            <div className="text-xs text-muted-foreground">{c.tagline}</div>
          </div>
        </div>
      ),
    },
    {
      key: 'members',
      label: 'الأعضاء',
      className: 'num',
      render: (c) => (counts ? countOf(counts[c.id] ?? 0, MEMBERS) : '-'),
    },
    {
      key: 'city',
      label: 'المدينة',
      render: (c) => cities.find((d) => d.id === c.destination_id)?.name ?? 'بدون',
    },
    { key: 'question', label: 'سؤال الأسبوع', render: (c) => c.question || <span className="text-muted-foreground">بدون</span> },
    {
      key: 'actions',
      label: '',
      render: (c) => (
        <div className="flex items-center gap-4">
          <button
            onClick={(e) => {
              e.stopPropagation();
              copyLink(c);
            }}
            className="tap whitespace-nowrap text-xs font-semibold text-primary-ink"
          >
            نسخ الرابط
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              handleDelete(c);
            }}
            className="btn-danger-sm"
          >
            حذف
          </button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-foreground">المجتمعات</h1>
        <button onClick={openNew} className="rounded-lg whitespace-nowrap bg-primary px-4 py-2 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary/90">
          + مجتمع جديد
        </button>
      </div>

      <div className="mb-4 rounded-md bg-secondary p-3 text-xs leading-5 text-foreground">
        أي أحد عنده حساب ينضم لأي مجتمع على طول. اللي يحتاج موافقتك هو <strong>إنشاء</strong> مجتمع جديد: يوصلك طلبه من التطبيق في صفحة{' '}
        <Link to="/community-requests" className="font-semibold text-primary-ink underline">«طلبات إنشاء مجتمعات»</Link>.
      </div>

      {editing ? (
        <div className="surface-card mb-6 flex flex-col gap-4 p-5">
          <h2 className="text-sm font-bold text-foreground">{isNew ? 'مجتمع جديد' : `تعديل: ${editing.name}`}</h2>
          {isNew ? (
            <Field label="المعرّف (بالإنجليزي، فريد)">
              <input
                value={editing.id}
                onChange={(e) => setEditing({ ...editing, id: e.target.value.trim().toLowerCase().replace(/\s+/g, '-') })}
                dir="ltr"
                className="input"
              />
            </Field>
          ) : null}
          <Field label="الاسم">
            <input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} className="input" />
          </Field>
          <Field label="الوصف القصير">
            <input value={editing.tagline} onChange={(e) => setEditing({ ...editing, tagline: e.target.value })} className="input" />
          </Field>
          <div>
            <label htmlFor="community-question" className="mb-1 block text-xs font-semibold text-muted-foreground">
              سؤال الأسبوع (يتثبت فوق المحادثة، ولو مسحته يختفي)
            </label>
            <textarea
              id="community-question"
              value={editing.question ?? ''}
              onChange={(e) => setEditing({ ...editing, question: e.target.value })}
              rows={2}
              maxLength={QUESTION_LIMIT}
              placeholder="مثال: وش أحلى مطل للغروب؟"
              className="input"
            />
            <p className="mt-1 text-xs text-muted-foreground">
              {(editing.question ?? '').length} من {QUESTION_LIMIT} حرف
            </p>
          </div>
          <Field label="الأيقونة">
            <IconPicker
              value={editing.emoji}
              onChange={(emoji) => setEditing({ ...editing, emoji, color: emojiIcon(emoji)?.color ?? editing.color })}
            />
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="المدينة (تظهر أماكنها وفعالياتها ومرشديها داخل المجتمع)">
              <select
                value={editing.destination_id ?? ''}
                onChange={(e) => setEditing({ ...editing, destination_id: e.target.value || null })}
                className="input"
              >
                <option value="">بدون مدينة</option>
                {cities.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </Field>
            <Field label="اللون">
              <input type="color" value={editing.color} onChange={(e) => setEditing({ ...editing, color: e.target.value })} className="h-11 w-20 rounded-md" />
            </Field>
          </div>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <div className="flex items-center gap-3 pt-2">
            <button onClick={handleSave} disabled={saving} className="rounded-lg whitespace-nowrap bg-primary px-5 py-2 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50">
              {saving ? 'جاري الحفظ...' : 'حفظ'}
            </button>
            <button onClick={() => setEditing(null)} className="text-sm font-semibold text-muted-foreground">
              إلغاء
            </button>
          </div>
        </div>
      ) : null}

      {error && !editing ? <p className="mb-4 text-sm text-destructive">{error}</p> : null}
      {failed ? <LoadFailed onRetry={load} /> : null}
      {failed && rows === null ? null : <DataTable columns={columns} rows={rows} rowKey={(c) => c.id} onRowClick={openEdit} emptyMessage="ما فيه مجتمعات بعد" />}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-1 block text-xs font-semibold text-muted-foreground">{label}</label>
      {children}
    </div>
  );
}

import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useToast } from '../context/ToastContext';
import { logAction } from '../lib/auditLog';
import { friendlyDbError } from '../lib/friendlyError';
import {
  addDays,
  CARDS,
  daysBetween,
  HIDE_CHOICES,
  MAX_LASTS_DAYS,
  MAX_LEAD_DAYS,
  nextShowing,
  type HomeCard,
  type HomeCardKey,
} from '../lib/homeCards';

type Saved = Partial<Record<HomeCardKey, HomeCard>>;

const COLUMNS = 'key,enabled,lead_days,lasts_days,hide_days';

function todayIso(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

const longDate = (iso: string) =>
  new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(iso)
  );

export default function HomeCards() {
  const { showToast } = useToast();
  const [cards, setCards] = useState<Saved | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<HomeCardKey | null>(null);
  const today = todayIso();

  const load = async () => {
    setError(null);
    const { data, error: loadError } = await supabase.from('home_cards').select(COLUMNS);
    if (loadError) {
      setError(friendlyDbError(loadError));
      return;
    }
    setCards(Object.fromEntries((data ?? []).map((row) => [row.key, row])) as Saved);
  };

  useEffect(() => {
    load();
  }, []);

  const save = async (card: HomeCard, change: Partial<HomeCard>, title: string) => {
    if (saving) return;
    setError(null);
    setSaving(card.key);
    const { data, error: saveError } = await supabase
      .from('home_cards')
      .update({ ...change, updated_at: new Date().toISOString() })
      .eq('key', card.key)
      .select(COLUMNS);
    setSaving(null);
    if (saveError || !data?.length) {
      // No row back means the role may look but not change.
      setError(friendlyDbError(saveError ?? { code: '42501' }));
      return;
    }
    setCards((prev) => ({ ...prev, [card.key]: data[0] as HomeCard }));
    showToast(change.enabled === undefined ? `انحفظ «${title}»` : `${change.enabled ? 'تفعيل' : 'إيقاف'} «${title}»`);
    logAction({
      type: 'settings',
      action: 'تعديل بطاقة الرئيسية',
      target: title,
      diff: Object.fromEntries(
        Object.entries(change).map(([key, after]) => [key, { before: card[key as keyof HomeCard], after }])
      ),
    });
  };

  return (
    <div className="max-w-3xl">
      <h1 className="mb-1 text-xl font-bold text-foreground">بطاقات الرئيسية</h1>
      <p className="mb-6 text-sm text-muted-foreground">
        البطاقات اللي تطلع فوق في الصفحة الرئيسية بالتطبيق. اختر أي بطاقة تظهر، ومن متى لمتى، ومتى ترجع للي يقفلها. كل تغيير ينحفظ على
        طول. المدة تتكرر كل سنة مع موعد المناسبة.
      </p>
      {error ? (
        <div role="alert" className="mb-4 flex items-center justify-between gap-3 text-sm text-destructive">
          <span>{error}</span>
          {cards === null ? (
            <button type="button" onClick={load} className="font-bold underline">إعادة التحميل</button>
          ) : null}
        </div>
      ) : null}
      {cards === null ? (
        error ? null : <p className="text-sm text-muted-foreground">جاري التحميل...</p>
      ) : (
        <div className="grid gap-4">
          {CARDS.map(({ key, title, desc, starts }) => {
            const card = cards[key];
            if (!card) return null;
            const showing = starts ? nextShowing(starts, card, today) : null;
            const visibleNow = card.enabled && showing !== null && showing.from <= today;
            const status = !card.enabled ? 'مطفية' : visibleNow ? 'ظاهرة الحين' : showing ? `تبدأ ${longDate(showing.from)}` : 'مفعّلة';
            const choices = HIDE_CHOICES.some((c) => c.value === card.hide_days)
              ? HIDE_CHOICES
              : [...HIDE_CHOICES, { value: card.hide_days, label: `بعد ${card.hide_days} يوم` }];
            return (
              <section key={key} aria-label={title} className="surface-card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-bold text-foreground">{title}</h2>
                      <span
                        className={`rounded-md px-2 py-0.5 text-xs font-semibold ${
                          visibleNow ? 'bg-success-soft text-success-ink' : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        {status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{desc}</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={card.enabled}
                    aria-label={`إظهار ${title}`}
                    disabled={saving === key}
                    onClick={() => save(card, { enabled: !card.enabled }, title)}
                    className={`flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition-colors disabled:opacity-50 ${
                      card.enabled ? 'justify-end bg-primary' : 'justify-start bg-border'
                    }`}
                  >
                    <span className="h-5 w-5 rounded-full bg-white" />
                  </button>
                </div>
                {card.enabled && key !== 'birthday' ? (
                  <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {showing ? (
                      <>
                        <label className="block text-xs font-semibold text-muted-foreground">
                          <span className="mb-1 block">تظهر من</span>
                          <DateField
                            value={showing.from}
                            min={addDays(showing.start, -MAX_LEAD_DAYS)}
                            max={showing.start}
                            onSave={(iso) => save(card, { lead_days: daysBetween(iso, showing.start) }, title)}
                          />
                        </label>
                        <label className="block text-xs font-semibold text-muted-foreground">
                          <span className="mb-1 block">إلى نهاية يوم</span>
                          <DateField
                            value={showing.to}
                            min={showing.start > today ? showing.start : today}
                            max={addDays(showing.start, MAX_LASTS_DAYS - 1)}
                            onSave={(iso) => save(card, { lasts_days: daysBetween(showing.start, iso) + 1 }, title)}
                          />
                        </label>
                      </>
                    ) : null}
                    {key === 'trip-return' ? (
                      <label className="block text-xs font-semibold text-muted-foreground">
                        <span className="mb-1 block">تبقى بعد الرحلة</span>
                        <select
                          className="input"
                          value={card.lasts_days}
                          onChange={(e) => save(card, { lasts_days: Number(e.target.value) }, title)}
                        >
                          {[...new Set([3, 7, 14, 30, card.lasts_days])].sort((a, b) => a - b).map((days) => (
                            <option key={days} value={days}>{`${days} ${days <= 10 ? 'أيام' : 'يوم'}`}</option>
                          ))}
                        </select>
                      </label>
                    ) : null}
                    <label className="col-span-2 block sm:col-span-1 text-xs font-semibold text-muted-foreground">
                      <span className="mb-1 block">إذا قفلها المستخدم، ترجع له</span>
                      <select
                        className="input"
                        value={card.hide_days ?? 'never'}
                        onChange={(e) =>
                          save(card, { hide_days: e.target.value === 'never' ? null : Number(e.target.value) }, title)
                        }
                      >
                        {choices.map((c) => (
                          <option key={c.label} value={c.value ?? 'never'}>{c.label}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                ) : null}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Saves on leaving the field: a date being typed passes through dates nobody meant. */
function DateField({ value, min, max, onSave }: { value: string; min: string; max: string; onSave: (iso: string) => void }) {
  const [draft, setDraft] = useState(value);
  const [invalid, setInvalid] = useState(false);
  useEffect(() => setDraft(value), [value]);

  const commit = () => {
    if (draft === value) {
      setInvalid(false);
      return;
    }
    if (!draft || draft < min || draft > max) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    onSave(draft);
  };

  return (
    <>
      <input
        type="date"
        dir="ltr"
        className="input"
        value={draft}
        min={min}
        max={max}
        aria-invalid={invalid}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
        }}
      />
      {invalid ? (
        <span className="mt-1 block text-destructive">
          اختر تاريخ بين {longDate(min)} و{longDate(max)}
        </span>
      ) : null}
    </>
  );
}

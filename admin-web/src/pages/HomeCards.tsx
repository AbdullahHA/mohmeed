import { useEffect, useState } from 'react';
import { HANDLED_READ_HEADER, supabase } from '../lib/supabase';
import { useToast } from '../context/ToastContext';
import { logAction } from '../lib/auditLog';
import { friendlyDbError } from '../lib/friendlyError';
import HomeCardTexts from '../components/HomeCardTexts';
import {
  addDays,
  CARDS,
  daysBetween,
  HIDE_CHOICES,
  MAX_LASTS_DAYS,
  MAX_LEAD_DAYS,
  MAX_START_SHIFT_DAYS,
  nextShowing,
  OCCASIONS,
  TEXT_GROUPS,
  type HomeCard,
  type HomeCardKey,
} from '../lib/homeCards';

type Saved = Partial<Record<HomeCardKey, HomeCard>>;

const OLD_COLUMNS = 'key,enabled,lead_days,lasts_days,hide_days';
const COLUMNS = `${OLD_COLUMNS},start_on,texts`;

function todayIso(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

const longDate = (iso: string) =>
  new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(iso)
  );

const OWN = 'الأصلي';

/** What changed, for the audit log. Each text gets a line of its own there. */
function diffOf(card: HomeCard, { texts, ...change }: Partial<HomeCard>) {
  const diff: Record<string, { before: unknown; after: unknown }> = {};
  for (const [key, after] of Object.entries(change)) {
    const before = card[key as keyof HomeCard];
    diff[key] = key === 'start_on' ? { before: before ?? OWN, after: after ?? OWN } : { before, after };
  }
  if (texts) {
    for (const group of TEXT_GROUPS) {
      for (const { key, label } of group.fields) {
        const before = card.texts?.[key];
        if (before !== texts[key]) diff[`${group.title}: ${label}`] = { before: before ?? OWN, after: texts[key] ?? OWN };
      }
    }
  }
  return diff;
}

export default function HomeCards() {
  const { showToast } = useToast();
  const [cards, setCards] = useState<Saved | null>(null);
  // The older columns until 0092_release_103.sql is run.
  const [columns, setColumns] = useState(COLUMNS);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<HomeCardKey | null>(null);
  const today = todayIso();
  const canEditOccasions = columns === COLUMNS;

  const load = async () => {
    setError(null);
    const read = (wanted: string) =>
      supabase.from('home_cards').select(wanted).setHeader(HANDLED_READ_HEADER, '1').overrideTypes<HomeCard[], { merge: false }>();
    let wanted = COLUMNS;
    let result = await read(wanted);
    if (result.error?.code === '42703') {
      wanted = OLD_COLUMNS;
      result = await read(wanted);
    }
    if (result.error) {
      setError(friendlyDbError(result.error));
      return;
    }
    setColumns(wanted);
    setCards(Object.fromEntries(result.data.map((row) => [row.key, row])) as Saved);
  };

  useEffect(() => {
    load();
  }, []);

  /** Returns whether it was saved. */
  const save = async (card: HomeCard, change: Partial<HomeCard>, title: string): Promise<boolean> => {
    if (saving) return false;
    setError(null);
    setSaving(card.key);
    const { data, error: saveError } = await supabase
      .from('home_cards')
      .update({ ...change, updated_at: new Date().toISOString() })
      .eq('key', card.key)
      .select(columns)
      .overrideTypes<HomeCard[], { merge: false }>();
    setSaving(null);
    if (saveError || !data?.length) {
      // No row back means the role may look but not change.
      setError(friendlyDbError(saveError ?? { code: '42501' }));
      return false;
    }
    setCards((prev) => ({ ...prev, [card.key]: data[0] }));
    showToast(change.enabled === undefined ? `انحفظ «${title}»` : `${change.enabled ? 'تفعيل' : 'إيقاف'} «${title}»`);
    logAction({
      type: 'settings',
      action: 'تعديل بطاقة الرئيسية',
      target: title,
      diff: diffOf(card, change),
    });
    return true;
  };

  return (
    <div className="max-w-3xl">
      <h1 className="mb-1 text-xl font-bold text-foreground">بطاقات الرئيسية</h1>
      <p className="mb-6 text-sm text-muted-foreground">
        البطاقات اللي تطلع فوق في الصفحة الرئيسية بالتطبيق. اختر أي بطاقة تظهر، ومن متى لمتى، ومتى ترجع للي يقفلها. كل تغيير ينحفظ على
        طول{canEditOccasions ? '، إلا النصوص لها زر حفظ' : ''}. المدة تتكرر كل سنة مع موعد المناسبة.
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
            const occasion = canEditOccasions ? OCCASIONS[key] : undefined;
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
                    {showing && occasion?.sighting ? (
                      <div className="col-span-2 text-xs text-muted-foreground sm:col-span-3">
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                          <label className="block font-semibold">
                            <span className="mb-1 block">يبدأ يوم</span>
                            <DateField
                              value={showing.start}
                              min={earliestStart(showing.calendarStart, card.lasts_days, today)}
                              max={addDays(showing.calendarStart, MAX_START_SHIFT_DAYS)}
                              onSave={(iso) => save(card, { start_on: iso === showing.calendarStart ? null : iso }, title)}
                            />
                          </label>
                          {showing.start !== showing.calendarStart ? (
                            <button
                              type="button"
                              disabled={saving !== null}
                              onClick={() => save(card, { start_on: null }, title)}
                              className="self-end rounded-lg whitespace-nowrap border border-border bg-card px-3 py-2 text-xs font-bold text-foreground transition-colors hover:bg-muted disabled:opacity-50"
                            >
                              رجّع التاريخ الأصلي
                            </button>
                          ) : null}
                        </div>
                        <p className="mt-1.5">
                          التاريخ يتأكد برؤية الهلال، فعدّله إذا اختلف. التعديل لهالمرة بس، وأيام ظهور البطاقة تتحرك معه.
                          {showing.start !== showing.calendarStart ? ` التاريخ الأصلي ${longDate(showing.calendarStart)}.` : ''}
                        </p>
                      </div>
                    ) : null}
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
                {occasion && showing ? (
                  <HomeCardTexts
                    occasion={occasion}
                    start={showing.start}
                    saved={card.texts ?? {}}
                    busy={saving !== null}
                    onSave={(texts) => save(card, { texts }, title)}
                  />
                ) : null}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** A start so early that the card is already over would jump the page to next year. */
function earliestStart(calendarStart: string, lastsDays: number, today: string): string {
  const furthest = addDays(calendarStart, -MAX_START_SHIFT_DAYS);
  const stillOn = addDays(today, 1 - lastsDays);
  return furthest > stillOn ? furthest : stillOn;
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

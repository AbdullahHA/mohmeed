import { useId, useState } from 'react';
import { changedTexts, TEXT_GROUPS, type Occasion, type TextField, type TextKey, type Texts } from '../lib/homeCards';

/** The words of one occasion, before it starts and from its first day. */
export default function HomeCardTexts({
  occasion,
  start,
  saved,
  busy,
  onSave,
}: {
  occasion: Occasion;
  /** Its next first day. */
  start: string;
  saved: Partial<Texts>;
  busy: boolean;
  /** Returns whether it was saved. */
  onSave: (texts: Partial<Texts>) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  // Only the fields typed in, so a save elsewhere on the card never clears them.
  const [draft, setDraft] = useState<Partial<Texts>>({});
  const panelId = useId();

  const own = occasion.texts;
  const stored = changedTexts(saved, own);
  const next = changedTexts({ ...stored, ...draft }, own);
  const unsaved = (Object.keys(own) as TextKey[]).some((key) => next[key] !== stored[key]);
  const isOwn = Object.keys(next).length === 0;

  const save = async () => {
    if (await onSave(next)) setDraft({});
  };

  return (
    <div className="mt-4 border-t border-border pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((v) => !v)}
          className="rounded-lg whitespace-nowrap border border-border bg-card px-3 py-1.5 text-xs font-bold text-foreground transition-colors hover:bg-muted"
        >
          {open ? 'إغلاق' : 'تعديل النصوص'}
        </button>
        {unsaved ? <span className="badge bg-warning-soft text-warning-ink">فيه تعديل ما انحفظ</span> : null}
        {!unsaved && !isOwn ? <span className="badge bg-muted text-muted-foreground">نصوص معدّلة</span> : null}
      </div>
      <div id={panelId} hidden={!open}>
        <div className="mt-4 grid gap-6 sm:grid-cols-2">
          {TEXT_GROUPS.map((group) => (
            <fieldset key={group.when} disabled={busy} className="min-w-0">
              <legend className="mb-2 text-sm font-bold text-foreground">{group.title}</legend>
              <Preview
                title={next[`${group.when}Title`] ?? own[`${group.when}Title`]}
                line={group.when === 'before' ? `باقي 5 أيام على ${occasion.name(start)}` : next.duringSubtitle ?? own.duringSubtitle}
              />
              <div className="grid gap-3">
                {group.fields.map((field) => (
                  <Field
                    key={field.key}
                    field={field}
                    own={own[field.key]}
                    value={draft[field.key] ?? stored[field.key] ?? own[field.key]}
                    onChange={(text) => setDraft((prev) => ({ ...prev, [field.key]: text }))}
                  />
                ))}
              </div>
              {group.when === 'before' ? (
                <p className="mt-2 text-xs text-muted-foreground">السطر الثاني في البطاقة عد تنازلي يتغير لحاله كل يوم.</p>
              ) : null}
            </fieldset>
          ))}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">الخانة الفاضية يرجع لها النص الأصلي.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy || !unsaved}
            onClick={save}
            className="rounded-lg whitespace-nowrap bg-primary px-4 py-2 text-xs font-bold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
          >
            حفظ النصوص
          </button>
          {isOwn ? null : (
            <button
              type="button"
              disabled={busy}
              onClick={() => setDraft(own)}
              className="rounded-lg whitespace-nowrap border border-border bg-card px-4 py-2 text-xs font-bold text-foreground transition-colors hover:bg-muted disabled:opacity-50"
            >
              رجّع النصوص الأصلية
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Roughly how the card looks on the app's Home. */
function Preview({ title, line }: { title: string; line: string }) {
  return (
    <div className="mb-3 rounded-xl bg-muted p-3">
      <div className="mb-1.5 text-xs text-muted-foreground">شكلها في الرئيسية</div>
      <div className="surface-card p-3">
        <div className="break-words text-sm font-bold text-foreground">{title}</div>
        <div className="mt-0.5 break-words text-xs text-muted-foreground">{line}</div>
      </div>
    </div>
  );
}

function Field({ field, own, value, onChange }: { field: TextField; own: string; value: string; onChange: (text: string) => void }) {
  const shared = {
    className: 'input',
    value,
    maxLength: field.max,
    placeholder: own,
    onChange: (e: { target: { value: string } }) => onChange(e.target.value),
  };
  return (
    <label className="block text-xs font-semibold text-muted-foreground">
      <span className="mb-1 flex items-baseline justify-between gap-2">
        <span>{field.label}</span>
        {value.length >= field.max * 0.8 ? (
          <span className="num font-normal">
            {value.length} من {field.max}
          </span>
        ) : null}
      </span>
      {field.max > 100 ? <textarea rows={3} {...shared} /> : <input type="text" {...shared} />}
    </label>
  );
}

/** Says a list didn't load, so it isn't taken for an empty one. */
export default function LoadFailed({ text = 'ما قدرنا نحمّل القائمة.', onRetry }: { text?: string; onRetry: () => void }) {
  return (
    <div role="alert" className="surface-card mb-4 flex items-center justify-between gap-3 p-4 text-sm text-destructive">
      <span>{text}</span>
      <button type="button" onClick={onRetry} className="shrink-0 font-bold underline">
        إعادة المحاولة
      </button>
    </div>
  );
}

/** In place of an edit form: an empty one would look like everything was lost, and saving it would write over what is there. */
export const EditLoadFailed = ({ onRetry }: { onRetry: () => void }) => (
  <LoadFailed text="ما قدرنا نفتح هذي الصفحة. تأكد من الاتصال، ويمكن انحذف اللي تعدّله." onRetry={onRetry} />
);

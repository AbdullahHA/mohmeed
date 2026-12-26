import { useEffect } from 'react';
import { createPortal } from 'react-dom';

/** A photo as large as the screen allows, with its text under it. */
export default function PhotoViewer({ url, caption, onClose }: { url: string; caption?: string; onClose: () => void }) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="الصورة"
        className="surface-card flex max-h-full max-w-3xl flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-6 border-b border-border px-4 py-3">
          <h2 className="text-sm font-bold text-foreground">الصورة</h2>
          <button autoFocus onClick={onClose} className="tap text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground">
            إغلاق
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto">
          <img src={url} alt="" className="mx-auto max-h-[70vh] min-h-40 max-w-full bg-muted object-contain" />
          {caption ? <p className="p-4 text-sm leading-6 whitespace-pre-line text-foreground [overflow-wrap:anywhere]">{caption}</p> : null}
        </div>
      </div>
    </div>,
    document.body
  );
}

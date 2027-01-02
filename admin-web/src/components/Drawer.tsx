import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useConfirm } from '../context/ConfirmContext';

export default function Drawer({
  open,
  onClose,
  title,
  unsaved = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  /** Something was typed and not saved: closing by Escape, the X or a click outside asks first. */
  unsaved?: boolean;
  children: ReactNode;
}) {
  const confirm = useConfirm();
  const asking = useRef(false);

  const leave = useCallback(async () => {
    if (asking.current) return;
    if (unsaved) {
      asking.current = true;
      const sure = await confirm({ title: 'تطلع بدون حفظ؟', description: 'اللي كتبته هنا ما انحفظ.', confirmLabel: 'اطلع بدون حفظ', cancelLabel: 'كمّل التعديل', destructive: true });
      // The Escape that answers the question is also heard here.
      setTimeout(() => (asking.current = false));
      if (!sure) return;
    }
    onClose();
  }, [unsaved, confirm, onClose]);

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      // A question open above the panel takes Escape for itself.
      if (e.key === 'Escape' && !document.querySelector('[role="alertdialog"]')) void leave();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, leave]);

  return createPortal(
    <>
      <div
        onClick={() => void leave()}
        className={`fixed inset-0 z-[90] bg-black/40 transition-opacity ${open ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
        aria-hidden="true"
      />
      <aside
        className={`fixed inset-y-0 left-0 z-[91] flex w-full max-w-md flex-col border-r border-border bg-card transition-transform duration-200 ${
          open ? 'translate-x-0 shadow-2xl' : '-translate-x-full'
        }`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <h2 className="text-sm font-bold text-foreground">{title}</h2>
          <button onClick={() => void leave()} aria-label="إغلاق" className="rounded-md p-1.5 text-muted-foreground hover:bg-muted">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <line x1="5" y1="5" x2="19" y2="19" />
              <line x1="19" y1="5" x2="5" y2="19" />
            </svg>
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
      </aside>
    </>,
    document.body
  );
}

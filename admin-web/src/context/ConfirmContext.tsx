import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

type ConfirmOptions = {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
};

type PendingConfirm = ConfirmOptions & { resolve: (value: boolean) => void };

type ConfirmState = {
  confirm: (options: ConfirmOptions | string) => Promise<boolean>;
};

const ConfirmContext = createContext<ConfirmState | undefined>(undefined);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<PendingConfirm | null>(null);

  const confirm = useCallback((options: ConfirmOptions | string) => {
    const opts = typeof options === 'string' ? { title: options } : options;
    return new Promise<boolean>((resolve) => {
      setPending({ ...opts, resolve });
    });
  }, []);

  const close = useCallback(
    (result: boolean) => {
      pending?.resolve(result);
      setPending(null);
    },
    [pending]
  );

  useEffect(() => {
    if (!pending) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close(false);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [pending, close]);

  return (
    <ConfirmContext.Provider value={{ confirm }}>
      {children}
      {pending
        ? createPortal(
            <>
              <div onClick={() => close(false)} className="fixed inset-0 z-[150] bg-black/40" aria-hidden="true" />
              <div className="fixed inset-0 z-[151] flex items-center justify-center p-4">
                <div
                  role="alertdialog"
                  aria-modal="true"
                  aria-labelledby="confirm-dialog-title"
                  className="w-full max-w-sm rounded-xl border border-border bg-card p-5 shadow-2xl"
                >
                  <h2 id="confirm-dialog-title" className="mb-1.5 text-sm font-bold text-foreground">
                    {pending.title}
                  </h2>
                  {pending.description ? (
                    <p className="mb-5 text-xs leading-5 whitespace-pre-line text-muted-foreground">{pending.description}</p>
                  ) : (
                    <div className="mb-5" />
                  )}
                  <div className="flex items-center justify-end gap-3">
                    <button
                      autoFocus
                      onClick={() => close(true)}
                      className={`rounded-lg whitespace-nowrap px-4 py-2 text-xs font-bold text-white transition-colors ${
                        pending.destructive ? 'bg-destructive hover:bg-destructive/90' : 'bg-primary hover:bg-primary/90'
                      }`}
                    >
                      {pending.confirmLabel ?? (pending.destructive ? 'حذف' : 'تأكيد')}
                    </button>
                    <button
                      onClick={() => close(false)}
                      className="rounded-lg whitespace-nowrap px-3 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted"
                    >
                      {pending.cancelLabel ?? 'إلغاء'}
                    </button>
                  </div>
                </div>
              </div>
            </>,
            document.body
          )
        : null}
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm must be used inside ConfirmProvider');
  return ctx.confirm;
}

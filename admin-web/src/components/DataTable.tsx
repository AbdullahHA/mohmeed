import { useEffect, useState, type ReactNode } from 'react';

export type DataTableColumn<T> = {
  key: string;
  label: string;
  render: (row: T) => ReactNode;
  className?: string;
};

const PAGE_SIZE = 25;

export default function DataTable<T>({
  columns,
  rows,
  rowKey,
  onRowClick,
  emptyMessage = 'ما فيه بيانات.',
}: {
  columns: DataTableColumn<T>[];
  rows: T[] | null;
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  emptyMessage?: string;
}) {
  const [page, setPage] = useState(0);
  const total = rows?.length ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  // A fresh search/filter can shrink `rows` out from under the current page
  // (and switching tables while mid-page previously left a stale cursor).
  useEffect(() => {
    setPage(0);
  }, [rows === null]);
  useEffect(() => {
    if (page > pageCount - 1) setPage(pageCount - 1);
  }, [page, pageCount]);

  const pageRows = rows === null ? null : rows.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);

  return (
    <div className="surface-card overflow-x-auto">
      <table className="w-full min-w-max text-sm">
        <thead>
          <tr className="border-b border-border bg-muted/50">
            {columns.map((c) => (
              <th key={c.key} className={`whitespace-nowrap px-4 py-3 text-right text-xs font-bold text-muted-foreground ${c.className ?? ''}`}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {pageRows === null ? (
            <tr>
              <td colSpan={columns.length} className="p-4 text-sm text-muted-foreground">
                جاري التحميل...
              </td>
            </tr>
          ) : pageRows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="p-4 text-sm text-muted-foreground">
                {emptyMessage}
              </td>
            </tr>
          ) : (
            pageRows.map((row) => (
              <tr
                key={rowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={onRowClick ? 'cursor-pointer transition-colors hover:bg-muted' : undefined}
              >
                {columns.map((c) => (
                  <td key={c.key} className={`px-4 py-3 text-foreground ${c.className ?? ''}`}>
                    {c.render(row)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
      {total > PAGE_SIZE ? (
        <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs text-muted-foreground">
          <span>
            {page * PAGE_SIZE + 1}–{Math.min(total, page * PAGE_SIZE + PAGE_SIZE)} من {total}
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              disabled={page === 0}
              className="rounded-md border border-border px-3 py-1.5 font-semibold text-foreground transition-colors disabled:cursor-not-allowed disabled:opacity-40 enabled:hover:bg-muted"
            >
              السابق
            </button>
            <span className="num font-semibold text-foreground">
              {page + 1} / {pageCount}
            </span>
            <button
              onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
              disabled={page >= pageCount - 1}
              className="rounded-md border border-border px-3 py-1.5 font-semibold text-foreground transition-colors disabled:cursor-not-allowed disabled:opacity-40 enabled:hover:bg-muted"
            >
              التالي
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

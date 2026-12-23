import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

export type DataTableColumn<T> = {
  key: string;
  label: string;
  render: (row: T) => ReactNode;
  className?: string;
  /** Provide to make this column's header clickable for asc/desc sorting. */
  sortValue?: (row: T) => string | number | null | undefined;
};

export type BulkAction<T> = {
  label: string;
  onClick: (rows: T[], clearSelection: () => void) => void;
  destructive?: boolean;
};

const PAGE_SIZE = 25;

export default function DataTable<T>({
  columns,
  rows,
  rowKey,
  onRowClick,
  emptyMessage = 'ما فيه بيانات.',
  searchPlaceholder = 'بحث...',
  searchFields,
  selectable = false,
  bulkActions,
}: {
  columns: DataTableColumn<T>[];
  rows: T[] | null;
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  emptyMessage?: string;
  /** Placeholder for the built-in search box (only shown when searchFields is provided). */
  searchPlaceholder?: string;
  /** Opt-in: provide to show a built-in search input that filters across these fields of each row. */
  searchFields?: (row: T) => (string | number | null | undefined)[];
  /** Opt-in: show a checkbox column + bulk-action bar. */
  selectable?: boolean;
  /** Buttons shown in the bulk-action bar once rows are selected. The host page decides what each does. */
  bulkActions?: BulkAction<T>[];
}) {
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' } | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const selectAllRef = useRef<HTMLInputElement>(null);

  const searchedRows = useMemo(() => {
    if (rows === null) return null;
    if (!searchFields || !search.trim()) return rows;
    const q = search.trim().toLowerCase();
    return rows.filter((r) => searchFields(r).some((f) => f != null && String(f).toLowerCase().includes(q)));
  }, [rows, search, searchFields]);

  const sortedRows = useMemo(() => {
    if (searchedRows === null) return null;
    if (!sort) return searchedRows;
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.sortValue) return searchedRows;
    const dir = sort.dir === 'asc' ? 1 : -1;
    return [...searchedRows].sort((a, b) => {
      const av = col.sortValue!(a);
      const bv = col.sortValue!(b);
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      if (av < bv) return -1 * dir;
      if (av > bv) return 1 * dir;
      return 0;
    });
  }, [searchedRows, sort, columns]);

  const total = sortedRows?.length ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  // A fresh search/filter can shrink `rows` out from under the current page
  // (and switching tables while mid-page previously left a stale cursor).
  useEffect(() => {
    setPage(0);
  }, [rows === null, search]);
  useEffect(() => {
    if (page > pageCount - 1) setPage(pageCount - 1);
  }, [page, pageCount]);

  // Drop selected keys that no longer exist in the current data (deleted
  // rows, or a reload that replaced the set) so a stale selection can't
  // silently drive a bulk action against rows that aren't there anymore.
  useEffect(() => {
    if (rows === null) return;
    const valid = new Set(rows.map(rowKey));
    setSelected((prev) => {
      let changed = false;
      const next = new Set<string>();
      prev.forEach((k) => {
        if (valid.has(k)) next.add(k);
        else changed = true;
      });
      return changed ? next : prev;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows]);

  const pageRows = sortedRows === null ? null : sortedRows.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);

  const allKeysInView = useMemo(() => (sortedRows ?? []).map(rowKey), [sortedRows, rowKey]);
  const allSelected = allKeysInView.length > 0 && allKeysInView.every((k) => selected.has(k));
  const someSelected = allKeysInView.some((k) => selected.has(k));
  const selectedRows = useMemo(
    () => (sortedRows ?? []).filter((r) => selected.has(rowKey(r))),
    [sortedRows, selected, rowKey]
  );

  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = !allSelected && someSelected;
  }, [allSelected, someSelected]);

  const toggleSelectAll = () => {
    setSelected(allSelected ? new Set() : new Set(allKeysInView));
  };
  const toggleRow = (key: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };
  const clearSelection = () => setSelected(new Set());

  const toggleSort = (key: string) => {
    setSort((prev) => {
      if (prev?.key !== key) return { key, dir: 'asc' };
      if (prev.dir === 'asc') return { key, dir: 'desc' };
      return null;
    });
  };

  const sortable = columns.filter((c) => c.sortValue);
  const colSpan = columns.length + (selectable ? 1 : 0);

  return (
    <div className="surface-card overflow-hidden">
      {searchFields ? (
        <div className="border-b border-border p-3">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={searchPlaceholder}
            className="input min-w-0 sm:max-w-sm"
          />
        </div>
      ) : null}

      {selectable && selectedRows.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-secondary/40 px-4 py-2 text-xs">
          <span className="font-bold text-foreground">{selectedRows.length} محدد</span>
          <div className="flex items-center gap-2">
            {(bulkActions ?? []).map((a) => (
              <button
                key={a.label}
                onClick={() => a.onClick(selectedRows, clearSelection)}
                className={`rounded-full whitespace-nowrap border px-3 py-1.5 font-bold transition-colors ${
                  a.destructive
                    ? 'border-destructive text-destructive hover:bg-destructive/10'
                    : 'border-border text-foreground hover:bg-muted'
                }`}
              >
                {a.label}
              </button>
            ))}
            <button onClick={clearSelection} className="font-semibold text-muted-foreground transition-colors hover:text-foreground">
              إلغاء التحديد
            </button>
          </div>
        </div>
      ) : null}

      {sortable.length > 0 && total > 1 ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-muted/50 px-4 py-2 text-xs text-muted-foreground sm:hidden">
          رتّب حسب
          {sortable.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => toggleSort(c.key)}
              className={`inline-flex min-h-9 items-center gap-1 rounded-full px-3 font-bold ${
                sort?.key === c.key ? 'bg-secondary text-primary-ink' : 'text-foreground'
              }`}
            >
              {c.label}
              <SortArrow dir={sort?.key === c.key ? sort.dir : undefined} />
            </button>
          ))}
        </div>
      ) : null}

      {/* On a phone each row is a card: a wide table would push the action
          buttons off the edge, where nobody knows to scroll for them. On a wider screen the unlabelled
          column (the buttons) sticks to the edge for the same reason. */}
      <div className="overflow-x-auto">
        <table className="w-full text-sm max-sm:block sm:min-w-max">
          <thead className="max-sm:hidden">
            <tr className="border-b border-border bg-muted/50">
              {selectable ? (
                <th className="w-10 whitespace-nowrap px-4 py-3">
                  <input
                    ref={selectAllRef}
                    type="checkbox"
                    checked={allSelected}
                    onChange={toggleSelectAll}
                    aria-label="تحديد الكل"
                  />
                </th>
              ) : null}
              {columns.map((c) => (
                <th key={c.key} className={`whitespace-nowrap px-4 py-3 text-right text-xs font-bold text-muted-foreground ${c.className ?? ''}`}>
                  {c.sortValue ? (
                    <button
                      type="button"
                      onClick={() => toggleSort(c.key)}
                      className="inline-flex items-center gap-1 transition-colors hover:text-foreground"
                    >
                      {c.label}
                      <SortArrow dir={sort?.key === c.key ? sort.dir : undefined} />
                    </button>
                  ) : (
                    c.label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border max-sm:block">
            {pageRows === null ? (
              <tr>
                <td colSpan={colSpan} className="p-4 text-sm text-muted-foreground">
                  جاري التحميل...
                </td>
              </tr>
            ) : pageRows.length === 0 ? (
              <tr>
                <td colSpan={colSpan} className="p-4 text-sm text-muted-foreground">
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              pageRows.map((row) => {
                const key = rowKey(row);
                return (
                  <tr
                    key={key}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    className={`max-sm:flex max-sm:flex-wrap max-sm:items-center max-sm:gap-x-5 max-sm:gap-y-2 max-sm:px-4 max-sm:py-3 ${
                      onRowClick ? 'cursor-pointer transition-colors hover:bg-muted' : ''
                    }`}
                  >
                    {selectable ? (
                      <td className="px-4 py-3 max-sm:p-0" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={selected.has(key)}
                          onChange={() => toggleRow(key)}
                          aria-label="تحديد الصف"
                        />
                      </td>
                    ) : null}
                    {columns.map((c, i) => (
                      <td
                        key={c.key}
                        className={`px-4 py-3 text-foreground max-sm:p-0 sm:h-13 ${
                          i === 0 ? 'max-sm:min-w-0 max-sm:flex-1 max-sm:basis-3/4' : c.label ? 'max-sm:max-w-full' : 'max-sm:basis-full sm:sticky sm:left-0 sm:bg-card'
                        } ${c.className ?? ''}`}
                      >
                        {i > 0 && c.label ? <div className="text-xs text-muted-foreground sm:hidden">{c.label}</div> : null}
                        <div className="max-w-80 break-words max-sm:max-w-full">{c.render(row)}</div>
                      </td>
                    ))}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      {total > PAGE_SIZE ? (
        <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs text-muted-foreground">
          <span>
            {page * PAGE_SIZE + 1}–{Math.min(total, page * PAGE_SIZE + PAGE_SIZE)} من {total}
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              disabled={page === 0}
              className="rounded-full whitespace-nowrap border border-border px-3 py-1.5 font-semibold text-foreground transition-colors disabled:cursor-not-allowed disabled:opacity-40 enabled:hover:bg-muted"
            >
              السابق
            </button>
            <span className="num font-semibold text-foreground">
              {page + 1} / {pageCount}
            </span>
            <button
              onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
              disabled={page >= pageCount - 1}
              className="rounded-full whitespace-nowrap border border-border px-3 py-1.5 font-semibold text-foreground transition-colors disabled:cursor-not-allowed disabled:opacity-40 enabled:hover:bg-muted"
            >
              التالي
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function SortArrow({ dir }: { dir?: 'asc' | 'desc' }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={dir ? 'opacity-100' : 'opacity-30'}>
      {dir === 'desc' ? <path d="M6 9l6 6 6-6" /> : <path d="M6 15l6-6 6 6" />}
    </svg>
  );
}

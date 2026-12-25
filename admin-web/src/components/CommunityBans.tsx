import type { Ban } from '../lib/communityBans';
import DataTable, { type DataTableColumn } from './DataTable';

export default function CommunityBans({
  bans,
  onRetry,
  onLift,
}: {
  bans: Ban[] | 'loading' | 'failed';
  onRetry: () => void;
  onLift: (ban: Ban) => void;
}) {
  const columns: DataTableColumn<Ban>[] = [
    { key: 'name', label: 'العضو', render: (b) => <span className="font-bold">{b.name}</span> },
    { key: 'community', label: 'المجتمع', render: (b) => b.community_name },
    {
      key: 'since',
      label: 'من يوم',
      className: 'num text-xs text-muted-foreground',
      render: (b) => new Date(b.created_at).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn'),
    },
    {
      key: 'actions',
      label: '',
      render: (b) => (
        <button
          onClick={() => onLift(b)}
          className="rounded-lg whitespace-nowrap border border-border px-3 py-1.5 text-xs font-bold text-foreground transition-colors hover:bg-muted max-sm:min-h-11"
        >
          ارفع المنع
        </button>
      ),
    },
  ];

  return (
    <section aria-label="ممنوعين من المجتمعات" className="mt-8">
      <h2 className="text-sm font-bold text-foreground">ممنوعين من المجتمعات</h2>
      <p className="mt-1 mb-3 text-xs text-muted-foreground">اللي ينشال من مجتمع ما يقدر يرجع له لين ترفع المنع عنه.</p>
      {bans === 'failed' ? (
        <div role="alert" className="surface-card flex items-center justify-between gap-3 p-4 text-sm text-destructive">
          <span>ما انحمّلت قائمة الممنوعين.</span>
          <button type="button" onClick={onRetry} className="shrink-0 font-bold underline">
            إعادة المحاولة
          </button>
        </div>
      ) : (
        <DataTable
          columns={columns}
          rows={bans === 'loading' ? null : bans}
          rowKey={(b) => `${b.community_id}:${b.profile_id}`}
          emptyMessage="ما فيه أحد ممنوع الحين"
        />
      )}
    </section>
  );
}

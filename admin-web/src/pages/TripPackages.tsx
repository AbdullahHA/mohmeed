import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { logAction } from '../lib/auditLog';
import { countOf, DAYS } from '../lib/arabicCount';
import { friendlyDbError } from '../lib/friendlyError';
import { planDays, type PlanStep } from '../lib/tripPackages';
import { useToast } from '../context/ToastContext';
import DataTable, { type DataTableColumn } from '../components/DataTable';
import Switch from '../components/Switch';

type Row = { id: string; title: string; destination_id: string; image_url: string; itinerary: PlanStep[] | null; is_active: boolean };
type City = { id: string; name: string; image_url: string };

export default function TripPackages() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [cities, setCities] = useState<City[]>([]);
  const [savingId, setSavingId] = useState<string | null>(null);

  const load = async () => {
    const [{ data }, { data: destinations }] = await Promise.all([
      supabase.from('trip_packages').select('id,title,destination_id,image_url,itinerary,is_active').order('sort_order').order('created_at'),
      supabase.from('destinations').select('id,name,image_url'),
    ]);
    setCities(destinations ?? []);
    setRows(data ?? []);
  };

  useEffect(() => {
    load();
  }, []);

  const toggle = async (row: Row, is_active: boolean) => {
    setSavingId(row.id);
    const { data, error } = await supabase
      .from('trip_packages')
      .update({ is_active, updated_at: new Date().toISOString() })
      .eq('id', row.id)
      .select('id');
    setSavingId(null);
    // No row back means the role may look but not change.
    if (error || !data?.length) {
      showToast(`ما تغيّرت «${row.title}». ${friendlyDbError(error ?? { code: '42501' })}`);
      return;
    }
    showToast(is_active ? `ظهرت «${row.title}»` : `اختفت «${row.title}»`);
    logAction({
      type: 'content',
      action: is_active ? 'إظهار رحلة جاهزة' : 'إخفاء رحلة جاهزة',
      target: row.title,
      diff: { is_active: { before: row.is_active, after: is_active } },
    });
    load();
  };

  const columns: DataTableColumn<Row>[] = [
    {
      key: 'title',
      label: 'الرحلة',
      sortValue: (r) => r.title,
      render: (r) => {
        const city = cities.find((c) => c.id === r.destination_id);
        return (
          <div className="flex items-center gap-3">
            <img src={r.image_url || city?.image_url} alt="" className="h-12 w-12 shrink-0 rounded-md bg-muted object-cover" />
            <div className="min-w-0">
              <div className="font-bold text-foreground">{r.title}</div>
              <div className="text-xs text-muted-foreground">{city?.name ?? r.destination_id}</div>
            </div>
          </div>
        );
      },
    },
    {
      key: 'days',
      label: 'المدة',
      className: 'num',
      render: (r) => {
        const days = planDays(r.itinerary ?? []);
        return days ? countOf(days, DAYS) : 'بدون أيام محددة';
      },
    },
    {
      key: 'status',
      label: 'الحالة',
      render: (r) => (
        <div className="flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
          <Switch checked={r.is_active} onChange={(on) => toggle(r, on)} label={`إظهار ${r.title}`} disabled={savingId === r.id} />
          {r.is_active ? (
            <span className="badge bg-success-soft text-success-ink">ظاهرة</span>
          ) : (
            <span className="badge bg-muted text-muted-foreground">مخفية</span>
          )}
        </div>
      ),
    },
  ];

  return (
    <div>
      <h1 className="mb-1 text-xl font-bold text-foreground">الرحلات الجاهزة</h1>
      <p className="mb-6 text-sm text-muted-foreground">
        الخطط اللي تطلع باسم فريقكم في «رحلات جاهزة» بالتطبيق. أخفِ أي خطة وترجعها متى ما بغيت، واضغط عليها عشان تعدلها. فيه خطط ثانية جاية مع التطبيق نفسه، وما تتعدل من هنا.
      </p>
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        onRowClick={(r) => navigate(`/trip-packages/${r.id}`)}
        emptyMessage="ما فيه رحلات جاهزة بعد"
      />
    </div>
  );
}

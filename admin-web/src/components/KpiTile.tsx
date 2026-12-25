import type { ReactNode } from 'react';
import Sparkline from './Sparkline';

export default function KpiTile({
  icon,
  iconBg,
  iconColor,
  label,
  value,
  deltaPercent,
  deltaLabel,
  trend,
}: {
  icon: ReactNode;
  iconBg: string;
  iconColor: string;
  label: string;
  value: number | null;
  deltaPercent: number | null;
  deltaLabel: string;
  /** Optional daily values (oldest → newest) rendered as a small trend line in the tile. */
  trend?: number[];
}) {
  const hasDelta = deltaPercent != null && Number.isFinite(deltaPercent);
  const isFlat = hasDelta && Math.abs(deltaPercent!) < 0.5;
  const isUp = hasDelta && deltaPercent! > 0;
  const magnitude = hasDelta ? Math.abs(deltaPercent!) : 0;
  const capped = magnitude > 999;
  const displayMagnitude = capped ? 999 : magnitude;

  return (
    <div className="surface-card p-5">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex h-9 w-9 items-center justify-center rounded-full" style={{ backgroundColor: iconBg, color: iconColor }}>
          {icon}
        </div>
        {hasDelta ? (
          <span
            className={`badge gap-1 ${
              isFlat ? 'bg-muted text-muted-foreground' : isUp ? 'bg-success-soft text-success-ink' : 'bg-destructive-soft text-destructive-ink'
            }`}
          >
            {isFlat ? null : isUp ? <ArrowUp /> : <ArrowDown />}
            {capped ? '+' : ''}
            {displayMagnitude.toFixed(0)}%
          </span>
        ) : null}
      </div>
      <div className="num text-2xl font-bold text-foreground">{value ?? '—'}</div>
      {trend && trend.length > 1 ? (
        <div className="mt-2">
          <Sparkline data={trend} color={iconColor} />
        </div>
      ) : null}
      <div className="mt-1 text-sm text-muted-foreground">{label}</div>
      {hasDelta ? <div className="mt-0.5 text-xs text-muted-foreground">{deltaLabel}</div> : null}
    </div>
  );
}

function ArrowUp() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 19V5M5 12l7-7 7 7" />
    </svg>
  );
}
function ArrowDown() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 5v14M5 12l7 7 7-7" />
    </svg>
  );
}

import type { StatusTone } from '../components/StatusPill';

export type TicketStatus = 'open' | 'in_progress' | 'closed';

/** How a support ticket stands for the person who opened it. On the dashboard the team sees the other side of it: «ينتظر ردك». */
export function ticketState(status: TicketStatus, answered: boolean): { tone: StatusTone; label: string } {
  if (status === 'closed') return { tone: 'done', label: 'مغلقة' };
  if (answered) return { tone: 'done', label: 'وصلك رد' };
  return { tone: 'waiting', label: status === 'open' ? 'مفتوحة' : 'قيد المتابعة' };
}

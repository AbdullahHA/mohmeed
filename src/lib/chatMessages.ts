type Message = { id: string; at: number };

/** Newest first, without repeats: a message can arrive live and from a reload. */
export function mergeMessages<T extends Message>(current: T[], incoming: T[]): T[] {
  const byId = new Map([...current, ...incoming].map((m) => [m.id, m]));
  return [...byId.values()].sort((a, b) => b.at - a.at);
}

/**
 * Adds the newest page to what is on screen. When a whole page is new, there
 * may be more messages between it and the older ones, so those are let go:
 * scrolling up loads them again in order, without a gap.
 */
export function mergeLatest<T extends Message>(current: T[], page: T[], pageSize: number): T[] {
  const oldest = page[page.length - 1];
  const gap = page.length === pageSize && !current.some((m) => m.id === oldest.id);
  return mergeMessages(gap ? current.filter((m) => m.at >= oldest.at) : current, page);
}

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

/**
 * What was on screen when the newest page was asked for, belongs in it, and
 * didn't come back: deleted since. Messages that arrived in between were not on
 * screen yet, so they are never counted.
 */
export function missingFrom<T extends Message>(shown: T[], page: T[], pageSize: number): string[] {
  const back = new Set(page.map((m) => m.id));
  // A full page may stop in the middle of one moment, so its last one doesn't count.
  const from = page.length === pageSize ? page[page.length - 1].at : -Infinity;
  return shown.filter((m) => m.at > from && !back.has(m.id)).map((m) => m.id);
}

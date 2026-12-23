let next = 0;

/**
 * A channel name no other open screen uses. Supabase hands back the existing
 * channel when a name repeats, and adding a listener to one that already
 * subscribed throws, which takes the whole app down. The same screen can be
 * open twice in the stack, or reopened while the old channel is still closing.
 *
 * Only for database changes. Presence and broadcast need the same name on
 * every phone.
 */
export function uniqueTopic(name: string): string {
  next += 1;
  return `${name}-${Date.now()}-${next}`;
}

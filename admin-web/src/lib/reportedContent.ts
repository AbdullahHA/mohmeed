import { supabase } from './supabase';
import { friendlyDbError } from './friendlyError';
import type { AdminRole } from './roles';

export type ContentAction = 'hide' | 'delete' | 'unpublish';

type Rule = {
  label: string;
  table: string;
  /** The column naming who wrote it. */
  author: string;
  text: string;
  image?: string;
  /** Hiding can be undone, so it is used wherever the table supports it. */
  action?: ContentAction;
  roles?: AdminRole[];
};

// The kinds the app sends (0084_release_safety.sql). An action is listed only
// where the table's own policy lets staff do it. A trip message can be read
// only once it has been reported.
const RULES: Record<string, Rule> = {
  post: { label: 'منشور', table: 'travel_posts', author: 'user_id', text: 'caption', image: 'image_url', action: 'hide', roles: ['owner', 'mod'] },
  place_rating: { label: 'تقييم مكان', table: 'place_quick_ratings', author: 'user_id', text: 'note', action: 'hide', roles: ['owner', 'mod'] },
  guide_review: { label: 'تقييم مرشد', table: 'guide_reviews', author: 'tourist_user_id', text: 'comment', action: 'delete', roles: ['owner', 'mod'] },
  community_message: { label: 'رسالة في مجتمع', table: 'community_messages', author: 'from_id', text: 'text', action: 'delete', roles: ['owner', 'mod', 'support'] },
  check_in: { label: 'تسجيل وصول', table: 'check_ins', author: 'user_id', text: 'note', image: 'photo_url', action: 'delete', roles: ['owner', 'mod'] },
  check_in_comment: { label: 'تعليق على تسجيل وصول', table: 'check_in_comments', author: 'user_id', text: 'text', action: 'delete', roles: ['owner', 'mod'] },
  trip_message: { label: 'رسالة في محادثة رحلة', table: 'trip_messages', author: 'from_id', text: 'text', action: 'delete', roles: ['owner', 'mod'] },
  // Staff can't open trips, so a published one is read the way the app reads it.
  published_trip: { label: 'رحلة منشورة', table: 'trips', author: 'owner_id', text: 'title', action: 'unpublish', roles: ['owner', 'mod'] },
};

// Private chats: staff see the reported message only, as the server copied it.
const PRIVATE_LABELS: Record<string, string> = { direct_message: 'رسالة خاصة', guide_message: 'رسالة مع مرشد' };

export function contentLabel(kind: string): string {
  return RULES[kind]?.label ?? PRIVATE_LABELS[kind] ?? 'محتوى';
}

const IMAGE_PREFIX = '__IMAGE__:';
// What the app sends as a card and stores as a code.
const CARDS: [prefix: string, label: string][] = [
  [IMAGE_PREFIX, 'صورة'],
  ['__POLL__:', 'تصويت'],
  ['__PLACE_SHARE__:', 'مكان من التطبيق'],
  ['__LOCATION_SHARE__:', 'موقع على الخريطة'],
];

/** The words of a message, or what it was when it had none. */
export function messageText(text: string): string {
  return CARDS.find(([prefix]) => text.startsWith(prefix))?.[1] ?? text;
}

const photoPath = (text: string | null | undefined) => (text?.startsWith(IMAGE_PREFIX) ? text.slice(IMAGE_PREFIX.length) : null);

/** What is stored now, read from the table and not from the report. */
export type StoredContent = { text: string; imageUrl: string | null; hidden: boolean };

type Reported = {
  content_kind?: string | null;
  content_id?: string | null;
  content_text?: string | null;
  /** The server copied `content_text` from the message itself. */
  verified?: boolean;
  /** Null when the writer deleted their account. */
  reported_user_id: string | null;
};

export const contentKey = (r: Reported) => `${r.content_kind}:${r.content_id}:${r.reported_user_id}`;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * Loads the reported content itself. A kind that can't be read is left out of
 * `checked`, so "not found" is only claimed when the table really was read.
 */
export async function loadStoredContent(reports: Reported[]) {
  const found = new Map<string, StoredContent>();
  const checked = new Set<string>();
  await Promise.all(
    Object.entries(RULES).map(async ([kind, rule]) => {
      const ids = [
        ...new Set(reports.filter((r) => r.content_kind === kind && UUID.test(r.content_id ?? '')).map((r) => r.content_id as string)),
      ];
      if (ids.length === 0) return;
      if (kind === 'published_trip') {
        const trips = await Promise.all(ids.map((id) => supabase.rpc('get_published_trip', { _trip_id: id })));
        if (trips.some((t) => t.error)) return;
        checked.add(kind);
        trips.forEach(({ data: trip }, i) => {
          if (!trip) return;
          found.set(contentKey({ content_kind: kind, content_id: ids[i], reported_user_id: trip.owner_id }), {
            text: [trip.title, ...(trip.items ?? []).map((item: { title: string }) => item.title)].join('، ').slice(0, 300),
            imageUrl: /^https:/.test(trip.cover_image_url ?? '') ? trip.cover_image_url : null,
            hidden: false,
          });
        });
        return;
      }
      const { data, error } = await supabase.from(rule.table).select('*').in('id', ids);
      if (error) return;
      checked.add(kind);
      for (const row of (data ?? []) as Record<string, any>[]) {
        // Keyed by the author too: a report can name any id, and only content
        // written by the reported person may be acted on from their report.
        found.set(contentKey({ content_kind: kind, content_id: row.id, reported_user_id: row[rule.author] }), {
          text: row[rule.text] ?? '',
          imageUrl: rule.image ? row[rule.image] : null,
          hidden: row.hidden === true,
        });
      }
    })
  );

  // Trip photos are private, and staff may open only the reported ones.
  const paths = new Set(
    [...reports.filter((r) => r.verified).map((r) => r.content_text), ...[...found.values()].map((c) => c.text)].flatMap((text) => photoPath(text) ?? [])
  );
  const tripPhotos = new Map<string, string>();
  if (paths.size > 0) {
    const { data: signed } = await supabase.storage.from('trip-chat').createSignedUrls([...paths], 3600);
    for (const s of signed ?? []) if (s.path && s.signedUrl) tripPhotos.set(s.path, s.signedUrl);
  }
  const readable = (text: string) => ({ text: messageText(text), isPhoto: photoPath(text) !== null, photo: tripPhotos.get(photoPath(text) ?? '') ?? null });
  for (const content of found.values()) {
    const { text, photo } = readable(content.text);
    content.text = photo ? '' : text;
    content.imageUrl ??= photo;
  }

  /** What the server copied from the message when it was reported. Null when the words are the reporter's. */
  const copyOf = (r: Reported) => (r.verified && r.content_text != null ? readable(r.content_text) : null);
  return { found, checked, copyOf };
}

/** Staff may remove the one message a verified report is about. Same roles as the function in the database. */
export const canRemoveMessage = (report: Reported, role: AdminRole) => report.verified === true && ['owner', 'mod'].includes(role);

/** Removes the message a report is about. `removed` is false when it was already gone. */
export async function removeReportedMessage(report: { id: string; content_text?: string | null }): Promise<{ removed: boolean; error: string | null }> {
  const { data, error } = await supabase.rpc('remove_reported_message', { _report_id: report.id });
  const path = photoPath(report.content_text);
  if (!error && path) await supabase.storage.from('trip-chat').remove([path]);
  return { removed: data === true, error: error ? friendlyDbError(error) : null };
}

export function contentAction(kind: string | null | undefined, role: AdminRole): ContentAction | null {
  const rule = kind ? RULES[kind] : undefined;
  return rule?.action && rule.roles?.includes(role) ? rule.action : null;
}

/** Hides, shows again or deletes. Returns an error message, or null when done. */
export async function moderateContent(report: Reported, change: ContentAction | 'show'): Promise<string | null> {
  const rule = RULES[report.content_kind ?? ''];
  if (!rule || !report.content_id || !report.reported_user_id) return 'هذا المحتوى ما ينشال من هنا';
  if (change === 'unpublish') {
    const { error } = await supabase.rpc('admin_unpublish_trip', { _trip_id: report.content_id });
    return error?.message ?? null;
  }
  const table = supabase.from(rule.table);
  const query = change === 'delete' ? table.delete() : table.update({ hidden: change === 'hide' });
  const { data, error } = await query.eq('id', report.content_id).eq(rule.author, report.reported_user_id).select('id');
  if (error) return error.message;
  return data?.length ? null : 'ما لقيناه. يمكن انحذف من قبل، أو دورك ما يسمح';
}

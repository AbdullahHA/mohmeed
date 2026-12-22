import { supabase } from './supabase';

// --- Delivery-status tracking (client side) --------------------------------
//
// ASSUMPTION: a separate agent is adding backend support for per-notification
// delivery tracking tonight. This file is built against the following
// guessed schema — if the real migration differs, the column/table names
// only need updating in this one file (the UI consuming it doesn't touch
// Supabase directly):
//
//   table "notification_deliveries"
//     id            uuid primary key
//     profile_id    uuid references profiles(id)   -- recipient
//     title         text
//     body          text null
//     category      text null   -- sound-category tag, see lib/notificationSounds.ts
//     data          jsonb null
//     sent_at       timestamptz not null
//     delivered_at  timestamptz null   -- set once the device/Expo receipt confirms delivery
//     opened_at     timestamptz null   -- set once the user taps the notification
//
// This is distinct from the existing `notifications_log` table (which only
// records admin broadcasts in aggregate — title/body/recipient_count — with
// no per-recipient or per-user row), and from the in-app `notifications`
// feed table (friend requests, trip invites, etc. — unrelated to push
// delivery). A per-recipient table is the only shape that can answer "did
// *my* notifications actually arrive/get opened", which is what this screen
// needs.
export type NotificationDeliveryStatus = 'sent' | 'delivered' | 'opened';

export type NotificationDeliveryRecord = {
  id: string;
  title: string;
  body: string | null;
  category: string | null;
  sentAt: string;
  deliveredAt: string | null;
  openedAt: string | null;
};

const TABLE = 'notification_deliveries';

export function getDeliveryStatus(
  row: Pick<NotificationDeliveryRecord, 'deliveredAt' | 'openedAt'>
): NotificationDeliveryStatus {
  if (row.openedAt) return 'opened';
  if (row.deliveredAt) return 'delivered';
  return 'sent';
}

export async function fetchRecentNotificationDeliveries(
  profileId: string,
  limit = 30
): Promise<{ data: NotificationDeliveryRecord[]; error: string | null }> {
  const { data, error } = await supabase
    .from(TABLE)
    .select('id,title,body,category,sent_at,delivered_at,opened_at')
    .eq('profile_id', profileId)
    .order('sent_at', { ascending: false })
    .limit(limit);

  if (error) {
    // Table/columns may genuinely not exist yet if the backend piece hasn't
    // shipped — the screen treats this the same as "no data" rather than a
    // hard failure, since it's an expected state tonight.
    return { data: [], error: error.message };
  }

  return {
    data: (data ?? []).map(
      (row: {
        id: string;
        title: string;
        body: string | null;
        category: string | null;
        sent_at: string;
        delivered_at: string | null;
        opened_at: string | null;
      }) => ({
        id: row.id,
        title: row.title,
        body: row.body ?? null,
        category: row.category ?? null,
        sentAt: row.sent_at,
        deliveredAt: row.delivered_at ?? null,
        openedAt: row.opened_at ?? null,
      })
    ),
    error: null,
  };
}

// --- Client-side acknowledgements -------------------------------------------
//
// If the backend includes a `data.deliveryId` field in the push payload
// (matching a notification_deliveries.id row), the client can ack
// receipt/open the moment it actually happens on-device, instead of relying
// only on a server-side read receipt. Wired up from
// lib/pushNotifications.ts's notification listeners. Best-effort: failures
// are swallowed since this is a supplementary signal, not critical path —
// worst case, a notification just shows as "sent" instead of "delivered".
export async function ackNotificationDelivered(deliveryId: string): Promise<void> {
  try {
    await supabase
      .from(TABLE)
      .update({ delivered_at: new Date().toISOString() })
      .eq('id', deliveryId)
      .is('delivered_at', null);
  } catch {
    // best-effort, see note above
  }
}

export async function ackNotificationOpened(deliveryId: string): Promise<void> {
  try {
    await supabase
      .from(TABLE)
      .update({ opened_at: new Date().toISOString() })
      .eq('id', deliveryId)
      .is('opened_at', null);
  } catch {
    // best-effort, see note above
  }
}

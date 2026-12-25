import { supabase } from './supabase';

// One row per phone notification sent, with when it arrived and was opened.
const TABLE = 'notification_deliveries';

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

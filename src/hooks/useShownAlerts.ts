import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { AppNotification } from '../types';

// Who an alert is about, under the name each kind keeps it.
const PERSON_KEYS = ['senderId', 'friendId', 'followerId', 'personId', 'profileId'] as const;

export function aboutBlocked(alert: Pick<AppNotification, 'type' | 'data'>, blocked: ReadonlySet<string>): boolean {
  const data = alert.data ?? {};
  // A message from a guide names the listing and the conversation, not the person.
  const keys = alert.type === 'guide_message' ? (['guideId', 'conversationId'] as const) : PERSON_KEYS;
  return keys.some((key) => blocked.has(String(data[key])));
}

/** The alerts without the ones about people this person blocked. */
export function useShownAlerts(alerts: AppNotification[], blockedUserIds: string[]): AppNotification[] {
  const [guideChats, setGuideChats] = useState<string[]>([]);
  const people = [...blockedUserIds].sort().join(',');
  const hasGuideAlerts = alerts.some((a) => a.type === 'guide_message');

  useEffect(() => {
    setGuideChats([]);
    if (!people || !hasGuideAlerts) return;
    let cancelled = false;
    const ids = people.split(',');
    void Promise.all([
      supabase.from('tour_guides').select('id').in('applicant_id', ids),
      supabase.from('tour_guide_conversations').select('id').in('tourist_user_id', ids),
    ]).then((answers) => {
      if (!cancelled) setGuideChats(answers.flatMap(({ data }) => (data ?? []).map((row) => row.id as string)));
    });
    return () => {
      cancelled = true;
    };
  }, [people, hasGuideAlerts]);

  return useMemo(() => {
    if (!people) return alerts;
    const blocked = new Set([...people.split(','), ...guideChats]);
    return alerts.filter((a) => !aboutBlocked(a, blocked));
  }, [alerts, people, guideChats]);
}

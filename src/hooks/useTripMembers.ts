import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import type { Trip } from '../types';

export type TripMember = { id: string; name: string; avatarUrl: string | null };
export type TripMemberRole = 'organizer' | 'member' | 'viewer';

/**
 * Who is on a trip and what each may do, plus the names of people who left it
 * but still appear in its expenses.
 */
export function useTripMembers(trip: Trip | undefined) {
  const { profile } = useAuth();
  const [people, setPeople] = useState<TripMember[]>([]);
  const [roles, setRoles] = useState<Record<string, TripMemberRole>>({});

  const memberIds = trip?.memberIds ?? [];
  const everyone = [
    ...new Set([
      ...memberIds,
      ...(trip?.budgetItems ?? []).flatMap((b) => [...(b.paidBy ? [b.paidBy] : []), ...b.splitBetween]),
      ...(trip?.settlements ?? []).flatMap((s) => [s.fromId, s.toId]),
    ]),
  ].sort();

  useEffect(() => {
    if (everyone.length === 0) return;
    let cancelled = false;
    supabase
      .from('profiles')
      .select('id,name,avatar_url')
      .in('id', everyone)
      .then(({ data }) => {
        if (cancelled || !data) return;
        setPeople(data.map((r: any) => ({ id: r.id, name: r.name, avatarUrl: r.avatar_url ?? null })));
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [everyone.join(',')]);

  useEffect(() => {
    if (!trip) return;
    let cancelled = false;
    supabase
      .from('trip_members')
      .select('profile_id,role')
      .eq('trip_id', trip.id)
      .then(({ data }) => {
        if (cancelled || !data) return;
        setRoles(Object.fromEntries((data as any[]).map((r) => [r.profile_id, r.role])));
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip?.id, memberIds.join(',')]);

  const personOf = (id: string) => people.find((p) => p.id === id);
  const roleOf = (id: string): TripMemberRole => (id === trip?.ownerId ? 'organizer' : roles[id] ?? 'member');

  // The trip's creator first, then everyone in the order they joined.
  const members: TripMember[] = memberIds.map((id) => personOf(id) ?? { id, name: 'عضو', avatarUrl: null });

  const changeRole = async (memberId: string, role: TripMemberRole): Promise<boolean> => {
    if (!trip || memberId === trip.ownerId) return false;
    const { error } = await supabase
      .from('trip_members')
      .update({ role })
      .eq('trip_id', trip.id)
      .eq('profile_id', memberId);
    if (!error) setRoles((prev) => ({ ...prev, [memberId]: role }));
    return !error;
  };

  return {
    members,
    roleOf,
    changeRole,
    personOf,
    nameOf: (id: string) => (id === profile?.id ? 'أنت' : personOf(id)?.name ?? 'عضو'),
    isOrganizer: !!profile && roleOf(profile.id) === 'organizer',
    isViewer: !!profile && roleOf(profile.id) === 'viewer',
    /** Dates, budget and deleting belong to whoever created the trip. */
    isOwner: !!profile && trip?.ownerId === profile.id,
  };
}

import React, { useEffect, useMemo, useState } from 'react';
import { View, StyleSheet, Pressable, ActivityIndicator, TouchableOpacity } from 'react-native';
import Text from './Text';
import { Ionicons } from '@expo/vector-icons';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { supabase } from '../lib/supabase';
import { onReturn, uniqueTopic } from '../lib/realtimeTopic';
import type { TripMessagePoll, TripPollVote } from '../types';

type Props = {
  pollId: string;
  meId: string;
  /** Holding an answer opens the message's menu, like holding any message. */
  onLongPress?: () => void;
};

function mapPoll(row: any): TripMessagePoll {
  return {
    id: row.id,
    tripId: row.trip_id,
    createdBy: row.created_by,
    question: row.question,
    options: row.options,
    allowMultiple: row.allow_multiple,
  };
}

function mapVote(row: any): TripPollVote {
  return { pollId: row.poll_id, voterId: row.voter_id, optionIndex: row.option_index };
}

export default function PollMessageCard({ pollId, meId, onLongPress }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [poll, setPoll] = useState<TripMessagePoll | null>(null);
  const [votes, setVotes] = useState<TripPollVote[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);

    (async () => {
      const [pollRes, votesRes] = await Promise.all([
        supabase.from('trip_message_polls').select('*').eq('id', pollId).single(),
        supabase.from('trip_poll_votes').select('*').eq('poll_id', pollId),
      ]);
      if (cancelled) return;
      if (!pollRes.data || votesRes.error) {
        setFailed(true);
        return;
      }
      setPoll(mapPoll(pollRes.data));
      setVotes(votesRes.data.map(mapVote));
    })();

    const channel = supabase
      .channel(uniqueTopic(`poll-votes-${pollId}`))
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'trip_poll_votes', filter: `poll_id=eq.${pollId}` },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const row = mapVote(payload.new);
            setVotes((prev) =>
              prev.some((v) => v.voterId === row.voterId && v.optionIndex === row.optionIndex) ? prev : [...prev, row]
            );
          } else if (payload.eventType === 'DELETE') {
            const row = payload.old as any;
            setVotes((prev) => prev.filter((v) => !(v.voterId === row.voter_id && v.optionIndex === row.option_index)));
          }
        }
      )
      .subscribe(onReturn(() => setAttempt((n) => n + 1)));

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [pollId, attempt]);

  if (!poll) {
    return failed ? (
      <TouchableOpacity style={[styles.card, styles.failed]} activeOpacity={0.8} accessibilityRole="button" onPress={() => setAttempt((n) => n + 1)}>
        <Ionicons name="refresh" size={iconSize.md} color={colors.primaryInk} />
        <Text style={styles.footer}>ما تحمّلت، اضغط للإعادة</Text>
      </TouchableOpacity>
    ) : (
      <View style={styles.card}>
        <ActivityIndicator color={colors.primaryInk} />
      </View>
    );
  }

  const myVotes = votes.filter((v) => v.voterId === meId).map((v) => v.optionIndex);
  const totalVoters = new Set(votes.map((v) => v.voterId)).size;

  const toggleOption = async (index: number) => {
    if (busy) return;
    setBusy(true);
    const prevVotes = votes;
    const alreadyMine = myVotes.includes(index);
    if (alreadyMine) {
      setVotes((prev) => prev.filter((v) => !(v.voterId === meId && v.optionIndex === index)));
      const { error } = await supabase.from('trip_poll_votes').delete().eq('poll_id', pollId).eq('voter_id', meId).eq('option_index', index);
      // Optimistic update must not silently drift from the database on
      // failure — put the vote back rather than leave the bar wrong for
      // everyone else watching it live too.
      if (error) setVotes(prevVotes);
    } else {
      let ok = true;
      if (!poll.allowMultiple && myVotes.length > 0) {
        setVotes((prev) => prev.filter((v) => v.voterId !== meId));
        const { error } = await supabase.from('trip_poll_votes').delete().eq('poll_id', pollId).eq('voter_id', meId);
        if (error) ok = false;
      }
      if (ok) {
        setVotes((prev) => [...prev, { pollId, voterId: meId, optionIndex: index }]);
        const { error } = await supabase.from('trip_poll_votes').insert({ poll_id: pollId, voter_id: meId, option_index: index });
        if (error) ok = false;
      }
      if (!ok) setVotes(prevVotes);
    }
    setBusy(false);
  };

  return (
    <View style={styles.card}>
      <View style={styles.questionRow}>
        <Ionicons name="bar-chart-outline" size={iconSize.sm} color={colors.primaryInk} />
        <Text style={styles.question}>{poll.question}</Text>
      </View>

      {poll.options.map((option, i) => {
        const count = votes.filter((v) => v.optionIndex === i).length;
        const pct = totalVoters > 0 ? Math.round((count / totalVoters) * 100) : 0;
        const mine = myVotes.includes(i);
        return (
          <Pressable
            key={i}
            style={styles.optionRow}
            accessibilityRole="button"
            accessibilityState={{ selected: mine }}
            onPress={() => toggleOption(i)}
            onLongPress={onLongPress}
            disabled={busy}
          >
            <View style={styles.optionBarWrap}>
              <View style={[styles.optionBarFill, { width: `${pct}%` }, mine && styles.optionBarFillMine]} />
              <View style={styles.optionContent}>
                <Text style={[styles.optionText, mine && styles.optionTextMine]} numberOfLines={1}>
                  {option}
                </Text>
                <View style={styles.optionMeta}>
                  {mine ? <Ionicons name="checkmark-circle" size={iconSize.xs} color={colors.primaryInk} /> : null}
                  <Text style={styles.optionCount}>{count > 0 ? `${count} · ${pct}%` : ''}</Text>
                </View>
              </View>
            </View>
          </Pressable>
        );
      })}

      <Text style={styles.footer}>
        {totalVoters === 0 ? 'ما صوّت أحد للحين' : totalVoters === 1 ? 'واحد صوّت' : `${totalVoters} صوّتوا`}
        {poll.allowMultiple ? ' · تقدر تختار أكثر من واحد' : ''}
      </Text>
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    width: 260,
    maxWidth: '100%',
    gap: spacing.sm,
  },
  failed: { alignItems: 'center' },
  questionRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.xs },
  question: { flex: 1, color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  optionRow: { marginTop: 2 },
  optionBarWrap: {
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceAlt,
    overflow: 'hidden',
    position: 'relative',
  },
  optionBarFill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    backgroundColor: colors.border,
  },
  optionBarFillMine: { backgroundColor: colors.primarySoft },
  optionContent: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    minHeight: 44,
    gap: spacing.sm,
  },
  optionText: { flex: 1, color: colors.text, fontSize: fontSize.body, fontWeight: '600', textAlign: 'right' },
  optionTextMine: { color: colors.textOnSoft },
  optionMeta: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4 },
  optionCount: { color: colors.textMuted, fontSize: fontSize.small, fontWeight: '600' },
  footer: { color: colors.textFaint, fontSize: fontSize.small, textAlign: 'right', marginTop: 2 },
});

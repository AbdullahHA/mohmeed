import React, { useState } from 'react';
import ReportSheet from '../components/ReportSheet';
import { useAppState, type ReportedContent } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { Alert } from '../lib/alert';
import { useRequireAccount } from './useRequireAccount';

export type ReportTarget = {
  userId: string;
  name: string;
  /** What is being reported, e.g. 'التعليق'. */
  label: string;
  content?: ReportedContent;
  /** For reports that go somewhere other than user_reports. */
  submit?: (reason: string) => Promise<{ error: string | null }>;
};

/**
 * Report or block, for anything another person wrote or posted. Render `sheet`
 * inside the same Modal as the content when there is one: iOS doesn't show a
 * sheet from behind an open Modal.
 */
export function useContentReport() {
  const { profile } = useAuth();
  const { reportUser, blockUser, blockedUserIds } = useAppState();
  const { requireAccount } = useRequireAccount();
  const [target, setTarget] = useState<ReportTarget | null>(null);

  const block = (t: Pick<ReportTarget, 'userId' | 'name'>, onBlocked?: () => void) =>
    Alert.alert(`حظر ${t.name}؟`, 'ما بيقدر يتابعك أو يراسلك، وما راح يظهر لك محتواه.', [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'حظر',
        style: 'destructive',
        onPress: async () => {
          const { error } = await blockUser(t.userId);
          Alert.alert(error ? 'صار خطأ' : 'تم الحظر', error ?? `ما راح يظهر لك محتوى ${t.name}.`);
          if (!error) onBlocked?.();
        },
      },
    ]);

  const open = (t: ReportTarget) => {
    if (t.userId === profile?.id) return;
    requireAccount('report', () =>
      Alert.alert(t.name, undefined, [
        { text: `إبلاغ عن ${t.label}`, onPress: () => setTarget(t) },
        ...(blockedUserIds.includes(t.userId)
          ? []
          : [{ text: `حظر ${t.name}`, style: 'destructive' as const, onPress: () => block(t) }]),
        { text: 'إلغاء', style: 'cancel' },
      ])
    );
  };

  const send = async (reason: string) => {
    if (!target) return;
    setTarget(null);
    const { error } = await (target.submit ? target.submit(reason) : reportUser(target.userId, reason, target.content));
    Alert.alert(error ? 'صار خطأ' : 'تم الإرسال', error ?? 'وصل بلاغك، وبنراجعه خلال 24 ساعة.');
  };

  const sheet = (
    <ReportSheet
      visible={!!target}
      title={target ? `إبلاغ عن ${target.label}` : ''}
      onClose={() => setTarget(null)}
      onSubmit={send}
    />
  );

  return {
    open,
    /** The two choices of `open`, for a menu that has others in it. */
    report: setTarget,
    block,
    sheet,
    isBlocked: (userId?: string | null) => !!userId && blockedUserIds.includes(userId),
  };
}

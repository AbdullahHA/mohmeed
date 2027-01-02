import React, { useEffect, useRef, useState } from 'react';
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
  onReported?: () => void;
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
  const [target, setTarget] = useState<(ReportTarget & { onDone?: () => void }) | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /** After a block. `onDone` runs once they answered, or sent or closed the report. */
  const offerReport = (t: ReportTarget, onDone?: () => void) => {
    const blocked = `ما راح يظهر لك محتوى ${t.name}.`;
    // Blocking can close what the report sheet belongs to.
    if (!mounted.current) return Alert.alert('تم الحظر', blocked);
    Alert.alert('تم الحظر', `${blocked} تبي تبلّغ عنه بعد؟`, [
      { text: 'إبلاغ', onPress: () => setTarget({ ...t, onDone }) },
      { text: 'لا', style: 'cancel', onPress: onDone },
    ]);
  };

  const block = (t: ReportTarget, onDone?: () => void) =>
    Alert.alert(`حظر ${t.name}؟`, 'ما بيقدر يتابعك أو يراسلك، وما راح يظهر لك محتواه.', [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'حظر',
        style: 'destructive',
        onPress: async () => {
          const { error } = await blockUser(t.userId);
          if (error) Alert.alert('صار خطأ', error);
          else offerReport(t, onDone);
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

  const send = async (reason: string): Promise<boolean> => {
    if (!target) return true;
    const { error } = await (target.submit ? target.submit(reason) : reportUser(target.userId, reason, target.content));
    if (error) {
      // The sheet stays open under the message, with what was written.
      Alert.alert('صار خطأ', error);
      return false;
    }
    setTarget(null);
    Alert.alert('تم الإرسال', 'وصل بلاغك، وبنراجعه خلال 24 ساعة.');
    target.onReported?.();
    target.onDone?.();
    return true;
  };

  const close = () => {
    setTarget(null);
    target?.onDone?.();
  };

  const sheet = (
    <ReportSheet
      visible={!!target}
      title={target ? `إبلاغ عن ${target.label}` : ''}
      onClose={close}
      onSubmit={send}
    />
  );

  return {
    open,
    /** The two choices of `open`, for a menu that has others in it. */
    report: (t: ReportTarget) => setTarget(t),
    block,
    offerReport,
    sheet,
    isBlocked: (userId?: string | null) => !!userId && blockedUserIds.includes(userId),
  };
}

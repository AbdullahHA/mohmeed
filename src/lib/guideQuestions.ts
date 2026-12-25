import { supabase } from './supabase';
import type { GuideQuestion } from './guideSearch';

const ANSWER_WAIT_MS = 2500;

/**
 * Counts the question for the dashboard, without saying who asked it, and
 * returns the answer the team wrote for it. Never holds سند up or fails him.
 */
export async function logGuideQuestion(question: GuideQuestion | null, answeredFromApp: boolean): Promise<string | null> {
  if (!question) return null;
  const logged = (async () => {
    try {
      const { data } = await supabase.rpc('log_guide_question', {
        _key: question.key,
        _question: question.question,
        _destination_id: question.destinationId,
        _city: question.city,
        _place_type: question.placeType,
        _in_app: answeredFromApp,
      });
      return typeof data === 'string' && data.trim() ? data.trim() : null;
    } catch {
      return null;
    }
  })();
  const tooLong = new Promise<null>((resolve) => setTimeout(() => resolve(null), ANSWER_WAIT_MS));
  return Promise.race([logged, tooLong]);
}

function withoutName(text: string, personName: string): string {
  const names = personName.split(/\s+/).filter((n) => n.length > 1);
  if (names.length === 0) return text;
  const any = names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const letter = 'A-Za-z\\u0600-\\u06FF';
  return text.replace(new RegExp(`(^|[^${letter}])(?:يا\\s+)?(?:${any})(?![${letter}])`, 'g'), '$1');
}

/** The words a reply is kept under: without the person's own name. */
export const guideReplyText = (reply: string, personName?: string | null) =>
  withoutName(reply, personName ?? '').trim().slice(0, 6000);

/**
 * Keeps سند's reply next to the question, for the team to review. No user id
 * goes with it, and the person's own name is taken out first.
 */
export function logGuideReply(
  question: GuideQuestion | null,
  reply: string,
  source: 'ai' | 'app',
  personName?: string | null
): void {
  if (!question || !reply.trim()) return;
  supabase.rpc('log_guide_reply', { _key: question.key, _reply: guideReplyText(reply, personName), _source: source }).then(
    () => {},
    () => {}
  );
}

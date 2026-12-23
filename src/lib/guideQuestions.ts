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

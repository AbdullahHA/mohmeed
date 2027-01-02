import type { Destination } from '../../data/destinations';
import { foldArabic } from '../../lib/arabic';
import { findAskedCity, tokenize, type destinationsForGuide } from '../../lib/guideSearch';

// The guide-chat model sometimes replies with markdown emphasis
// (**bold**), but every place this text gets rendered — the guide bubble,
// a shared copy pasted into a trip/community chat — is a plain Text node
// with no markdown parser, so the literal asterisks showed up to users.
// Stripped once here, at the one place the reply enters app state.
export function stripMarkdownEmphasis(text: string): string {
  return text.replace(/\*\*(.+?)\*\*/g, '$1').replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, '$1');
}

// guide-chat only answers signed-in users, so guests get told how to unlock it.
const GUEST_GUIDE_HINT = 'أنشئ حسابك المجاني عشان أجاوبك على سؤالك وأرتب لك خطة رحلة كاملة.';

/** Why guide-chat didn't answer, in the user's words. */
function guideFailureText(failure: string | null): string {
  if (failure === 'guest') return GUEST_GUIDE_HINT;
  if (failure === 'consent') return 'أحتاج موافقتك قبل ما أجاوبك. اسألني مرة ثانية واضغط «موافق»، أو فعّلها من الإعدادات.';
  if (failure === 'L1') return 'وصلت الحد اليومي للأسئلة. ارجع لي بكرة وأكمل معك.';
  if (failure === 'T1') return 'طوّلت عليك وما طلع معي جواب. أرسل سؤالك مرة ثانية، وهذا ما انحسب عليك.';
  if (failure === 'L2') return 'الأسئلة كثيرة علي اليوم ووصلت حدي. ارجع لي بكرة وأكمل معك.';
  if (failure === 'offline') return 'ما وصلني سؤالك. تأكد من الإنترنت وأرسله مرة ثانية.';
  // The code tells support what broke when a user sends a screenshot.
  return `ما قدرت أوصل للرد الحين. جرّب ترسل سؤالك مرة ثانية بعد شوي.${failure ? ` (رمز ${failure})` : ''}`;
}

/** What the app's own data says about a question سند couldn't answer. */
export function guideAnswerFromApp(question: string, known: Destination[], destinations: ReturnType<typeof destinationsForGuide>): string | null {
  const text = foldArabic(question.trim());

  // By whole words: «الرياضة» isn't الرياض.
  const asked = findAskedCity(tokenize(question), known);
  const city = destinations.find((d) => d.name === asked?.name);
  if (city) {
    const asksFood = /مطعم|مطاعم|اكل|عشاء|غداء|فطور/.test(text);
    const asksHotels = /فندق|فنادق|سكن|اقامه|منتجع/.test(text);
    const hotels = city.topHotels.slice(0, 4).join('، ');
    const restaurants = city.topRestaurants.slice(0, 4).join('، ');
    const lines: string[] = [];
    if (!asksFood && !asksHotels) lines.push(`${city.name}: ${city.whyVisit}`);
    if (hotels && asksHotels) lines.push(`من الفنادق في ${city.name}: ${hotels}.`);
    if (restaurants && asksFood) lines.push(`من المطاعم في ${city.name}: ${restaurants}.`);
    if (lines.length > 0) return lines.join('\n');
  }

  const monthNames = [
    'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
    'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
  ];
  const monthIndex = monthNames.findIndex((m) => text.includes(foldArabic(m)));
  const matches = monthIndex < 0 ? [] : destinations.filter((d) => d.bestMonths.includes(monthIndex + 1));
  if (matches.length === 0) return null;
  const names = matches.map((d) => d.name).join('، ');
  return `في ${monthNames[monthIndex]}، أفضل الوجهات هي: ${names}. اكتب اسم وحدة منها وأعطيك تفاصيلها.`;
}

/** Said when guide-chat couldn't answer. The reason comes with whatever the app
 * knows, so its own text never passes for سند's answer. */
export function guideFallbackReply(fromApp: string | null, failure: string | null): string {
  const reason = guideFailureText(failure);
  if (!fromApp) return reason;
  return failure === 'guest' ? `${fromApp}\n${reason}` : `${reason}\n\nوهذا اللي عندي الحين:\n${fromApp}`;
}

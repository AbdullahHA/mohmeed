import type { Destination } from '../data/destinations';
import type { GuideCard } from '../types';
import { foldArabic } from './arabic';
import { haversineDistanceKm } from './geo';

const RIYADH = { latitude: 24.7136, longitude: 46.6753 };
const MAX_CARDS = 4;

const card = (d: Destination): GuideCard => ({
  kind: 'destination',
  id: d.id,
  title: d.name,
  subtitle: d.tagline,
  imageUrl: null,
  destinationId: d.id,
});

/** سند needs an account, but the questions the Home screen suggests to a guest
 * are answered from our own cities. Null for any other question. */
export function answerForGuest(question: string, destinations: Destination[]): { text: string; cards: GuideCard[] } | null {
  const text = foldArabic(question);
  const inSaudi = destinations.filter((d) => d.country === 'السعودية');

  if (/قريب/.test(text) && /الرياض/.test(text)) {
    const away = (d: Destination) =>
      d.latitude != null && d.longitude != null
        ? haversineDistanceKm(RIYADH, { latitude: d.latitude, longitude: d.longitude })
        : Infinity;
    const near = inSaudi.filter((d) => away(d) > 100).sort((a, b) => away(a) - away(b)).slice(0, MAX_CARDS);
    return near.length === 0 ? null : { text: 'هذي أقرب الوجهات عندنا للرياض، الأقرب أول:', cards: near.map(card) };
  }
  if (/ميزاني|رخيص|توفير/.test(text) && inSaudi.length > 0) {
    return {
      text: 'ابدأ بوجهة داخل السعودية: توفّر التأشيرة، وكثير منها تقدر توصلها بسيارتك. وإذا أنشأت رحلة، صفحة الميزانية تقسم المصاريف بينكم.',
      cards: inSaudi.slice(0, MAX_CARDS).map(card),
    };
  }
  if (/عائل|عوائل|اطفال/.test(text)) {
    const family = destinations.filter((d) => d.interests.includes('عائلي')).slice(0, MAX_CARDS);
    return family.length === 0 ? null : { text: 'هذي الوجهات تناسب العائلة:', cards: family.map(card) };
  }
  return null;
}

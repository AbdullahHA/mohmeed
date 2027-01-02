/** A piece of a message. With a `url` it opens a page or a call. */
export type MessagePart = { text: string; url?: string };

const LINK = /(?:https?:\/\/|www\.)[^\s<>"«»،؛\u200e\u200f\u202a-\u202e\u2066-\u2069]+/gi;
const AFTER_LINK = /[.,!?:;'"…،؛؟*_~]+$/;

// One mark between digits: "055 123-4567", "+1 (212) 555 0100".
const GAP = '(?:[ \\u00a0\\-\\u2011]|\\) ?| ?\\()?';
const digits = (count: number | string) => `(?:${GAP}\\d){${count}}`;
const SAUDI = `(?:\\+|00)${GAP}966${GAP}0?${GAP}(?:5${digits(8)}|1${GAP}[1-7]${digits(7)})|966${GAP}5${digits(8)}|05${digits(8)}|01[1-7]${digits(7)}`;
// The numbers that are the same everywhere in the country.
const SHARED = `9${GAP}2${GAP}0${GAP}0${digits(5)}|8${GAP}0${GAP}0${digits(7)}`;
const ABROAD = `\\+${digits('8,14')}`;
const PHONE = new RegExp(`${SAUDI}|${SHARED}|${ABROAD}`, 'g');
// "0551234567/0559876543": two numbers, not a part of something longer.
const ANOTHER = new RegExp(`^[/\\-](?:${SAUDI}|${SHARED}|${ABROAD})(?!\\d)`);
const MONEY = /^\s*(?:ريال|ر\.?س|﷼|sar|sr|دولار|\$|usd|درهم|aed|يورو|€|%|٪|ألف|الف|مليون)/i;

/** Eastern digits read as Western ones, each in its own place. */
const western = (text: string) => text.replace(/[٠-٩۰-۹]/g, (d) => String((d.charCodeAt(0) - (d >= '۰' ? 0x6f0 : 0x660)) % 10));

function phonesIn(text: string): { from: number; to: number; url: string }[] {
  const plain = western(text);
  const found: { from: number; to: number; url: string }[] = [];
  for (const match of plain.matchAll(PHONE)) {
    const from = match.index;
    const to = from + match[0].length;
    const before = plain.slice(0, from);
    const after = plain.slice(to);
    // Part of something longer: a date, a price, a card or an order number.
    const next = found[found.length - 1];
    const follows = !!next && /^[\s,،/\-]*$/.test(plain.slice(next.to, from));
    if (!follows && /[\p{L}\d]$|\d[.,:/\- \u00a0]$/u.test(before)) continue;
    if ((/^(?:\d|[.,:/\-]\d)/.test(after) && !ANOTHER.test(after)) || MONEY.test(after)) continue;
    const groups = match[0].split(/\D+/).filter(Boolean);
    // "05 10 2026 12" is a day and a time.
    if (/^0\d$/.test(groups[0]) && groups.slice(1).some((g) => g.length < 3)) continue;
    if (groups.length > 1 && groups.filter((g) => g.length === 1).length > 1) continue;
    const number = match[0].replace(/[^\d+]/g, '');
    found.push({ from, to, url: `tel:${number.replace(/^(\+|00)9660/, '$1966')}` });
  }
  return found;
}

function withoutTail(link: string): string {
  let kept = link.replace(AFTER_LINK, '');
  // A bracket around the link, not one of its own.
  while (/[)\]}]$/.test(kept)) {
    const close = kept.slice(-1);
    const open = { ')': '(', ']': '[', '}': '{' }[close]!;
    if (kept.split(open).length >= kept.split(close).length) break;
    kept = kept.slice(0, -1).replace(AFTER_LINK, '');
  }
  return kept;
}

/** The message in pieces, with the web links and phone numbers in it marked. */
export function messageParts(text: string): MessagePart[] {
  const parts: MessagePart[] = [];
  const add = (piece: string, url?: string) => piece && parts.push(url ? { text: piece, url } : { text: piece });
  const addText = (piece: string) => {
    let at = 0;
    for (const phone of phonesIn(piece)) {
      add(piece.slice(at, phone.from));
      add(piece.slice(phone.from, phone.to), phone.url);
      at = phone.to;
    }
    add(piece.slice(at));
  };
  let at = 0;
  for (const match of text.matchAll(LINK)) {
    const link = withoutTail(match[0]);
    if (!/^(?:https?:\/\/|www\.)[\p{L}\p{N}]/iu.test(link) || !link.includes('.')) continue;
    if (/[\p{L}\p{N}@/]$/u.test(text.slice(at, match.index)) && !/^http/i.test(link)) continue;
    addText(text.slice(at, match.index));
    add(link, /^http/i.test(link) ? link : `https://${link}`);
    at = match.index + link.length;
  }
  addText(text.slice(at));
  return parts;
}

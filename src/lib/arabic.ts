// People type "العلا" for "العُلا" and "ابها" for "أبها", so names are
// compared without diacritics and with letter variants folded together.
export function foldArabic(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');
}

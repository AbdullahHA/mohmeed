/** So «الاماكن» finds «الأماكن». */
export const foldArabic = (text: string) => text.trim().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');

/** Whether someone typing "احمد" or "ahmed" means this text. */
export const matchesSearch = (text: string, query: string) =>
  foldArabic(text).toLowerCase().includes(foldArabic(query).toLowerCase());

/** The same search as a pattern for the database's `imatch`. */
export const searchPattern = (query: string) =>
  foldArabic(query)
    .replace(/[\\^$.|?*+()[\]{}]/g, '\\$&')
    .replace(/ا/g, '[اأإآ]')
    .replace(/ه/g, '[هة]')
    .replace(/ي/g, '[يى]');

/** So «الاماكن» finds «الأماكن». */
export const foldArabic = (text: string) => text.trim().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');

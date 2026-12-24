// Single app font: IBM Plex Sans Arabic (4 weights), per yalla-handoff/SPEC.md §1.
// Android requires a distinct fontFamily per weight — fontWeight alone is ignored
// for custom fonts — so every weight is loaded and named explicitly.
export const fonts = {
  regular: 'IBMPlexSansArabic_400Regular',
  medium: 'IBMPlexSansArabic_500Medium',
  semibold: 'IBMPlexSansArabic_600SemiBold',
  bold: 'IBMPlexSansArabic_700Bold',
} as const;

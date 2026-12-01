/**
 * Universal PDF Theme Configuration
 * Defines single visual design tokens applied across all generated PDF proposals & agreements.
 *
 * Two palettes mirror the website's identity:
 * - azure:  pop-art comic palette (warm cream paper, ink text, dust-red accent, ochre chips)
 * - noir:   monochromatic cyber-noir (near-black paper, neon pink accent, neon yellow chips)
 * Typography mirrors the hero "PRATEEQ" branding: Playfair Display (azure) / JetBrains Mono (noir),
 * with Lora body copy in azure and JetBrains Mono labels everywhere.
 */
import { PDF_FONT } from './pdfFonts';

export interface PDFThemeConfig {
  isNoir: boolean;
  pageBg: string;
  textPrimary: string;
  textSecondary: string;
  headerBg: string;
  headerTitle: string;
  headerSub: string;
  cardBg: string;
  cardBorder: string;
  tableRowAlt: string;
  accentColor: string;
  accentBg: string;
  chipBg: string;
  chipBorder: string;
  chipText: string;
  logoBg: string;
  logoStroke: string;
  logoBody: string;
  logoEar: string;
  logoEye: string;
  logoPupil: string;
  logoBlush: string;
  footerText: string;
  footerRule: string;
  headlineFont: string;
  headlineBoldFont: string;
  bodyFont: string;
  labelFont: string;
  labelBoldFont: string;
}

export type PdfThemePreset = 'azure' | 'noir' | 'corporate';

const PDF_THEMES: Record<PdfThemePreset, PDFThemeConfig> = {
  azure: {
    isNoir: false,
    pageBg: '#F7F2E8',
    textPrimary: '#2B2B36',
    textSecondary: '#55555F',
    headerBg: '#2B2B36',
    headerTitle: '#FAF9F6',
    headerSub: '#B9B3A4',
    cardBg: '#FAF9F6',
    cardBorder: '#DDD6C8',
    tableRowAlt: '#F3EDE1',
    accentColor: '#D95D67',
    accentBg: '#F9E3E2',
    chipBg: '#F4DC95',
    chipBorder: '#2B2B36',
    chipText: '#2B2B36',
    logoBg: '#5A8EB6',
    logoStroke: '#2B2B36',
    logoBody: '#FAF9F6',
    logoEar: '#D95D67',
    logoEye: '#2B2B36',
    logoPupil: '#FAF9F6',
    logoBlush: '#DF8B98',
    footerText: '#8A8474',
    footerRule: '#DDD6C8',
    headlineFont: PDF_FONT.headlineLight,
    headlineBoldFont: PDF_FONT.headlineLightBold,
    bodyFont: PDF_FONT.bodyLight,
    labelFont: PDF_FONT.code,
    labelBoldFont: PDF_FONT.codeBold,
  },
  noir: {
    isNoir: true,
    pageBg: '#08080A',
    textPrimary: '#FAFAFA',
    textSecondary: '#9A9AA6',
    headerBg: '#101014',
    headerTitle: '#FAFAFA',
    headerSub: '#8A8A93',
    cardBg: '#1E1E24',
    cardBorder: '#555562',
    tableRowAlt: '#17171C',
    accentColor: '#FF2A55',
    accentBg: '#2A1219',
    chipBg: '#1E1E24',
    chipBorder: '#FFE600',
    chipText: '#FAFAFA',
    logoBg: '#8A8A93',
    logoStroke: '#FAFAFA',
    logoBody: '#121214',
    logoEar: '#FAFAFA',
    logoEye: '#FAFAFA',
    logoPupil: '#121214',
    logoBlush: '#FFFFFF',
    footerText: '#5A5A66',
    footerRule: '#33333C',
    headlineFont: PDF_FONT.code,
    headlineBoldFont: PDF_FONT.codeBold,
    bodyFont: PDF_FONT.code,
    labelFont: PDF_FONT.code,
    labelBoldFont: PDF_FONT.codeBold,
  },
  corporate: {
    isNoir: false,
    pageBg: '#FFFFFF',
    textPrimary: '#111827',
    textSecondary: '#4B5563',
    headerBg: '#1E293B',
    headerTitle: '#FFFFFF',
    headerSub: '#CBD5E1',
    cardBg: '#F8FAFC',
    cardBorder: '#E2E8F0',
    tableRowAlt: '#F1F5F9',
    accentColor: '#0F172A',
    accentBg: '#F1F5F9',
    chipBg: '#F1F5F9',
    chipBorder: '#CBD5E1',
    chipText: '#0F172A',
    logoBg: '#1E293B',
    logoStroke: '#0F172A',
    logoBody: '#FFFFFF',
    logoEar: '#475569',
    logoEye: '#0F172A',
    logoPupil: '#FFFFFF',
    logoBlush: '#CBD5E1',
    footerText: '#64748B',
    footerRule: '#E2E8F0',
    headlineFont: PDF_FONT.headlineLight,
    headlineBoldFont: PDF_FONT.headlineLightBold,
    bodyFont: PDF_FONT.bodyLight,
    labelFont: PDF_FONT.code,
    labelBoldFont: PDF_FONT.codeBold,
  },
};

export function getPdfTheme(themeOrIsNoir: boolean | PdfThemePreset): PDFThemeConfig {
  if (typeof themeOrIsNoir === 'string') {
    return PDF_THEMES[themeOrIsNoir] ?? PDF_THEMES.azure;
  }
  return themeOrIsNoir ? PDF_THEMES.noir : PDF_THEMES.azure;
}

/**
 * Font-size density multiplier used to keep fixed-page-count commercial PDFs
 * fitting on the same number of pages in both themes. Noir uses JetBrains Mono
 * (monospace, visibly wider than Lora/Playfair), so its body copy is scaled
 * down slightly to match the azure layout's page height. Header/title sizes are
 * intentionally left untouched so the brand lockup stays prominent.
 */
function pdfFontScale(theme: PDFThemeConfig): number {
  return theme.isNoir ? 0.88 : 1;
}

/** Scales a body font size by the theme density multiplier. */
export function scaleBodyFont(theme: PDFThemeConfig, size: number): number {
  return Math.round(size * pdfFontScale(theme) * 10) / 10;
}

/**
 * Sanitizes strings for React-PDF fonts:
 * 1. Replaces non-Latin Rupee symbol (₹) with 'INR '
 * 2. Strips all unicode emoji glyphs, variation selectors (e.g. \uFE0F), skin tone modifiers,
 *    and zero-width joiners (\u200D) that render as broken boxes or cause extra leading whitespace
 * 3. Collapses whitespace and trims leading/trailing space
 */
export function cleanPDFText(text?: string | null): string {
  if (!text) return '';
  return text
    .replace(/₹/g, 'INR ')
    .replace(
      /\p{Extended_Pictographic}|\p{Emoji_Presentation}|[\u{1F000}-\u{1FFFF}]|[\u{2600}-\u{27BF}]|[\u{FE00}-\u{FE0F}]|[\u{200D}]|[\u{2000}-\u{200F}]/gu,
      ''
    )
    .replace(/\s+/g, ' ')
    .trim();
}


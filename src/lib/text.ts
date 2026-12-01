const EMOJI_TOKEN =
  '(?:(?![©®™↔↕↖↗↘↙↩↪])[\\p{Extended_Pictographic}\\p{Emoji_Presentation}]|[\\u{1F000}-\\u{1FFFF}\\u{FE00}-\\u{FE0F}\\u{200D}\\u{20E3}])';
const LINE_START_EMOJI_RE = new RegExp(`(^|\\n)[ \\t]*(?:${EMOJI_TOKEN})+[ \\t]*`, 'gu');
const INLINE_EMOJI_RE = new RegExp(`[ \\t]*(?:${EMOJI_TOKEN})+[ \\t]*`, 'gu');

/**
 * Strips pictographic emojis, variation selectors, keycap combiners, and zero-width joiners
 * from UI-rendered strings while preserving typographic UI glyphs (✓, ✕, ✗, ★, ©, ®, ™, arrows, currency).
 */
export function stripEmojis(text?: string | null): string {
  if (!text) return '';
  return text
    .replace(LINE_START_EMOJI_RE, '$1')
    .replace(INLINE_EMOJI_RE, (match, offset: number, str: string) => {
      const prev = offset > 0 ? str[offset - 1] : '';
      const next = str[offset + match.length] || '';
      return prev && next && prev !== '\n' && next !== '\n' && /^[ \t]|[ \t]$/.test(match)
        ? ' '
        : '';
    })
    .trim();
}

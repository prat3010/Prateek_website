import { describe, expect, it } from 'vitest';
import { stripEmojis } from '../text';

describe('stripEmojis', () => {
  it('removes leading, trailing, and inline emojis cleanly without leaving awkward spaces', () => {
    expect(stripEmojis('🚀 Increase Lead & Customer Conversion Rate')).toBe(
      'Increase Lead & Customer Conversion Rate'
    );
    expect(stripEmojis('Phase 1 ⚡ MVP Build')).toBe('Phase 1 MVP Build');
    expect(stripEmojis('Deposit 🚀')).toBe('Deposit');
    expect(stripEmojis('### 🎯 Architecture:\n  indented line\n- bullet 💡 item')).toBe(
      '### Architecture:\n  indented line\n- bullet item'
    );
    expect(stripEmojis('1️⃣ First')).toBe('1 First');
    expect(stripEmojis('Step 1️⃣: Setup')).toBe('Step 1: Setup');
  });

  it('preserves typographic UI glyphs, legal symbols, currency, and null/empty inputs', () => {
    expect(stripEmojis('✓ Grounded ★ ₹25,000 $400 → ✕ © 2026 Acme™ ↗')).toBe(
      '✓ Grounded ★ ₹25,000 $400 → ✕ © 2026 Acme™ ↗'
    );
    expect(stripEmojis('Copyright ©️ 2026')).toBe('Copyright © 2026');
    expect(stripEmojis('Dev 👨‍💻 built 🏳️‍🌈 flag 🇺🇸 US')).toBe('Dev built flag US');
    expect(stripEmojis('')).toBe('');
    expect(stripEmojis(null)).toBe('');
    expect(stripEmojis(undefined)).toBe('');
  });
});

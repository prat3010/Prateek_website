'use client';

import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowLeft, Rocket } from 'lucide-react';
import MagneticButton from '@/components/ui/MagneticButton';
import Scrambler from '@/components/ui/Scrambler';
import type { ScramblerProps } from '@/components/ui/Scrambler';
import { useTheme, type Audience } from '@/context/ThemeContext';
import styles from './scoping.module.css';

const SCOPING_TITLE_TEXTS: ScramblerProps['texts'] = {
  developer: {
    light: 'PROJECT SCOPING LAB // INSTANT ESTIMATE',
    noir: 'PROJECT SCOPING LAB // ARCHITECTURE LAB',
  },
  business: {
    light: 'Tell me what you need. See the price.',
    noir: 'Tell me what you need. See the price.',
  },
};

export interface ScopingHeaderProps {
  defaultAudience?: Audience;
}

export default function ScopingHeader({ defaultAudience = 'business' }: ScopingHeaderProps) {
  const { audience, isNoir } = useTheme();
  const activeAudience: Audience = audience ?? defaultAudience;

  return (
    <header className={styles.headerSection}>
      <div className={styles.navRow}>
        <MagneticButton strength={0.25}>
          <Link href="/" className={styles.backLink}>
            <ArrowLeft size={16} />
            <span>Return to Base</span>
          </Link>
        </MagneticButton>
        <div className={styles.brandBadge}>
          <Rocket size={13} />
          <span>
            {activeAudience === 'business'
              ? 'FIXED-SCOPE SOFTWARE & AI'
              : 'VOL. 26 • SPEC-DRIVEN ARCHITECTURE LAB'}
          </span>
        </div>
      </div>

      <div className={styles.titleArea}>
        <Scrambler
          texts={SCOPING_TITLE_TEXTS}
          variant="headline"
          as="h1"
          className={styles.title}
          defaultAudience={defaultAudience}
        />
        <p className={styles.subtitle}>
          {activeAudience === 'business'
            ? "Get an instant estimate upfront — I'll review your scope personally and send a fixed price after review within 24 hours. No sales calls, just clear written scope."
            : 'Fixed-Scope Architecture • Instant estimate (fixed price after review) • PDF brief export — async-first, no sales calls'}
        </p>
      </div>

      <aside className={styles.humanStrip} aria-label="Direct engineering review promise">
        <div className={styles.humanPortraitWrap}>
          <Image
            src={isNoir ? '/images/profile-noir.webp' : '/images/profile-comic.webp'}
            alt="Prateeq Sharma"
            width={60}
            height={60}
            className={styles.humanPortrait}
            priority={false}
          />
        </div>
        <div className={styles.humanBody}>
          <p className={styles.humanName}>
            Prateeq Sharma — Independent Full-Stack &amp; AI Engineer
          </p>
          <p className={styles.humanCopy}>
            I design and build every project myself — no account managers, no handoffs. Share your
            project below and I&apos;ll review it personally and write back within 24 hours (7 days
            a week).
          </p>
          <p className={styles.humanInlinePrompt}>
            Just want to ask something first?{' '}
            <Link href="/#contact" className={styles.humanContactLink}>
              Message me →
            </Link>
          </p>
        </div>
      </aside>
    </header>
  );
}

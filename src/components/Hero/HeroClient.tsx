'use client';

import React, { useMemo, useState, useEffect } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, Gauge, MessageSquareText } from 'lucide-react';
import { useTypewriter } from '@/hooks/useTypewriter';
import { useTheme } from '@/context/ThemeContext';
import ComicPanel from '@/components/ui/ComicPanel';
import Scrambler from '@/components/ui/Scrambler';
import type { ScramblerProps } from '@/components/ui/Scrambler';
import MagneticButton from '@/components/ui/MagneticButton';
import { businessStandardTaglines, businessNoirTaglines } from '@/data/taglines';
import styles from './Hero.module.css';

interface HeroClientProps {
  taglines: {
    standard: string[];
    noir: string[];
  };
}

/** Shorthand for Scrambler texts where light and noir are identical */
const bothThemes = (s: string) => ({ light: s, noir: s });

const HEADLINE_TEXTS: ScramblerProps['texts'] = {
  developer: { light: 'CRAFT & CLARITY.',          noir: 'SHADOWS & SYNTAX.' },
  business:  { light: 'BUILDING DIGITAL PRODUCTS.', noir: 'THE BRIEF. THE BUILD.' },
};

/** [top line, highlighted bottom line] per audience/theme — drives the styled headline render */
const HEADLINE_PARTS = {
  developer: { light: ['CRAFT &', 'CLARITY.'], noir: ['SHADOWS &', 'SYNTAX.'] },
  business:  { light: ['BUILDING DIGITAL', 'PRODUCTS.'], noir: ['THE BRIEF.', 'THE BUILD.'] },
} as const;

const PRIMARY_HREFS = { developer: '/terminal', business: '/scoping' } as const;
const SECONDARY_HREFS = { developer: '/analytics', business: '/rag' } as const;

const BADGE_TEXTS: ScramblerProps['texts'][] = [
  { developer: bothThemes('Forward Deployed Engineer'), business: bothThemes('AI Solution Architect') },
  { developer: bothThemes('RAG Systems Specialist'),     business: bothThemes('Technical Partner') },
  { developer: bothThemes('Full-Stack Architect'),       business: bothThemes('Product Builder') },
];

const VIBE_TEXTS: ScramblerProps['texts'] = {
  developer: { light: 'METHOD:',    noir: 'CONFESSIONAL:' },
  business:  { light: 'APPROACH:',  noir: 'OBJECTIVE:' },
};

const PRIMARY_TEXTS: ScramblerProps['texts'] = {
  developer: bothThemes('Terminal Console'),
  business:  bothThemes('Launch Scoping Lab'),
};

const SECONDARY_TEXTS: ScramblerProps['texts'] = {
  developer: bothThemes('Live Telemetry'),
  business:  bothThemes('Retriever AI Engine'),
};

const HERO_PILL_CONFIG = {
  business: {
    href: '/services#how-to-start',
    label: 'Two tracks: fast fixed-scope builds (async) or problem-first diagnosis (optional call)',
    action: 'How to start',
  },
  developer: {
    href: '/rag/benchmarks',
    label: 'Zero-toy proof: live VPS & pgvector load sweeps',
    action: 'View benchmarks',
  },
} as const;

const EDITION_STAMP_CONFIG = {
  developer: {
    issue: 'VOL. 26 // ISSUE 1',
    label: 'ARCHITECT EDITION',
  },
  business: {
    issue: 'DOC. REF // 2026-BRIEF',
    label: 'COMMERCIAL EDITION',
  },
} as const;

export default function HeroClient({ taglines }: HeroClientProps) {
  const { isNoir, audience, modeTransitionSeed } = useTheme();

  const activeAudience = audience || 'developer';
  const activeTheme = isNoir ? 'noir' : 'light';
  const [headlineTop, headlineBottom] = HEADLINE_PARTS[activeAudience][activeTheme];

  // Resolve dynamic tagline list based on active audience and theme
  const list = useMemo(() => {
    if (activeAudience === 'business') {
      return isNoir ? businessNoirTaglines : businessStandardTaglines;
    }
    return isNoir ? taglines.noir : taglines.standard;
  }, [activeAudience, isNoir, taglines]);

  // Generate a stable default tagline for SSR / initial hydration
  const defaultTagline = useMemo(() => {
    const hash = list.reduce((acc, s) => acc * 31 + s.length, 0);
    return list[Math.abs(hash) % list.length];
  }, [list]);

  const [tagline, setTagline] = useState(defaultTagline);

  // Sync tagline changes when list swaps
  useEffect(() => {
    const timer = setTimeout(() => {
      const randomIndex = Math.floor(Math.random() * list.length);
      setTagline(list[randomIndex]);
    }, 0);
    return () => clearTimeout(timer);
  }, [list]);

  const { displayText, isDone } = useTypewriter({
    text: tagline,
    speed: 55,
    delay: 600,
  });

  return (
    <div className={styles.content}>
      {/* Corner Graphic Novel Registration Crosshairs */}
      <span className={styles.crosshairTL} aria-hidden="true">⌜</span>
      <span className={styles.crosshairTR} aria-hidden="true">⌝</span>
      <span className={styles.crosshairBL} aria-hidden="true">⌞</span>
      <span className={styles.crosshairBR} aria-hidden="true">⌟</span>

      <div className={styles.textSide}>
        {/* Dynamic Editorial Watermark Stamp */}
        <div
          key={`${activeAudience}-${modeTransitionSeed}`}
          className={styles.editorialStamp}
          data-audience={activeAudience}
          aria-hidden="true"
        >
          <span className={styles.stampIssue}>
            {EDITION_STAMP_CONFIG[activeAudience].issue}
          </span>
          <span className={styles.stampLabel}>
            {EDITION_STAMP_CONFIG[activeAudience].label}
          </span>
        </div>

        <Scrambler
          texts={HEADLINE_TEXTS}
          variant="headline"
          as="h1"
          className={styles.headline}
        >
          {headlineTop}<br />
          <span className={styles.highlightText}>{headlineBottom}</span>
        </Scrambler>

        <div className={styles.subtitleContainer}>
          <span className={styles.brandingName}>PRATEEQ</span>
          <div className={styles.taglineBadges}>
            {BADGE_TEXTS.map((texts, i) => (
              <Scrambler
                key={i}
                texts={texts}
                variant="badge"
                as="span"
                className={styles.tagBadge}
              />
            ))}
          </div>
        </div>

        <div className={styles.vibeBox} aria-live="polite">
          <Scrambler
            texts={VIBE_TEXTS}
            variant="badge"
            as="span"
            className={styles.vibeLabel}
          />{' '}
          <span className={styles.typedText}>
            <span className="sr-only">{tagline}</span>
            <span aria-hidden="true">
              {displayText}
              <span className={`${styles.cursor} ${isDone ? styles.cursorBlink : ''}`}>
                |
              </span>
            </span>
          </span>
        </div>

        <div className={styles.ctaContainer}>
          <MagneticButton strength={0.25}>
            <Link
              href={PRIMARY_HREFS[activeAudience]}
              className={styles.ctaButton}
              aria-label={activeAudience === 'business' ? 'Launch Project Scoping Wizard' : 'View Terminal Diagnostics Console'}
            >
              <Scrambler
                texts={PRIMARY_TEXTS}
                variant="nav-label"
                as="span"
                className={styles.ctaText}
              />
            </Link>
          </MagneticButton>

          <MagneticButton strength={0.2}>
            <Link
              href={SECONDARY_HREFS[activeAudience]}
              className={styles.telemetryBadge}
              aria-label={activeAudience === 'business' ? 'View Retriever AI SaaS Product' : 'Live analytics dashboard'}
            >
              <span className={styles.pulseDot} />
              <Scrambler
                texts={SECONDARY_TEXTS}
                variant="nav-label"
                as="span"
                className={styles.ctaText}
              />
            </Link>
          </MagneticButton>
        </div>

        <Link
          href={HERO_PILL_CONFIG[activeAudience].href}
          className={styles.asyncPill}
          data-audience-pill={activeAudience}
        >
          {activeAudience === 'business' ? (
            <MessageSquareText size={14} className={styles.asyncPillIcon} aria-hidden="true" />
          ) : (
            <Gauge size={14} className={styles.asyncPillIcon} aria-hidden="true" />
          )}
          <span className={styles.asyncPillLabel}>
            {HERO_PILL_CONFIG[activeAudience].label}
          </span>
          <span className={styles.asyncPillAction}>
            {HERO_PILL_CONFIG[activeAudience].action}
            <ArrowRight size={13} aria-hidden="true" />
          </span>
        </Link>
      </div>

      <div className={styles.imageSide}>
        <ComicPanel tilt={2} className={styles.heroPanel} staticDots>
          <div className={styles.imageWrapper}>
            {isNoir ? (
              <Image
                src="/images/hero-noir.webp"
                alt="Prateeq Sharma hero illustration"
                fill
                priority
                fetchPriority="high"
                sizes="(max-width: 768px) 280px, 420px"
                style={{ objectFit: 'cover', objectPosition: 'center' }}
              />
            ) : (
              <Image
                src="/images/hero-illustration-wavy.webp"
                alt="Prateeq Sharma hero illustration"
                fill
                priority
                fetchPriority="high"
                sizes="(max-width: 768px) 280px, 420px"
                style={{ objectFit: 'cover', objectPosition: 'center' }}
              />
            )}
          </div>
        </ComicPanel>
      </div>
    </div>
  );
}

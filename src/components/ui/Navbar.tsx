'use client';

import { useState, useEffect, useCallback, useMemo, useRef, useSyncExternalStore, type MouseEvent } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { useLenis } from 'lenis/react';
import { useReducedMotion } from 'framer-motion';
import { Sun, Moon, Code2, Briefcase, ShieldCheck, LogOut, Compass, ChevronDown } from 'lucide-react';
import { useTheme, type Audience } from '@/context/ThemeContext';
import { useAuth } from '@/context/AuthContext';
import { isAdminEmail } from '@/lib/auth';
import { useLenisScroll } from '@/context/LenisProvider';
import Scrambler from '@/components/ui/Scrambler';
import type { ScramblerProps } from '@/components/ui/Scrambler';
import SegmentedToggle, { type SegmentedOption } from '@/components/ui/SegmentedToggle';
import { NAVBAR_SCROLL_OFFSET } from '@/lib/constants';
import { getSiteDirectoryGroups } from '@/data/siteDirectory';
import styles from './Navbar.module.css';

const NAV_LABEL_TEXTS: ScramblerProps['texts'] = {
  developer: { light: 'Resume',                noir: 'Resume' },
  business:  { light: 'Services & Guarantees', noir: 'Services & Guarantees' },
};

export interface NavItem {
  label: string;
  href: string;
}

export interface NavbarProps {
  /** Custom nav items. Defaults to the standard portfolio sections. */
  items?: NavItem[];
  /** Additional CSS class */
  className?: string;
}

const emptySubscribe = () => () => {};
const getSnapshot = () => true;
const getServerSnapshot = () => false;

export default function Navbar({ items, className }: NavbarProps) {
  const pathname = usePathname();
  const { theme, toggleTheme, audience, setAudience } = useTheme();
  const { user, logout, loginWithGoogle } = useAuth();
  const mounted = useSyncExternalStore(emptySubscribe, getSnapshot, getServerSnapshot);

  const handleAudienceChange = useCallback((value: string) => {
    setAudience(value as Audience);
  }, [setAudience]);

  const handleThemeChange = useCallback(() => {
    toggleTheme();
  }, [toggleTheme]);

  const audienceOptions = useMemo(() => [
    { value: 'developer', label: 'DEV', icon: <Code2 size={14} strokeWidth={2.5} /> },
    { value: 'business', label: 'BIZ', icon: <Briefcase size={14} strokeWidth={2.5} /> },
  ] as [SegmentedOption, SegmentedOption], []);

  const themeOptions = useMemo(() => [
    { value: 'light', label: 'AZURE', icon: <Sun size={14} strokeWidth={2.5} /> },
    { value: 'noir', label: 'NOIR', icon: <Moon size={14} strokeWidth={2.5} /> },
  ] as [SegmentedOption, SegmentedOption], []);

  const isScopingPage = Boolean(pathname?.startsWith('/scoping'));

  const isAudiencePage = useMemo(() => {
    return pathname === '/' || !pathname || pathname.startsWith('/blog') || isScopingPage;
  }, [pathname, isScopingPage]);

  const showAudienceToggle = isScopingPage ? true : Boolean(audience && isAudiencePage);
  const activeAudienceValue: Audience = audience ?? (isScopingPage ? 'business' : 'developer');

  const navItems = useMemo(() => {
    if (items) return items;
    if (pathname?.startsWith('/admin')) {
      return [
        { label: 'Public Analytics', href: '/analytics' },
        { label: 'Client Portal', href: '/dashboard?preview=client' },
        { label: 'Retriever SaaS', href: 'https://admin.rag.prateeq.in' },
        { label: 'Terminal', href: '/terminal' },
      ];
    }
    if (pathname?.startsWith('/dashboard')) {
      return [
        { label: 'Scoping Lab', href: '/scoping' },
        { label: 'Retriever Studio', href: '/rag/app' },
        { label: 'Terminal', href: '/terminal' },
        { label: 'Contact', href: '/#contact' },
      ];
    }
    if (pathname?.startsWith('/rag')) {
      return [
        { label: 'Live Demo', href: '/rag#sandbox-demo' },
        { label: 'Architecture', href: '/rag#architecture' },
        { label: 'Benchmarks', href: '/rag#benchmarks' },
        { label: 'Customizer', href: '/rag#widget-customizer' },
        { label: 'Pricing', href: '/rag#pricing' },
      ];
    }
    if (pathname?.startsWith('/services')) {
      return [
        { label: 'Home', href: '/' },
        { label: 'Services', href: '/services' },
        { label: 'Async Process', href: '/async' },
        { label: 'Scoping Lab', href: '/scoping' },
        { label: 'Retriever AI', href: '/rag' },
        { label: 'Blog', href: '/blog' },
        { label: 'Contact', href: '/#contact' },
      ];
    }
    if (pathname?.startsWith('/async')) {
      return [
        { label: 'Home', href: '/' },
        { label: 'Services', href: '/services' },
        { label: 'Async Process', href: '/async' },
        { label: 'Demo Workspace', href: '/demo/dashboard' },
        { label: 'Scoping Lab', href: '/scoping' },
        { label: 'Client Dashboard', href: '/dashboard' },
        { label: 'Contact', href: '/#contact' },
      ];
    }
    if (pathname?.startsWith('/demo')) {
      return [
        { label: 'Home', href: '/' },
        { label: 'Services', href: '/services' },
        { label: 'Async Process', href: '/async' },
        { label: 'Scoping Lab', href: '/scoping' },
        { label: 'Client Dashboard', href: '/dashboard' },
        { label: 'Contact', href: '/#contact' },
      ];
    }
    if (pathname?.startsWith('/scoping')) {
      return [
        { label: 'Home', href: '/' },
        { label: 'Services', href: '/services' },
        { label: 'Playground', href: '/#playground' },
        { label: 'Retriever AI', href: '/rag' },
        { label: 'Terminal', href: '/terminal' },
        { label: 'Client Portal', href: '/dashboard' },
        { label: 'Contact', href: '/#contact' },
      ];
    }
    if (pathname?.startsWith('/terminal')) {
      return [
        { label: 'Home', href: '/' },
        { label: 'Services', href: '/services' },
        { label: 'Playground', href: '/#playground' },
        { label: 'Scoping Lab', href: '/scoping' },
        { label: 'Retriever AI', href: '/rag' },
        { label: 'Contact', href: '/#contact' },
      ];
    }
    if (pathname?.startsWith('/analytics')) {
      return [
        { label: 'Home', href: '/' },
        { label: 'Services', href: '/services' },
        { label: 'Terminal', href: '/terminal' },
        { label: 'Scoping Lab', href: '/scoping' },
        { label: 'Retriever AI', href: '/rag' },
        { label: 'Contact', href: '/#contact' },
      ];
    }
    if (pathname === '/login') {
      return [
        { label: 'Home', href: '/' },
        { label: 'Services', href: '/services' },
        { label: 'Scoping Lab', href: '/scoping' },
        { label: 'Retriever AI', href: '/rag' },
        { label: 'Contact', href: '/#contact' },
      ];
    }
    if (pathname?.startsWith('/playground')) {
      return [
        { label: 'Home', href: '/' },
        { label: 'Services', href: '/services' },
        { label: 'Playground', href: '/#playground' },
        { label: 'Scoping Lab', href: '/scoping' },
        { label: 'Terminal', href: '/terminal' },
        { label: 'Contact', href: '/#contact' },
      ];
    }
    if (pathname?.startsWith('/blog') || pathname?.startsWith('/privacy')) {
      return [
        { label: 'Home', href: '/#home' },
        { label: 'Services', href: '/services' },
        { label: 'Scoping Lab', href: '/scoping' },
        { label: 'Retriever AI', href: '/rag' },
        { label: 'Playground', href: '/playground' },
        { label: 'Contact', href: '/#contact' },
      ];
    }
    return [
      { label: 'Home', href: '/#home' },
      { label: 'About', href: '/#about' },
      { label: 'Capabilities', href: '/#capabilities' },
      { label: 'Deployments', href: '/#deployments' },
      { label: audience === 'business' ? 'Services & Guarantees' : 'Resume', href: '/#resume' },
      { label: 'Playground', href: '/#playground' },
      { label: 'Contact', href: '/#contact' },
    ];
  }, [items, pathname, audience]);

  const [scrolled, setScrolled] = useState(false);
  const scrolledRef = useRef(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [exploreOpen, setExploreOpen] = useState(false);
  const [mobileDirectoryOpen, setMobileDirectoryOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<string>('');
  const [prevPathname, setPrevPathname] = useState(pathname);
  const exploreRef = useRef<HTMLDivElement>(null);

  if (prevPathname !== pathname) {
    setPrevPathname(pathname);
    setActiveSection('');
    setExploreOpen(false);
    setMobileDirectoryOpen(false);
  }

  const isAdminUser = Boolean(mounted && user && isAdminEmail(user.email));
  const directoryGroups = useMemo(() => getSiteDirectoryGroups(isAdminUser), [isAdminUser]);
  const normalizedPathname = (pathname || '/').replace(/\/$/, '') || '/';

  const effectiveActiveSection = useMemo(() => {
    if (pathname?.startsWith('/playground')) {
      return '/#playground';
    }
    if (pathname === '/rag/benchmarks') {
      return '/rag#benchmarks';
    }
    const isRagLanding = pathname === '/rag' || pathname === '/rag/';
    const isHome = pathname === '/' || !pathname;
    if (!isHome && !isRagLanding && !items) {
      return '';
    }
    if (activeSection) return activeSection;
    if (mounted && typeof window !== 'undefined' && window.location.hash) {
      const hash = window.location.hash;
      const matchingItem = navItems.find((item) => item.href.endsWith(hash));
      if (matchingItem) return matchingItem.href;
    }
    if (items && items.length > 0) return items[0].href;
    if (isRagLanding) return '/rag#sandbox-demo';
    return '/#home';
  }, [activeSection, items, pathname, navItems, mounted]);

  const { scrollY } = useLenisScroll();
  const lenis = useLenis();
  const prefersReducedMotion = useReducedMotion();

  const isClickScrollingRef = useRef(false);
  const clickScrollTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const activeSectionRef = useRef(activeSection);

  useEffect(() => {
    activeSectionRef.current = activeSection;
  }, [activeSection]);

  useEffect(() => {
    return () => {
      if (clickScrollTimerRef.current) clearTimeout(clickScrollTimerRef.current);
    };
  }, []);

  /* ---------- Hash change listener ---------- */
  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash;
      const matchingItem = navItems.find((item) => item.href.endsWith(hash));
      if (matchingItem) {
        setActiveSection(matchingItem.href);
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [navItems]);

  /* ---------- Scroll direction / scrolled threshold listener ---------- */
  useEffect(() => {
    const unsub = scrollY.on('change', (y) => {
      const nextScrolled = y > 50;
      if (scrolledRef.current !== nextScrolled) {
        scrolledRef.current = nextScrolled;
        setScrolled(nextScrolled);
      }
      if (!nextScrolled && !isClickScrollingRef.current) {
        const isRagLanding = pathname === '/rag' || pathname === '/rag/';
        const isHome = pathname === '/' || !pathname;
        const isSectionPage = Boolean(items) || isHome || isRagLanding;
        if (isSectionPage) {
          const homeHref = items && items.length > 0 ? items[0].href : (isRagLanding ? '/rag#sandbox-demo' : '/#home');
          setActiveSection(homeHref);
        }
      }
    });
    return unsub;
  }, [scrollY, items, pathname]);

  /* ---------- Intersection Observer for Section Tracking ---------- */
  useEffect(() => {
    const isRagLanding = pathname === '/rag' || pathname === '/rag/';
    const isHome = pathname === '/' || !pathname;
    const isSectionPage = Boolean(items) || isHome || isRagLanding;
    if (!isSectionPage) return;

    const visibleEntries = new Map<string, IntersectionObserverEntry>();
    const observedElements = new Set<Element>();

    const observerOptions: IntersectionObserverInit = {
      root: null,
      rootMargin: '-20% 0px -25% 0px',
      threshold: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0],
    };

    const observer = new IntersectionObserver((entries) => {
      if (isClickScrollingRef.current) return;

      entries.forEach((entry) => {
        visibleEntries.set(entry.target.id, entry);
      });

      const intersecting = Array.from(visibleEntries.values()).filter(
        (entry) => entry.isIntersecting
      );

      if (intersecting.length > 0) {
        intersecting.sort((a, b) => {
          const diff = b.intersectionRect.height - a.intersectionRect.height;
          if (Math.abs(diff) > 2) return diff;
          if (activeSectionRef.current.endsWith(`#${a.target.id}`)) return -1;
          if (activeSectionRef.current.endsWith(`#${b.target.id}`)) return 1;
          return diff;
        });

        const bestEntry = intersecting[0];
        const matchingItem = navItems.find((item) =>
          item.href.endsWith(`#${bestEntry.target.id}`)
        );
        if (matchingItem) {
          setActiveSection(matchingItem.href);
        }
      }
    }, observerOptions);

    const targetSectionIds = navItems
      .filter((item) => {
        const hashIndex = item.href.indexOf('#');
        if (hashIndex === -1) return false;
        const targetPath = item.href.substring(0, hashIndex) || '/';
        return Boolean(items) || (targetPath === '/' && (pathname === '/' || !pathname)) || targetPath === pathname;
      })
      .map((item) => {
        const hashIndex = item.href.indexOf('#');
        return item.href.substring(hashIndex + 1);
      });

    const attachObservers = () => {
      let allFound = true;
      targetSectionIds.forEach((id) => {
        const el = document.getElementById(id);
        if (el) {
          if (!observedElements.has(el)) {
            observer.observe(el);
            observedElements.add(el);
          }
        } else {
          allFound = false;
        }
      });
      return allFound;
    };

    const allFound = attachObservers();

    let mutationObserver: MutationObserver | null = null;
    if (!allFound && typeof MutationObserver !== 'undefined') {
      mutationObserver = new MutationObserver(() => {
        if (attachObservers()) {
          mutationObserver?.disconnect();
          mutationObserver = null;
        }
      });

      mutationObserver.observe(document.body, {
        childList: true,
        subtree: true,
      });
    }

    return () => {
      observer.disconnect();
      mutationObserver?.disconnect();
      visibleEntries.clear();
      observedElements.clear();
    };
  }, [navItems, pathname, items]);

  /* ---------- Close Explore popover on Escape or outside click ---------- */
  useEffect(() => {
    if (!exploreOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExploreOpen(false);
      }
    };
    const handlePointerDown = (e: globalThis.MouseEvent) => {
      if (exploreRef.current && !exploreRef.current.contains(e.target as Node)) {
        setExploreOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [exploreOpen]);

  /* ---------- Close mobile menu on desktop resize ---------- */
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth > 1100) {
        setMobileOpen(false);
      } else {
        setExploreOpen(false);
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  /* ---------- Lock body scroll & focus trap when mobile menu open ---------- */
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!lenis) return;
    if (mobileOpen) {
      lenis.stop();
    } else {
      lenis.start();
    }
    return () => {
      lenis.start();
    };
  }, [mobileOpen, lenis]);

  useEffect(() => {
    if (!mobileOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileOpen(false);
        return;
      }

      if (e.key === 'Tab' && navRef.current) {
        const focusables = navRef.current.querySelectorAll<HTMLElement>(
          'a[href], button, input, textarea, select, [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;

        const firstElement = focusables[0];
        const lastElement = focusables[focusables.length - 1];

        if (e.shiftKey) {
          if (document.activeElement === firstElement) {
            e.preventDefault();
            lastElement.focus();
          }
        } else {
          if (document.activeElement === lastElement) {
            e.preventDefault();
            firstElement.focus();
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen]);

  /* ---------- Smooth scroll handler ---------- */
  const handleNavClick = useCallback(
    (e: MouseEvent<HTMLAnchorElement>, href: string) => {
      if (typeof window === 'undefined') return;

      const hashIndex = href.indexOf('#');
      const targetPath = hashIndex !== -1 ? (href.substring(0, hashIndex) || '/') : href;
      const anchorId = hashIndex !== -1 ? href.substring(hashIndex) : '';
      
      const currentPath = window.location.pathname;
      const normalizedCurrentPath = currentPath.replace(/\/$/, '') || '/';
      const normalizedTargetPath = targetPath.replace(/\/$/, '') || '/';
      const isCurrentPage = normalizedTargetPath === normalizedCurrentPath;

      if (isCurrentPage && anchorId) {
        e.preventDefault();
        isClickScrollingRef.current = true;
        if (clickScrollTimerRef.current) clearTimeout(clickScrollTimerRef.current);
        clickScrollTimerRef.current = setTimeout(() => {
          isClickScrollingRef.current = false;
        }, prefersReducedMotion ? 50 : 1300);

        const scrollOffset = pathname?.startsWith('/rag') ? NAVBAR_SCROLL_OFFSET - 40 : NAVBAR_SCROLL_OFFSET;

        if (lenis) {
          lenis.start();
          lenis.scrollTo(anchorId, { duration: prefersReducedMotion ? 0 : 1.2, offset: scrollOffset });
        } else {
          const el = document.querySelector(anchorId);
          if (el) {
            const top = el.getBoundingClientRect().top + window.scrollY + scrollOffset;
            window.scrollTo({ top, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
          }
        }
        window.history.replaceState(null, '', href);
        setActiveSection(href);
        setMobileOpen(false);
        return;
      }

      if (isCurrentPage && !anchorId && (normalizedCurrentPath === '/rag' || normalizedCurrentPath === '/')) {
        e.preventDefault();
        if (lenis) {
          lenis.scrollTo(0, { duration: prefersReducedMotion ? 0 : 1.2 });
        } else {
          window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
        }
        window.history.replaceState(null, '', href);
        if (normalizedCurrentPath === '/rag') {
          setActiveSection('/rag#sandbox-demo');
        } else {
          setActiveSection('/#home');
        }
        setMobileOpen(false);
        return;
      }

      setMobileOpen(false);
    },
    [lenis, prefersReducedMotion, pathname],
  );

  return (
    <nav
      ref={navRef}
      className={`${styles.navbar} ${scrolled ? styles.scrolled : ''} ${
        mobileOpen ? styles.menuOpen : ''
      } ${className ?? ''}`}
      role="navigation"
      aria-label="Main navigation"
    >
      {/* ---- Brand / Logo ---- */}
      <div className={styles.brandContainer}>
        <Link
          href={
            pathname?.startsWith('/rag')
              ? "/rag"
              : (pathname?.startsWith('/admin')
                  ? "/admin"
                  : (pathname?.startsWith('/dashboard')
                      ? "/dashboard"
                      : "/#home"))
          }
          className={styles.logo}
          onClick={(e) =>
            handleNavClick(
              e,
              pathname?.startsWith('/rag')
                ? '/rag'
                : (pathname?.startsWith('/admin')
                    ? '/admin'
                    : (pathname?.startsWith('/dashboard')
                        ? '/dashboard'
                        : '/#home'))
            )
          }
          aria-label={
            pathname?.startsWith('/rag')
              ? "Retriever AI — go to RAG overview"
              : (pathname?.startsWith('/admin')
                  ? "Admin Control Center"
                  : (pathname?.startsWith('/dashboard')
                      ? "Client Portal Dashboard"
                      : "Prateeq Sharma — go to home"))
          }
        >
          <svg
            className={styles.logoSvg}
            viewBox="0 0 100 100"
            width="100%"
            height="100%"
            xmlns="http://www.w3.org/2000/svg"
          >
            <circle cx="50" cy="50" r="38" className={styles.logoBg} />
            <path d="M 26,45 L 32,50 L 26,55" fill="none" className={styles.logoTerminalPrompt} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
            <line x1="35" y1="55" x2="43" y2="55" className={styles.logoTerminalCursor} strokeWidth="3.5" strokeLinecap="round" />
            <line x1="15" y1="72" x2="85" y2="72" className={styles.logoLine} strokeWidth="3.5" strokeLinecap="round" />
            <path d="M 32,72 C 32,46 68,46 68,72" className={styles.logoGremlinBody} strokeWidth="3.5" />
            <path d="M 32,48 L 12,38 Q 24,53 36,55" className={styles.logoGremlinEarLeft} strokeWidth="3" strokeLinejoin="round" />
            <path d="M 68,48 L 88,38 Q 76,53 64,55" className={styles.logoGremlinEarRight} strokeWidth="3" strokeLinejoin="round" />
            <circle cx="43" cy="58" r="6.5" className={styles.logoEye} />
            <circle cx="45" cy="55.5" r="2.5" className={styles.logoPupil} />
            <circle cx="57" cy="58" r="6.5" className={styles.logoEye} />
            <circle cx="59" cy="55.5" r="2.5" className={styles.logoPupil} />
            <ellipse cx="37" cy="63" rx="3.5" ry="2" className={styles.logoBlush} />
            <ellipse cx="63" cy="63" rx="3.5" ry="2" className={styles.logoBlush} />
          </svg>
        </Link>

        {pathname?.startsWith('/rag') && (
          <div className={styles.ragBrandInfo}>
            <div className={styles.ragWordmarkRow}>
              <Link
                href="/rag"
                className={styles.ragWordmark}
                onClick={(e) => handleNavClick(e, '/rag')}
              >
                RETRIEVER <span className={styles.ragWordmarkBadge}>AI</span>
              </Link>
            </div>
            <Link
              href="/"
              className={styles.ragBackLink}
              title="Return to main portfolio"
              aria-label="Back to prateeq.in portfolio"
            >
              ← prateeq.in
            </Link>
          </div>
        )}

        {pathname?.startsWith('/admin') && (
          <div className={styles.adminBrandInfo}>
            <div className={styles.adminWordmarkRow}>
              <Link
                href="/admin"
                className={styles.adminWordmark}
                onClick={(e) => handleNavClick(e, '/admin')}
              >
                PRATEEQ <span className={styles.adminWordmarkBadge}>ADMIN</span>
              </Link>
            </div>
            <Link
              href="/"
              className={styles.adminBackLink}
              title="Return to main portfolio"
              aria-label="Back to prateeq.in portfolio"
            >
              ← prateeq.in
            </Link>
          </div>
        )}

        {pathname?.startsWith('/dashboard') && (
          <div className={styles.clientBrandInfo}>
            <div className={styles.clientWordmarkRow}>
              <Link
                href="/dashboard"
                className={styles.clientWordmark}
                onClick={(e) => handleNavClick(e, '/dashboard')}
              >
                PRATEEQ <span className={styles.clientWordmarkBadge}>CLIENT</span>
              </Link>
            </div>
            <Link
              href="/"
              className={styles.clientBackLink}
              title="Return to main portfolio"
              aria-label="Back to prateeq.in portfolio"
            >
              ← prateeq.in
            </Link>
          </div>
        )}
      </div>

      {/* ---- Right Side Controls Group ---- */}
      <div className={styles.rightGroup}>
        {/* ---- Desktop links ---- */}
        <ul className={styles.navLinks}>
          {navItems.map((item) => {
            const isExternal = item.href.startsWith('http');
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className={`${styles.navLink} ${effectiveActiveSection === item.href ? styles.active : ''}`}
                  onClick={(e) => handleNavClick(e, item.href)}
                  {...(isExternal ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                >
                  {item.href === '/#resume' ? (
                    <Scrambler texts={NAV_LABEL_TEXTS} variant="nav-label" as="span">
                      {item.label}
                    </Scrambler>
                  ) : (
                    item.label
                  )}
                </Link>
              </li>
            );
          })}
        </ul>

        {/* ---- Explore All Pages Directory ---- */}
        <div className={styles.exploreWrapper} ref={exploreRef}>
          <button
            type="button"
            className={`${styles.exploreBtn} ${exploreOpen ? styles.exploreBtnOpen : ''}`}
            onClick={() => setExploreOpen((prev) => !prev)}
            aria-expanded={exploreOpen}
            aria-haspopup="menu"
            aria-label="Explore all pages"
          >
            <Compass size={14} aria-hidden="true" />
            <span>Explore</span>
            <ChevronDown
              size={13}
              className={`${styles.exploreChevron} ${exploreOpen ? styles.exploreChevronOpen : ''}`}
              aria-hidden="true"
            />
          </button>

          {exploreOpen && (
            <div
              className={styles.explorePopover}
              role="menu"
              aria-label="Website directory"
            >
              <div className={styles.exploreGrid}>
                {directoryGroups.map((group) => (
                  <div key={group.id} className={styles.exploreGroup}>
                    <div className={styles.exploreGroupTitle}>{group.title}</div>
                    <ul className={styles.exploreList}>
                      {group.links.map((item) => {
                        const isActive =
                          item.href === '/'
                            ? normalizedPathname === '/'
                            : normalizedPathname === item.href ||
                              normalizedPathname.startsWith(`${item.href}/`);
                        return (
                          <li key={item.href}>
                            <Link
                              href={item.href}
                              role="menuitem"
                              className={`${styles.exploreItem} ${isActive ? styles.exploreItemActive : ''}`}
                              onClick={() => setExploreOpen(false)}
                            >
                              <span className={styles.exploreItemLabel}>{item.label}</span>
                              <span className={styles.exploreItemDesc}>{item.description}</span>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* ---- RAG Context Action Button ---- */}
        {pathname?.startsWith('/rag') && (
          <Link
            href="/rag/app"
            className={`comic-btn comic-btn-blue ${styles.ragLaunchBtn}`}
          >
            Launch App
          </Link>
        )}

        {/* ---- Communication Identity Toggle ---- */}
        {showAudienceToggle && (
          <SegmentedToggle
            id="audience-toggle"
            options={audienceOptions}
            activeValue={activeAudienceValue}
            onChange={handleAudienceChange}
            className={styles.audienceSegmented}
            ariaLabel={activeAudienceValue === 'developer' ? 'Switch to Business perspective' : 'Switch to Developer perspective'}
          />
        )}

        {/* ---- Theme Toggle Switch ---- */}
        <SegmentedToggle
          id="theme-toggle"
          options={themeOptions}
          activeValue={theme}
          onChange={handleThemeChange}
          className={styles.themeSegmented}
          ariaLabel={theme === 'light' ? 'Switch to Noir mode' : 'Switch to Azure mode'}
        />

        {/* ---- Client Dashboard / Master Admin / RAG Studio / Sign In Link ---- */}
        {pathname?.startsWith('/admin') ? (
          mounted && user ? (
            <div className={styles.adminAuthGroup}>
              <div className={styles.adminBadge} title={`Logged in as ${user.email}`}>
                <ShieldCheck size={14} />
                <span className={styles.adminBadgeEmail}>{user.email}</span>
              </div>
              <button
                onClick={logout}
                className={`comic-btn comic-btn-outline ${styles.adminSignOutBtn}`}
                aria-label="Sign Out"
                title="Sign Out"
              >
                <LogOut size={14} />
                <span>Sign Out</span>
              </button>
            </div>
          ) : (
            <button
              onClick={() => loginWithGoogle('/admin')}
              className={`comic-btn comic-btn-blue ${styles.headerLoginBtn}`}
            >
              Sign In
            </button>
          )
        ) : pathname?.startsWith('/dashboard') ? (
          mounted && user ? (
            isAdminEmail(user.email) ? (
              <Link
                href="/admin"
                className={`comic-btn comic-btn-outline ${styles.headerLoginBtn}`}
                suppressHydrationWarning
              >
                ADMIN
              </Link>
            ) : (
              <div className={styles.adminAuthGroup}>
                <div className={styles.adminBadge} title={`Client logged in as ${user.email}`}>
                  <ShieldCheck size={14} />
                  <span className={styles.adminBadgeEmail}>{user.email}</span>
                </div>
                <button
                  onClick={logout}
                  className={`comic-btn comic-btn-outline ${styles.adminSignOutBtn}`}
                  aria-label="Sign Out"
                  title="Sign Out"
                >
                  <LogOut size={14} />
                  <span>Sign Out</span>
                </button>
              </div>
            )
          ) : (
            <button
              onClick={() => loginWithGoogle('/dashboard')}
              className={`comic-btn comic-btn-blue ${styles.headerLoginBtn}`}
            >
              CLIENT LOGIN
            </button>
          )
        ) : pathname === '/login' ? (
          null
        ) : pathname?.startsWith('/rag') ? (
          <Link
            href={mounted && user ? (isAdminEmail(user.email) ? '/admin' : '/rag/app') : '/login?context=rag'}
            className={`comic-btn comic-btn-outline ${styles.headerLoginBtn}`}
            suppressHydrationWarning
          >
            {mounted && user ? (isAdminEmail(user.email) ? 'ADMIN' : 'Studio') : 'Sign In'}
          </Link>
        ) : (
          <Link
            href={mounted && user && isAdminEmail(user.email) ? '/admin' : '/dashboard'}
            className={`comic-btn comic-btn-outline ${styles.headerLoginBtn}`}
            suppressHydrationWarning
          >
            {mounted && user ? (isAdminEmail(user.email) ? 'ADMIN' : 'DASHBOARD') : 'CLIENT LOGIN'}
          </Link>
        )}

        {/* ---- Hamburger ---- */}
        <button
          className={`${styles.hamburger} ${mobileOpen ? styles.open : ''}`}
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={mobileOpen}
        >
          <span className={styles.hamburgerLine} />
          <span className={styles.hamburgerLine} />
          <span className={styles.hamburgerLine} />
        </button>
      </div>

      {/* ---- Mobile overlay ---- */}
      <div
        className={`${styles.mobileOverlay} ${mobileOpen ? styles.open : ''}`}
        aria-hidden={!mobileOpen}
        data-lenis-prevent
      >
        {navItems.map((item) => {
          const isExternal = item.href.startsWith('http');
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`${styles.mobileNavLink} ${effectiveActiveSection === item.href ? styles.active : ''}`}
              onClick={(e) => handleNavClick(e, item.href)}
              {...(isExternal ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
            >
              {item.href === '/#resume' ? (
                <Scrambler texts={NAV_LABEL_TEXTS} variant="nav-label" as="span">
                  {item.label}
                </Scrambler>
              ) : (
                item.label
              )}
            </Link>
          );
        })}

        {showAudienceToggle && (
          <div className={styles.mobileAudienceRow}>
            <span className={styles.mobileAudienceLabel}>Perspective:</span>
            <SegmentedToggle
              id="audience-toggle-mobile"
              options={audienceOptions}
              activeValue={activeAudienceValue}
              onChange={handleAudienceChange}
              className={styles.audienceSegmented}
              ariaLabel={activeAudienceValue === 'developer' ? 'Switch to Business perspective' : 'Switch to Developer perspective'}
            />
          </div>
        )}

        {/* ---- Mobile All Pages Directory ---- */}
        <div className={styles.mobileDirectoryWrapper}>
          <button
            type="button"
            className={styles.mobileDirectoryToggle}
            onClick={() => setMobileDirectoryOpen((prev) => !prev)}
            aria-expanded={mobileDirectoryOpen}
          >
            <Compass size={15} aria-hidden="true" />
            <span>All Pages Directory</span>
            <ChevronDown
              size={14}
              className={`${styles.exploreChevron} ${mobileDirectoryOpen ? styles.exploreChevronOpen : ''}`}
              aria-hidden="true"
            />
          </button>

          {mobileDirectoryOpen && (
            <div className={styles.mobileDirectoryGrid}>
              {directoryGroups.map((group) => (
                <div key={group.id} className={styles.mobileDirectoryGroup}>
                  <div className={styles.exploreGroupTitle}>{group.title}</div>
                  <div className={styles.mobileDirectoryLinks}>
                    {group.links.map((item) => (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={`${styles.mobileDirectoryLink} ${
                          (item.href === '/' ? normalizedPathname === '/' : normalizedPathname === item.href)
                            ? styles.mobileDirectoryLinkActive
                            : ''
                        }`}
                        onClick={() => {
                          setMobileDirectoryOpen(false);
                          setMobileOpen(false);
                        }}
                      >
                        {item.label}
                      </Link>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {pathname?.startsWith('/rag') && (
          <Link
            href="/rag/app"
            className="comic-btn comic-btn-blue"
            style={{ padding: '0.6rem 1.2rem', fontSize: '0.9rem', marginTop: '0.5rem', width: '100%', maxWidth: '280px', textAlign: 'center', justifyContent: 'center' }}
            onClick={() => setMobileOpen(false)}
          >
            Launch App
          </Link>
        )}

        {pathname?.startsWith('/admin') ? (
          mounted && user ? (
            <button
              onClick={() => {
                setMobileOpen(false);
                logout();
              }}
              className="comic-btn comic-btn-outline"
              style={{ padding: '0.6rem 1.2rem', fontSize: '0.9rem', marginTop: '0.5rem', width: '100%', maxWidth: '280px', textAlign: 'center', justifyContent: 'center', display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              <LogOut size={14} />
              Sign Out ({user.email?.split('@')[0]})
            </button>
          ) : (
            <button
              onClick={() => {
                setMobileOpen(false);
                loginWithGoogle('/admin');
              }}
              className="comic-btn comic-btn-blue"
              style={{ padding: '0.6rem 1.2rem', fontSize: '0.9rem', marginTop: '0.5rem', width: '100%', maxWidth: '280px', textAlign: 'center', justifyContent: 'center' }}
            >
              Sign In
            </button>
          )
        ) : pathname?.startsWith('/dashboard') ? (
          mounted && user ? (
            isAdminEmail(user.email) ? (
              <Link
                href="/admin"
                className="comic-btn comic-btn-outline"
                style={{ padding: '0.6rem 1.2rem', fontSize: '0.9rem', marginTop: '0.5rem', width: '100%', maxWidth: '280px', textAlign: 'center', justifyContent: 'center' }}
                onClick={() => setMobileOpen(false)}
              >
                ADMIN CONTROL
              </Link>
            ) : (
              <button
                onClick={() => {
                  setMobileOpen(false);
                  logout();
                }}
                className="comic-btn comic-btn-outline"
                style={{ padding: '0.6rem 1.2rem', fontSize: '0.9rem', marginTop: '0.5rem', width: '100%', maxWidth: '280px', textAlign: 'center', justifyContent: 'center', display: 'flex', alignItems: 'center', gap: '6px' }}
              >
                <LogOut size={14} />
                Sign Out ({user.email?.split('@')[0]})
              </button>
            )
          ) : (
            <button
              onClick={() => {
                setMobileOpen(false);
                loginWithGoogle('/dashboard');
              }}
              className="comic-btn comic-btn-blue"
              style={{ padding: '0.6rem 1.2rem', fontSize: '0.9rem', marginTop: '0.5rem', width: '100%', maxWidth: '280px', textAlign: 'center', justifyContent: 'center' }}
            >
              CLIENT LOGIN
            </button>
          )
        ) : pathname === '/login' ? (
          null
        ) : pathname?.startsWith('/rag') ? (
          <Link
            href={mounted && user ? (isAdminEmail(user.email) ? '/admin' : '/rag/app') : '/login?context=rag'}
            className="comic-btn comic-btn-outline"
            style={{ padding: '0.6rem 1.2rem', fontSize: '0.9rem', marginTop: '0.5rem', width: '100%', maxWidth: '280px', textAlign: 'center', justifyContent: 'center' }}
            onClick={() => setMobileOpen(false)}
            suppressHydrationWarning
          >
            {mounted && user ? (isAdminEmail(user.email) ? 'ADMIN CONTROL' : 'Studio') : 'Sign In'}
          </Link>
        ) : (
          <Link
            href={mounted && user && isAdminEmail(user.email) ? '/admin' : '/dashboard'}
            className="comic-btn comic-btn-outline"
            style={{ padding: '0.6rem 1.2rem', fontSize: '0.9rem', marginTop: '0.5rem', width: '100%', maxWidth: '280px', textAlign: 'center', justifyContent: 'center' }}
            onClick={() => setMobileOpen(false)}
            suppressHydrationWarning
          >
            {mounted && user ? (isAdminEmail(user.email) ? 'ADMIN CONTROL' : 'CLIENT DASHBOARD') : 'CLIENT LOGIN'}
          </Link>
        )}

        {(pathname?.startsWith('/rag') || pathname?.startsWith('/admin') || pathname?.startsWith('/dashboard')) && (
          <Link
            href="/"
            className={styles.mobileBackLink}
            onClick={() => setMobileOpen(false)}
          >
            ← Back to prateeq.in
          </Link>
        )}
      </div>
    </nav>
  );
}

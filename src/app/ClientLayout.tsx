'use client';

import React, { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import dynamic from 'next/dynamic';
import Navbar from '@/components/ui/Navbar';
import Footer from '@/components/ui/Footer';
import type { Theme, Audience, Region } from '@/context/ThemeContext';
import { ThemeProvider, useTheme } from '@/context/ThemeContext';
import { LenisProvider } from '@/context/LenisProvider';
import { PerformanceGovernorProvider } from '@/context/PerformanceGovernor';
import { LazyMotion, domAnimation } from 'framer-motion';
import OnboardingSelector from '@/components/ui/OnboardingSelector';
import { AuthProvider } from '@/context/AuthContext';
import type { ResumeData } from '@/data/resume';
import { Toaster } from 'sonner';

// Lazy load heavy client side animations
const NoirSkyline = dynamic(() => import('@/components/effects/NoirSkyline'), { ssr: false });
const CursorTrail = dynamic(() => import('@/components/effects/CursorTrail'), { ssr: false });
const FloatingUtilityBar = dynamic(() => import('@/components/ui/FloatingUtilityBar'), { ssr: false });
const ThreePizzaRat = dynamic(() => import('@/components/effects/ThreePizzaRat'), { ssr: false });

interface ClientLayoutProps {
  children: React.ReactNode;
  initialTheme: Theme;
  initialAudience: Audience | null;
  initialRegion: Region;
  profile?: ResumeData | null;
}

function ClientLayoutContent({ 
  children, 
  isStandaloneAppRoute,
  showFloatingUtilityBar,
  isRagAppRoute,
  isHomeRoute,
  isKonamiActive,
  profile
}: { 
  children: React.ReactNode; 
  isStandaloneAppRoute: boolean;
  showFloatingUtilityBar: boolean;
  isRagAppRoute: boolean;
  isHomeRoute: boolean;
  isKonamiActive: boolean; 
  profile?: ResumeData | null;
}) {
  const { audience, theme } = useTheme();

  // Reset scroll to top on home route mount unless targeting an explicit section anchor
  useEffect(() => {
    if (isHomeRoute && typeof window !== 'undefined') {
      const hash = window.location.hash;
      if (!hash || hash === '#home' || hash === '#main-content') {
        window.scrollTo(0, 0);
      }
    }
  }, [isHomeRoute]);

  return (
    <PerformanceGovernorProvider>
      <LenisProvider>
        <Toaster position="bottom-right" theme={theme === 'noir' ? 'dark' : 'light'} richColors closeButton />
        {!isStandaloneAppRoute && <NoirSkyline />}
        {!isStandaloneAppRoute && <CursorTrail />}
        {!isRagAppRoute && <Navbar />}
        
        <main id="main-content">
          {audience === null && isHomeRoute ? (
            <OnboardingSelector />
          ) : (
            children
          )}
        </main>

        {!isStandaloneAppRoute && <Footer profile={profile} />}
        {showFloatingUtilityBar && <FloatingUtilityBar />}
        {!isStandaloneAppRoute && isKonamiActive && <ThreePizzaRat />}
      </LenisProvider>
    </PerformanceGovernorProvider>
  );
}

export default function ClientLayout({ 
  children,
  initialTheme,
  initialAudience,
  initialRegion,
  profile
}: ClientLayoutProps) {
  const pathname = usePathname();
  const isAdminRoute = pathname?.startsWith('/admin');
  const isRagAppRoute = pathname === '/rag/app' || Boolean(pathname?.startsWith('/rag/app'));
  const isStandaloneAppRoute = isAdminRoute || isRagAppRoute;
  const hideFloatingUtilityBar =
    isStandaloneAppRoute ||
    ['/scoping', '/login', '/auth/confirm', '/dashboard', '/rag'].some(
      (route) => pathname === route || Boolean(pathname?.startsWith(`${route}/`))
    );
  const isHomeRoute = !pathname || pathname === '/';
  const [isKonamiActive, setIsKonamiActive] = useState(false);

  // Konami Code global listener
  useEffect(() => {
    const konamiCode = [
      'ArrowUp', 'ArrowUp',
      'ArrowDown', 'ArrowDown',
      'ArrowLeft', 'ArrowRight',
      'ArrowLeft', 'ArrowRight',
      'b', 'a'
    ];
    let keyBuffer: string[] = [];

    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore keypresses if user is typing in form elements
      if (
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA' ||
        document.activeElement?.getAttribute('contenteditable') === 'true'
      ) {
        return;
      }

      keyBuffer.push(e.key);
      keyBuffer = keyBuffer.slice(-10);

      const isMatch = konamiCode.every((key, i) => key.toLowerCase() === keyBuffer[i]?.toLowerCase());
      if (isMatch) {
        const nextState = document.documentElement.classList.toggle('konami-active');
        setIsKonamiActive(nextState);
        keyBuffer = [];
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Konami Code auto-timeout observer (deactivates after 30 seconds)
  useEffect(() => {
    let timeoutId: NodeJS.Timeout | null = null;

    const observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        if (mutation.attributeName === 'class') {
          const isClassActive = document.documentElement.classList.contains('konami-active');
          setIsKonamiActive(isClassActive);
          
          if (isClassActive) {
            // Clear any active timeouts first
            if (timeoutId) clearTimeout(timeoutId);
            
            // Set 30-second safety timer
            timeoutId = setTimeout(() => {
              document.documentElement.classList.remove('konami-active');
            }, 30000);
          } else {
            // If deactivated manually, clear the timer
            if (timeoutId) {
              clearTimeout(timeoutId);
              timeoutId = null;
            }
          }
        }
      });
    });

    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });

    return () => {
      observer.disconnect();
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, []);

  return (
    <AuthProvider>
      <ThemeProvider initialTheme={initialTheme} initialAudience={initialAudience} initialRegion={initialRegion}>
        <LazyMotion features={domAnimation}>
          <ClientLayoutContent isStandaloneAppRoute={isStandaloneAppRoute} showFloatingUtilityBar={!hideFloatingUtilityBar} isRagAppRoute={isRagAppRoute} isHomeRoute={isHomeRoute} isKonamiActive={isKonamiActive} profile={profile}>
            {children}
          </ClientLayoutContent>
        </LazyMotion>
      </ThemeProvider>
    </AuthProvider>
  );
}

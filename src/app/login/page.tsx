'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { ShieldCheck, Lock } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { EmailAuthForm } from '@/components/auth/EmailAuthForm';
import styles from './login.module.css';

function sanitizeDestination(rawNext: string): string {
  const trimmed = rawNext.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return '/dashboard';
  }
  return trimmed;
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, loading: authLoading, loginWithGoogle } = useAuth();

  const [isSubmittingGoogle, setIsSubmittingGoogle] = useState(false);
  const [errorMessage, setErrorMessage] = useState(() => {
    const err = searchParams.get('error_description') || searchParams.get('error');
    return err || '';
  });

  const nextParam = searchParams.get('redirect_to') || searchParams.get('next') || '/dashboard';
  const destination = sanitizeDestination(nextParam);

  useEffect(() => {
    if (!authLoading && user) {
      router.replace(destination);
    }
  }, [authLoading, user, destination, router]);

  const handleGoogleSignIn = async () => {
    setIsSubmittingGoogle(true);
    setErrorMessage('');
    try {
      await loginWithGoogle(destination);
    } catch (err) {
      console.error('Google Sign-In error:', err);
      setErrorMessage(err instanceof Error ? err.message : 'Google sign-in failed. Please try again.');
      setIsSubmittingGoogle(false);
    }
  };

  const isRagContext = searchParams.get('context') === 'rag';

  return (
    <div className={styles.container}>
      <div className={styles.card}>
        <div className={styles.header}>
          <div className={styles.iconWrap}>
            <ShieldCheck size={26} aria-hidden="true" />
          </div>
          <h1 className={styles.title}>
            {isRagContext ? 'Sign In to Retriever AI' : 'Unified Authentication'}
          </h1>
          <p className={styles.subtitle}>
            {isRagContext
              ? 'Sign in to access your Retriever AI Knowledge Base, manage documents, and configure live website embeds.'
              : 'Sign in to access your Client Workspace, Scoping Briefs, and Retriever AI Studio.'}
          </p>
        </div>

        {errorMessage && (
          <div className={styles.errorBox} role="alert">
            {errorMessage}
          </div>
        )}

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={isSubmittingGoogle || authLoading}
          className={styles.googleBtn}
        >
          <Lock size={16} aria-hidden="true" />
          <span>{isSubmittingGoogle ? 'Connecting to Google...' : 'Continue with Google'}</span>
        </button>

        <EmailAuthForm redirectTo={destination} idPrefix="login" />

        <div className={styles.footer}>
          <Link href="/">Portfolio</Link>
          <Link href="/scoping">Scoping Engine</Link>
          <Link href="/demo/dashboard">Demo Workspace</Link>
          <Link href="/rag/app">Retriever Studio</Link>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className={styles.container}>
          <div className={styles.card} style={{ textAlign: 'center' }}>
            <p style={{ color: 'var(--color-text-muted)' }}>Loading authentication portal...</p>
          </div>
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}

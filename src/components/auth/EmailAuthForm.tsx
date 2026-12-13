'use client';

import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, KeyRound, Mail } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import styles from './EmailAuthForm.module.css';

interface EmailAuthFormProps {
  redirectTo?: string;
  idPrefix?: string;
  dividerLabel?: string;
  onError?: (msg: string) => void;
}

export function EmailAuthForm({
  redirectTo = '/dashboard',
  idPrefix = 'auth',
  dividerLabel = 'or sign in with email & password or magic link',
  onError,
}: EmailAuthFormProps) {
  const { loginWithPassword, loginWithMagicLink } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmittingPassword, setIsSubmittingPassword] = useState(false);
  const [isSubmittingMagicLink, setIsSubmittingMagicLink] = useState(false);
  const [magicLinkSent, setMagicLinkSent] = useState(false);
  const [localError, setLocalError] = useState('');

  const reportError = (msg: string) => {
    setLocalError(msg);
    onError?.(msg);
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      reportError('Please enter a valid email address.');
      return;
    }
    if (!password) {
      reportError('Please enter your password or request a Magic Link below.');
      return;
    }
    if (!loginWithPassword) {
      reportError('Password sign-in is unavailable in this view.');
      return;
    }

    setIsSubmittingPassword(true);
    reportError('');
    try {
      await loginWithPassword(trimmedEmail, password);
    } catch (err) {
      reportError(
        err instanceof Error
          ? err.message
          : 'Invalid email or password. Try again or request a Magic Link.'
      );
    } finally {
      setIsSubmittingPassword(false);
    }
  };

  const handleMagicLinkClick = async () => {
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      reportError('Please enter a valid email address first.');
      return;
    }
    if (!loginWithMagicLink) {
      reportError('Magic Link sign-in is unavailable in this view.');
      return;
    }

    setIsSubmittingMagicLink(true);
    reportError('');
    try {
      await loginWithMagicLink(trimmedEmail, redirectTo);
      setMagicLinkSent(true);
    } catch (err) {
      reportError(
        err instanceof Error ? err.message : 'Failed to send magic link. Please try again.'
      );
    } finally {
      setIsSubmittingMagicLink(false);
    }
  };

  const busy = isSubmittingPassword || isSubmittingMagicLink;

  return (
    <div className={styles.wrapper}>
      <div className={styles.divider}>
        <span>{dividerLabel}</span>
      </div>

      {localError && (
        <div className={styles.errorBox} role="alert">
          {localError}
        </div>
      )}

      {magicLinkSent ? (
        <div className={styles.successBox}>
          <CheckCircle2 size={28} className={styles.successIcon} aria-hidden="true" />
          <p className={styles.successTitle}>Magic Link Dispatched!</p>
          <p className={styles.successText}>
            Check <strong>{email.trim().toLowerCase()}</strong> for your one-click secure login link.
          </p>
        </div>
      ) : (
        <form onSubmit={handlePasswordSubmit} className={styles.form} noValidate>
          <div className={styles.inputGroup}>
            <label htmlFor={`${idPrefix}-email`} className={styles.label}>
              Work or Personal Email
            </label>
            <input
              id={`${idPrefix}-email`}
              type="email"
              inputMode="email"
              autoComplete="email"
              required
              placeholder="name@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={styles.input}
              disabled={busy}
            />
          </div>

          <div className={styles.inputGroup}>
            <label htmlFor={`${idPrefix}-password`} className={styles.label}>
              Password
            </label>
            <input
              id={`${idPrefix}-password`}
              type="password"
              autoComplete="current-password"
              placeholder="Enter password (or use Magic Link below)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={styles.input}
              disabled={busy}
            />
          </div>

          <div className={styles.buttonRow}>
            <button
              type="submit"
              disabled={busy || !email.trim() || !password}
              className={styles.primaryBtn}
            >
              <KeyRound size={15} aria-hidden="true" />
              <span>{isSubmittingPassword ? 'Signing In...' : 'Sign In with Password'}</span>
              <ArrowRight size={14} aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={handleMagicLinkClick}
              disabled={busy || !email.trim()}
              className={styles.secondaryBtn}
            >
              <Mail size={15} aria-hidden="true" />
              <span>{isSubmittingMagicLink ? 'Sending Link...' : 'Send Magic Link'}</span>
            </button>
          </div>
        </form>
      )}

      <p className={styles.fallbackHint}>
        Link expired? Request a fresh Magic Link or set a password.
      </p>
    </div>
  );
}

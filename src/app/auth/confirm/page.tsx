import Link from 'next/link';
import { ShieldCheck, ArrowRight, AlertTriangle } from 'lucide-react';
import { isValidEmailOtpType, sanitizeAuthNextPath } from '@/lib/authCallback';
import styles from './confirm.module.css';

interface AuthConfirmPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function readSingleParam(value: string | string[] | undefined): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value[0] || '';
  return '';
}

export default async function AuthConfirmPage({ searchParams }: AuthConfirmPageProps) {
  const params = await searchParams;
  const tokenHash = readSingleParam(params.token_hash).trim();
  const otpType = readSingleParam(params.type).trim();
  const nextPath = sanitizeAuthNextPath(readSingleParam(params.next), '/dashboard');
  const errorMsg =
    readSingleParam(params.error_description).trim() || readSingleParam(params.error).trim();

  const hasValidToken = Boolean(tokenHash) && isValidEmailOtpType(otpType);

  return (
    <div className={styles.container}>
      <div className={styles.card}>
        <div className={styles.iconWrap}>
          {hasValidToken ? (
            <ShieldCheck size={26} aria-hidden="true" />
          ) : (
            <AlertTriangle size={26} aria-hidden="true" />
          )}
        </div>

        <h1 className={styles.title}>
          {hasValidToken ? 'Confirm Your Workspace Access' : 'Access Link Incomplete or Expired'}
        </h1>

        <p className={styles.subtitle}>
          {hasValidToken
            ? 'Click below to verify your one-time access link and open your private client workspace. This confirmation step keeps email security scanners from consuming your link.'
            : 'This sign-in link is missing required verification details or has already been used.'}
        </p>

        {errorMsg && (
          <div className={styles.errorBox} role="alert">
            {errorMsg}
          </div>
        )}

        {hasValidToken ? (
          <form action="/auth/confirm/verify" method="POST" className={styles.form}>
            <input type="hidden" name="token_hash" value={tokenHash} />
            <input type="hidden" name="type" value={otpType} />
            <input type="hidden" name="next" value={nextPath} />
            <button type="submit" className={styles.submitBtn}>
              <span>Confirm &amp; Open Workspace</span>
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          </form>
        ) : (
          <Link
            href={`/login?redirect_to=${encodeURIComponent(nextPath)}`}
            className={styles.submitBtn}
            style={{ textDecoration: 'none' }}
          >
            <span>Go to Sign-In Page</span>
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        )}

        <p className={styles.helperText}>
          Link expired?{' '}
          <Link
            href={`/login?redirect_to=${encodeURIComponent(nextPath)}`}
            className={styles.secondaryLink}
          >
            Request a fresh Magic Link or sign in with password
          </Link>
          .
        </p>
      </div>
    </div>
  );
}

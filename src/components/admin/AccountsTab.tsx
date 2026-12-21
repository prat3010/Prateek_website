'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  FolderKanban,
  Mail,
  RefreshCw,
  Search,
} from 'lucide-react';
import adminStyles from '@/app/admin/admin.module.css';
import styles from './AccountsTab.module.css';

interface AccountScope {
  scopeCode: string;
  companyName: string;
  status: string;
  depositPaid: boolean;
  isFullyPaid: boolean;
  totalInr: number;
  totalUsd: number;
  currency: string;
  createdAt: string;
}

interface Account {
  email: string;
  userId: string | null;
  signedUpAt: string | null;
  lastSignInAt: string | null;
  emailConfirmed: boolean;
  profile: {
    fullName: string;
    companyName: string;
    phone: string;
    country: string;
  } | null;
  scopes: AccountScope[];
}

interface AccountsTabProps {
  getAccessToken: () => Promise<string | null>;
}

function formatDate(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatMoney(scope: AccountScope): string {
  if (scope.currency === 'USD') return `$${scope.totalUsd.toLocaleString('en-US')}`;
  return `₹${scope.totalInr.toLocaleString('en-IN')}`;
}

export function AccountsTab({ getAccessToken }: AccountsTabProps) {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [search, setSearch] = useState('');
  const [accountFilter, setAccountFilter] = useState<'all' | 'with_projects' | 'no_projects'>('all');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        setError('Sign in again to view accounts.');
        return;
      }
      const res = await fetch('/api/admin/accounts', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not load accounts.');
        return;
      }
      setAccounts(Array.isArray(data?.accounts) ? data.accounts : []);
    } catch {
      setError('Network error while loading accounts.');
    } finally {
      setIsLoading(false);
    }
  }, [getAccessToken]);

  useEffect(() => {
    void Promise.resolve().then(() => load());
  }, [load]);

  const stats = useMemo(() => {
    const withProjects = accounts.filter((account) => account.scopes.length > 0).length;
    const scopeCount = accounts.reduce((total, account) => total + account.scopes.length, 0);
    return { total: accounts.length, withProjects, scopeCount };
  }, [accounts]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return accounts.filter((account) => {
      if (accountFilter === 'with_projects' && account.scopes.length === 0) return false;
      if (accountFilter === 'no_projects' && account.scopes.length > 0) return false;
      if (!query) return true;
      const haystack = [
        account.email,
        account.profile?.fullName,
        account.profile?.companyName,
        ...account.scopes.map((scope) => `${scope.scopeCode} ${scope.companyName} ${scope.status}`),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [accounts, search, accountFilter]);

  return (
    <section className={styles.panel} aria-label="Signed-up accounts">
      <div className={adminStyles.actionsBar} style={{ marginBottom: 0 }}>
        <div className={adminStyles.actionsLeft}>
          <button
            type="button"
            className={adminStyles.secondaryBtn}
            onClick={() => void load()}
            disabled={isLoading}
          >
            <RefreshCw size={16} aria-hidden="true" />
            <span>{isLoading ? 'Refreshing…' : 'Refresh Accounts'}</span>
          </button>
        </div>

        <div className={adminStyles.filterBar}>
          <label className={adminStyles.searchWrap}>
            <Search size={14} aria-hidden="true" />
            <input
              type="search"
              className={adminStyles.searchInput}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search email, company, or scope code..."
              aria-label="Search accounts"
            />
          </label>
          <div className={adminStyles.filterChips} role="group" aria-label="Filter accounts">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'with_projects', label: 'With Projects' },
                { id: 'no_projects', label: 'No Scope Yet' },
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                aria-pressed={accountFilter === chip.id}
                onClick={() => setAccountFilter(chip.id)}
                className={`${adminStyles.filterChip} ${accountFilter === chip.id ? adminStyles.filterChipActive : ''}`}
              >
                {chip.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <p className={styles.subtitle}>
        Read-only directory of signed-up accounts and any client profile or project scope tied to their email.
      </p>

      <div className={styles.stats}>
        <div className={styles.statCard}>
          <span className={styles.statLabel}>Accounts</span>
          <span className={styles.statValue}>{stats.total}</span>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statLabel}>With a project</span>
          <span className={styles.statValue}>{stats.withProjects}</span>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statLabel}>Total scopes</span>
          <span className={styles.statValue}>{stats.scopeCount}</span>
        </div>
      </div>

      {error && (
        <div className={styles.error} role="alert">
          <AlertTriangle size={15} aria-hidden="true" /> {error}
        </div>
      )}

      <div className={styles.list} aria-live="polite">
        {isLoading && accounts.length === 0 ? (
          <p className={styles.empty}>Loading accounts…</p>
        ) : filtered.length === 0 ? (
          <p className={styles.empty}>{accounts.length === 0 ? 'No accounts yet.' : 'No accounts match that search.'}</p>
        ) : (
          filtered.map((account) => (
            <article key={account.email} className={styles.card}>
              <div className={styles.cardHeader}>
                <div className={styles.identity}>
                  <span className={styles.email}>
                    <Mail size={14} aria-hidden="true" /> {account.email}
                  </span>
                  <span className={styles.meta}>
                    Signed up {formatDate(account.signedUpAt)} · Last active {formatDate(account.lastSignInAt)}
                  </span>
                </div>
                <span className={account.emailConfirmed ? styles.confirmed : styles.unconfirmed}>
                  {account.emailConfirmed ? 'Verified' : 'Unverified'}
                </span>
              </div>

              <div className={styles.profileRow}>
                <span className={styles.profileItem}>
                  <Building2 size={14} aria-hidden="true" />
                  {account.profile?.companyName || account.profile?.fullName || 'No client profile yet'}
                </span>
                {account.profile?.phone && <span className={styles.profileItem}>{account.profile.phone}</span>}
                {account.profile?.country && <span className={styles.profileItem}>{account.profile.country}</span>}
              </div>

              {account.scopes.length === 0 ? (
                <p className={styles.noScopes}>
                  <FolderKanban size={14} aria-hidden="true" /> No project scope yet.
                </p>
              ) : (
                <ul className={styles.scopes}>
                  {account.scopes.map((scope) => (
                    <li key={scope.scopeCode} className={styles.scope}>
                      <span className={styles.scopeCode}>#{scope.scopeCode}</span>
                      <span className={styles.scopeStatus}>{scope.status}</span>
                      <span className={styles.scopeMeta}>
                        {formatMoney(scope)} ·{' '}
                        {scope.isFullyPaid ? 'Fully paid' : scope.depositPaid ? 'Deposit paid' : 'Unpaid'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          ))
        )}
      </div>
    </section>
  );
}

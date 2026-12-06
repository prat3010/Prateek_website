'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Bell, Mail, MessageSquare, Save } from 'lucide-react';
import { toast } from 'sonner';
import styles from './NotificationPreferencesPanel.module.css';

interface Preferences {
  client_email: string;
  message_email: boolean;
  milestone_email: boolean;
  digest_email: boolean;
  updated_at: string | null;
}

interface NotificationPreferencesPanelProps {
  getAccessToken: () => Promise<string | null>;
}

const ROWS = [
  {
    key: 'message_email' as const,
    label: 'Project message replies',
    description: 'Email me when the operator replies in a project thread.',
    icon: MessageSquare,
  },
  {
    key: 'milestone_email' as const,
    label: 'Milestone stage changes',
    description: 'Email me when a project moves to a new delivery stage.',
    icon: Mail,
  },
  {
    key: 'digest_email' as const,
    label: 'Friday written digest',
    description: 'A weekly summary of what shipped, what is next, and what is blocked.',
    icon: Bell,
  },
];

export function NotificationPreferencesPanel({
  getAccessToken,
}: NotificationPreferencesPanelProps) {
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        setError('Sign in again to manage notification preferences.');
        return;
      }
      const res = await fetch('/api/notification-preferences', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not load notification preferences.');
        return;
      }
      setPreferences(data.preferences);
    } catch {
      setError('Network error while loading notification preferences.');
    } finally {
      setIsLoading(false);
    }
  }, [getAccessToken]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const handleToggle = (key: keyof Preferences) => {
    setPreferences((prev) => (prev ? { ...prev, [key]: !prev[key] } : prev));
  };

  const handleSave = async () => {
    if (!preferences || isSaving) return;
    setIsSaving(true);
    try {
      const token = await getAccessToken();
      if (!token) {
        toast.error('Sign in again to save preferences.');
        return;
      }
      const res = await fetch('/api/notification-preferences', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          message_email: preferences.message_email,
          milestone_email: preferences.milestone_email,
          digest_email: preferences.digest_email,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(data?.error || 'Preferences could not be saved.');
        return;
      }
      setPreferences(data.preferences);
      toast.success('Notification preferences saved.');
    } catch {
      toast.error('Network error while saving preferences.');
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return <p className={styles.status}>Loading notification preferences...</p>;
  }

  if (error || !preferences) {
    return (
      <div className={styles.error} role="alert">
        {error || 'Notification preferences unavailable.'}
      </div>
    );
  }

  return (
    <section className={styles.card} aria-labelledby="notification-preferences-heading">
      <div className={styles.header}>
        <h4 id="notification-preferences-heading" className={styles.title}>
          <Bell size={16} /> Notification preferences
        </h4>
        <p className={styles.lead}>
          Choose which project emails you receive. In-dashboard updates stay available either way.
        </p>
      </div>

      <ul className={styles.list}>
        {ROWS.map((row) => {
          const Icon = row.icon;
          return (
            <li key={row.key} className={styles.row}>
              <span className={styles.rowIcon} aria-hidden="true">
                <Icon size={15} />
              </span>
              <div className={styles.rowText}>
                <strong>{row.label}</strong>
                <span>{row.description}</span>
              </div>
              <label className={styles.switch}>
                <input
                  type="checkbox"
                  checked={Boolean(preferences[row.key])}
                  onChange={() => handleToggle(row.key)}
                />
                <span className={styles.track} aria-hidden="true">
                  <span className={styles.thumb} />
                </span>
                <span className={styles.srOnly}>{row.label}</span>
              </label>
            </li>
          );
        })}
      </ul>

      <button type="button" className={styles.saveBtn} onClick={handleSave} disabled={isSaving}>
        <Save size={15} />
        <span>{isSaving ? 'Saving...' : 'Save preferences'}</span>
      </button>
    </section>
  );
}

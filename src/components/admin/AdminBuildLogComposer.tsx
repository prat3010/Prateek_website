'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { EyeOff, Newspaper, Rocket, Send } from 'lucide-react';
import styles from './AdminBuildLogComposer.module.css';

type EventType = 'shipped' | 'milestone' | 'decision' | 'blocker' | 'note';

interface ProjectEvent {
  id: string;
  event_type: EventType;
  title: string;
  body: string;
  visible_to_client: boolean;
  created_at: string;
}

interface AdminBuildLogComposerProps {
  scopeCode: string;
  getAccessToken: () => Promise<string | null>;
}

const EVENT_TYPES: EventType[] = ['shipped', 'milestone', 'decision', 'blocker', 'note'];

function formatTimestamp(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AdminBuildLogComposer({ scopeCode, getAccessToken }: AdminBuildLogComposerProps) {
  const [events, setEvents] = useState<ProjectEvent[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [eventType, setEventType] = useState<EventType>('shipped');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [visibleToClient, setVisibleToClient] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [isPosting, setIsPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await fetch(`/api/events?scopeCode=${encodeURIComponent(scopeCode)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not load the build log.');
        return;
      }
      setEvents(Array.isArray(data?.events) ? data.events.slice(0, 5) : []);
    } catch {
      setError('Network error while loading the build log.');
    } finally {
      setIsLoading(false);
    }
  }, [getAccessToken, scopeCode]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim() || isPosting) return;

    setIsPosting(true);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        setError('Admin session expired. Sign in again.');
        return;
      }
      const res = await fetch('/api/events', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          scopeCode,
          eventType,
          title: title.trim(),
          body: body.trim(),
          visibleToClient,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Build log entry could not be posted.');
        return;
      }
      setTitle('');
      setBody('');
      setIsOpen(false);
      await load();
    } catch {
      setError('Network error while posting the build log entry.');
    } finally {
      setIsPosting(false);
    }
  };

  return (
    <section className={styles.card} aria-label="Build log">
      <div className={styles.header}>
        <span className={styles.title}>
          <Newspaper size={15} /> Build log
        </span>
        <button
          type="button"
          className={styles.toggleBtn}
          onClick={() => setIsOpen((prev) => !prev)}
          aria-expanded={isOpen}
        >
          {isOpen ? 'Close' : 'Post update'}
        </button>
      </div>

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      {isOpen && (
        <form className={styles.form} onSubmit={handleSubmit}>
          <div className={styles.formRow}>
            <label className={styles.label}>
              Type
              <select
                value={eventType}
                onChange={(event) => setEventType(event.target.value as EventType)}
              >
                {EVENT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.visibility}>
              <input
                type="checkbox"
                checked={visibleToClient}
                onChange={(event) => setVisibleToClient(event.target.checked)}
              />
              <span>
                {visibleToClient ? <Rocket size={13} /> : <EyeOff size={13} />}
                {visibleToClient ? 'Visible to client' : 'Internal only'}
              </span>
            </label>
          </div>
          <label className={styles.label}>
            Title
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={140}
              placeholder="What shipped or changed?"
              required
            />
          </label>
          <label className={styles.label}>
            Details (optional)
            <textarea
              value={body}
              onChange={(event) => setBody(event.target.value)}
              maxLength={4000}
              rows={2}
              placeholder="Short written update for the client feed."
            />
          </label>
          <button type="submit" className={styles.postBtn} disabled={isPosting || !title.trim()}>
            <Send size={14} /> {isPosting ? 'Posting…' : 'Post to feed'}
          </button>
        </form>
      )}

      {isLoading && events.length === 0 ? (
        <p className={styles.muted}>Loading recent entries…</p>
      ) : events.length === 0 ? (
        <p className={styles.muted}>No build log entries for this project yet.</p>
      ) : (
        <ul className={styles.list}>
          {events.map((entry) => (
            <li key={entry.id}>
              <span className={`${styles.badge} ${styles[`type_${entry.event_type}`] || ''}`}>
                {entry.event_type}
              </span>
              <div>
                <strong>{entry.title}</strong>
                <span>
                  {formatTimestamp(entry.created_at)}
                  {entry.visible_to_client ? '' : ' · internal only'}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

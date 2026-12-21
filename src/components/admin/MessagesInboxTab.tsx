'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MessageSquare, RefreshCw, Send, Inbox, Search } from 'lucide-react';
import { ProjectFilesPanel } from '@/components/ProjectFiles/ProjectFilesPanel';
import { AdminBuildLogComposer } from '@/components/admin/AdminBuildLogComposer';
import styles from '@/app/admin/admin.module.css';

interface MessageThreadSummary {
  scopeCode: string;
  companyName: string;
  clientEmail: string;
  lastMessage: string;
  lastMessageAt: string | null;
  unreadCount: number;
  fileCount?: number;
  clientFileCount?: number;
  lastFileAt?: string | null;
}

interface ProjectMessage {
  id: string;
  scope_id: string;
  sender_role: 'client' | 'admin';
  sender_email: string;
  body: string;
  read_at: string | null;
  created_at: string;
}

interface MessagesInboxTabProps {
  getAccessToken: () => Promise<string | null>;
  initialScopeCode?: string | null;
  onUnreadCountChange?: (count: number) => void;
}

function formatTimestamp(value: string | null): string {
  if (!value) return 'No messages';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'No messages';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function MessagesInboxTab({ getAccessToken, initialScopeCode, onUnreadCountChange }: MessagesInboxTabProps) {
  const [threads, setThreads] = useState<MessageThreadSummary[]>([]);
  const [selectedScopeCode, setSelectedScopeCode] = useState<string | null>(initialScopeCode || null);
  const [messages, setMessages] = useState<ProjectMessage[]>([]);
  const [reply, setReply] = useState('');
  const [threadSearch, setThreadSearch] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [isLoadingThreads, setIsLoadingThreads] = useState(false);
  const [isLoadingThread, setIsLoadingThread] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasLoadedThreadsRef = useRef(false);

  useEffect(() => {
    if (!hasLoadedThreadsRef.current) return;
    onUnreadCountChange?.(threads.reduce((sum, t) => sum + Number(t.unreadCount || 0), 0));
  }, [threads, onUnreadCountChange]);

  const loadThreads = useCallback(async () => {
    setIsLoadingThreads(true);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        setError('Admin session expired. Sign in again.');
        return;
      }
      const res = await fetch('/api/messages?all=true', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not load message threads.');
        return;
      }
      const loaded: MessageThreadSummary[] = Array.isArray(data?.threads) ? data.threads : [];
      hasLoadedThreadsRef.current = true;
      setThreads(loaded);
      setSelectedScopeCode((current) => {
        if (current && loaded.some((thread) => thread.scopeCode === current)) return current;
        if (initialScopeCode && loaded.some((thread) => thread.scopeCode === initialScopeCode)) {
          return initialScopeCode;
        }
        return loaded[0]?.scopeCode ?? null;
      });
    } catch {
      setError('Network error while loading threads.');
    } finally {
      setIsLoadingThreads(false);
    }
  }, [getAccessToken, initialScopeCode]);

  const loadThread = useCallback(
    async (scopeCode: string) => {
      setIsLoadingThread(true);
      setError(null);
      try {
        const token = await getAccessToken();
        if (!token) {
          setError('Admin session expired. Sign in again.');
          return;
        }
        const res = await fetch(`/api/messages?scopeCode=${encodeURIComponent(scopeCode)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          setError(data?.error || 'Could not load this thread.');
          return;
        }
        setMessages(Array.isArray(data?.messages) ? data.messages : []);

        const patchRes = await fetch('/api/messages', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ scopeCode }),
        }).catch(() => null);
        if (patchRes?.ok) {
          setThreads((prev) =>
            prev.map((thread) =>
              thread.scopeCode === scopeCode ? { ...thread, unreadCount: 0 } : thread
            )
          );
        }
      } catch {
        setError('Network error while loading the thread.');
      } finally {
        setIsLoadingThread(false);
      }
    },
    [getAccessToken]
  );

  useEffect(() => {
    void Promise.resolve().then(() => loadThreads());
  }, [loadThreads]);

  useEffect(() => {
    if (selectedScopeCode) {
      void Promise.resolve().then(() => loadThread(selectedScopeCode));
    } else {
      void Promise.resolve().then(() => setMessages([]));
    }
  }, [selectedScopeCode, loadThread]);

  const handleReply = async (event: React.FormEvent) => {
    event.preventDefault();
    const body = reply.trim();
    if (!body || !selectedScopeCode || isSending) return;

    setIsSending(true);
    try {
      const token = await getAccessToken();
      if (!token) {
        setError('Admin session expired. Sign in again.');
        return;
      }
      const res = await fetch('/api/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ scopeCode: selectedScopeCode, body }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Reply could not be sent.');
        return;
      }
      if (data?.message) {
        setMessages((prev) => [...prev, data.message as ProjectMessage]);
      }
      setReply('');
      setThreads((prev) =>
        prev.map((thread) =>
          thread.scopeCode === selectedScopeCode
            ? { ...thread, lastMessage: body, lastMessageAt: new Date().toISOString() }
            : thread
        )
      );
    } catch {
      setError('Network error while sending the reply.');
    } finally {
      setIsSending(false);
    }
  };

  const filteredThreads = useMemo(() => {
    const q = threadSearch.trim().toLowerCase();
    return threads.filter((t) => {
      if (unreadOnly && t.unreadCount === 0) return false;
      if (!q) return true;
      return [t.companyName, t.scopeCode, t.clientEmail, t.lastMessage]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [threads, threadSearch, unreadOnly]);

  const selectedThread = threads.find((thread) => thread.scopeCode === selectedScopeCode) || null;

  return (
    <div>
      <div className={styles.actionsBar}>
        <div className={styles.actionsLeft}>
          <button type="button" onClick={() => void loadThreads()} className={styles.secondaryBtn} disabled={isLoadingThreads}>
            <RefreshCw size={16} aria-hidden="true" />
            <span>{isLoadingThreads ? 'Refreshing…' : 'Refresh Inbox'}</span>
          </button>
        </div>
        {threads.length > 0 && (
          <div className={styles.filterBar}>
            <button
              type="button"
              onClick={() => setUnreadOnly((prev) => !prev)}
              className={`${styles.filterChip} ${unreadOnly ? styles.filterChipActive : ''}`}
              aria-pressed={unreadOnly}
            >
              Unread Only
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className={styles.errorMessageBanner} role="alert">
          {error}
        </div>
      )}

      {threads.length === 0 && !isLoadingThreads ? (
        <div className={styles.emptyState}>
          <Inbox size={32} style={{ marginBottom: 12 }} />
          <p>No project conversations yet. Client messages from /dashboard will appear here.</p>
        </div>
      ) : (
        <div className={styles.inboxLayout}>
          <div className={styles.inboxListColumn}>
            <label className={styles.inboxSearchWrap}>
              <Search size={14} aria-hidden="true" />
              <input
                type="search"
                className={styles.inboxSearchInput}
                value={threadSearch}
                onChange={(e) => setThreadSearch(e.target.value)}
                placeholder="Search company, code, email..."
                aria-label="Search conversations"
              />
            </label>
            <aside className={styles.inboxList} aria-label="Conversations" data-lenis-prevent>
              {filteredThreads.length === 0 ? (
                <p className={styles.inboxEmpty}>No matching conversations.</p>
              ) : (
                filteredThreads.map((thread) => (
                  <button
                    key={thread.scopeCode}
                    type="button"
                    onClick={() => setSelectedScopeCode(thread.scopeCode)}
                    className={`${styles.inboxListItem} ${thread.scopeCode === selectedScopeCode ? styles.inboxListItemActive : ''}`}
                  >
                    <div className={styles.inboxListTop}>
                      <strong>{thread.companyName || 'Unnamed client'}</strong>
                      <span className={styles.inboxListBadges}>
                        {(thread.fileCount ?? 0) > 0 && (
                          <span className={styles.inboxFileBadge}>
                            {thread.fileCount} {thread.fileCount === 1 ? 'file' : 'files'}
                          </span>
                        )}
                        {thread.unreadCount > 0 && (
                          <span className={styles.inboxUnreadBadge}>{thread.unreadCount}</span>
                        )}
                      </span>
                    </div>
                    <div className={styles.inboxListMeta}>
                      #{thread.scopeCode} · {formatTimestamp(thread.lastMessageAt || thread.lastFileAt || null)}
                    </div>
                    <p className={styles.inboxListPreview}>
                      {thread.lastMessage || ((thread.fileCount ?? 0) > 0 ? 'Files uploaded · No messages yet' : 'No messages yet')}
                    </p>
                  </button>
                ))
              )}
            </aside>
          </div>

          <section className={styles.inboxThreadPane} aria-label="Selected conversation">
            {selectedThread ? (
              <>
                <header className={styles.inboxThreadHeader}>
                  <div>
                    <h3>
                      <MessageSquare size={18} /> {selectedThread.companyName || 'Unnamed client'}
                    </h3>
                    <p>
                      #{selectedThread.scopeCode} · {selectedThread.clientEmail}
                    </p>
                  </div>
                </header>

                <div className={styles.inboxThreadScroll} data-lenis-prevent>
                  {isLoadingThread && messages.length === 0 ? (
                    <p className={styles.inboxEmpty}>Loading conversation…</p>
                  ) : messages.length === 0 ? (
                    <p className={styles.inboxEmpty}>No messages in this thread yet.</p>
                  ) : (
                    messages.map((message) => {
                      const isAdmin = message.sender_role === 'admin';
                      return (
                        <div
                          key={message.id}
                          className={`${styles.inboxMessageRow} ${isAdmin ? styles.inboxMessageRowAdmin : ''}`}
                        >
                          <div className={`${styles.inboxMessage} ${isAdmin ? styles.inboxMessageAdmin : ''}`}>
                            <div className={styles.inboxMessageMeta}>
                              <span>{isAdmin ? 'You' : message.sender_email}</span>
                              <time dateTime={message.created_at}>{formatTimestamp(message.created_at)}</time>
                            </div>
                            <p>{message.body}</p>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <ProjectFilesPanel
                  scopeCode={selectedThread.scopeCode}
                  getAccessToken={getAccessToken}
                  heading="Client Files"
                  viewerRole="admin"
                />

                <AdminBuildLogComposer
                  scopeCode={selectedThread.scopeCode}
                  getAccessToken={getAccessToken}
                />

                <form className={styles.inboxComposer} onSubmit={handleReply}>
                  <label className={styles.inboxSrOnly} htmlFor="admin-message-reply">
                    Reply to client
                  </label>
                  <textarea
                    id="admin-message-reply"
                    value={reply}
                    onChange={(event) => setReply(event.target.value)}
                    placeholder={`Reply to ${selectedThread.companyName || 'client'}…`}
                    rows={3}
                    maxLength={4000}
                  />
                  <div className={styles.inboxComposerFooter}>
                    <span>{reply.length}/4000 · client gets an email notification</span>
                    <button type="submit" disabled={isSending || reply.trim().length === 0}>
                      <Send size={15} /> {isSending ? 'Sending…' : 'Send reply'}
                    </button>
                  </div>
                </form>
              </>
            ) : (
              <p className={styles.inboxEmpty}>Select a conversation to view messages.</p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MessageSquare, RefreshCw, Send } from 'lucide-react';
import { toast } from 'sonner';
import type { ClientScope } from '@/lib/clientOrder';
import { ProjectFilesPanel } from '@/components/ProjectFiles/ProjectFilesPanel';
import { canPerformScopeAction } from '@/lib/scopePermissions';
import styles from '@/app/dashboard/dashboard.module.css';

interface ProjectMessage {
  id: string;
  scope_id: string;
  sender_role: 'client' | 'admin';
  sender_email: string;
  body: string;
  read_at: string | null;
  created_at: string;
}

interface ProjectMessagesPanelProps {
  scopes: ClientScope[];
  getAccessToken: () => Promise<string | null>;
  initialScopeCode?: string | null;
  selectedScopeCode?: string | null;
  onSelectScopeCode?: (scopeCode: string) => void;
  onThreadRead?: (scopeCode: string) => void;
}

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

export function ProjectMessagesPanel({
  scopes,
  getAccessToken,
  initialScopeCode,
  selectedScopeCode: controlledScopeCode,
  onSelectScopeCode,
  onThreadRead,
}: ProjectMessagesPanelProps) {
  const [internalScopeCode, setInternalScopeCode] = useState<string>(
    initialScopeCode || scopes[0]?.scope_code || ''
  );
  const selectedScopeCode = controlledScopeCode ?? internalScopeCode;
  const setSelectedScopeCode = (code: string) => {
    setInternalScopeCode(code);
    onSelectScopeCode?.(code);
  };
  const [messages, setMessages] = useState<ProjectMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);

  // Default to the first scope once the async scope fetch resolves (or if selected scope was deleted).
  const currentScope = scopes.find((scope) => scope.scope_code === selectedScopeCode) || scopes[0];
  const activeScopeCode = currentScope?.scope_code || '';

  const loadThread = useCallback(async (scopeCode: string, options?: { silent?: boolean }) => {
    if (!scopeCode) return;
    if (!options?.silent) setIsLoading(true);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        setError('Sign in again to view project messages.');
        return;
      }
      const res = await fetch(`/api/messages?scopeCode=${encodeURIComponent(scopeCode)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not load this conversation.');
        return;
      }
      setMessages(Array.isArray(data?.messages) ? data.messages : []);

      // Mark the other party's messages as read once the thread is visible.
      fetch('/api/messages', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ scopeCode }),
      })
        .then((patchRes) => {
          if (patchRes.ok) {
            onThreadRead?.(scopeCode);
          }
        })
        .catch(() => {});
    } catch {
      setError('Network error while loading messages.');
    } finally {
      setIsLoading(false);
    }
  }, [getAccessToken, onThreadRead]);

  useEffect(() => {
    if (activeScopeCode) {
      void Promise.resolve().then(() => loadThread(activeScopeCode));
    }
  }, [activeScopeCode, loadThread]);

  useEffect(() => {
    if (messages.length > 0) {
      threadEndRef.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [messages.length]);

  const handleSend = async (event: React.FormEvent) => {
    event.preventDefault();
    const body = draft.trim();
    if (!body || !activeScopeCode || isSending) return;

    setIsSending(true);
    try {
      const token = await getAccessToken();
      if (!token) {
        toast.error('Sign in again to send a message.');
        return;
      }
      const res = await fetch('/api/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ scopeCode: activeScopeCode, body }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(data?.error || 'Message could not be sent.');
        return;
      }
      if (data?.message) {
        setMessages((prev) => [...prev, data.message as ProjectMessage]);
      }
      setDraft('');
      toast.success('Message sent. You will get an email when Prateek replies.');
    } catch {
      toast.error('Network error while sending the message.');
    } finally {
      setIsSending(false);
    }
  };

  if (scopes.length === 0) {
    return (
      <div className={styles.messagesEmptyState}>
        <MessageSquare size={36} className={styles.emptyIcon} />
        <h4>No Active Project Yet</h4>
        <p>Messages open up as soon as you confirm a project scope.</p>
      </div>
    );
  }

  return (
    <section className={styles.messagesPanel} aria-label="Project messages">
      <div className={styles.messagesHeader}>
        <div>
          <h3 className={styles.messagesTitle}>
            <MessageSquare size={20} /> Project Messages
          </h3>
          <p className={styles.messagesSubtitle}>
            Async by default. Ask anything about scope, design, or delivery — replies arrive by email too.
          </p>
        </div>
        <div className={styles.messagesHeaderActions}>
          {scopes.length > 1 && (
            <label className={styles.scopePicker}>
              <span>Project</span>
              <select
                value={activeScopeCode}
                onChange={(event) => setSelectedScopeCode(event.target.value)}
              >
                {scopes.map((scope) => (
                  <option key={scope.id || scope.scope_code} value={scope.scope_code}>
                    {scope.company_name} ({scope.scope_code})
                  </option>
                ))}
              </select>
            </label>
          )}
          <button
            type="button"
            className={styles.refreshBtn}
            onClick={() => void loadThread(activeScopeCode, { silent: true })}
            disabled={isLoading}
          >
            <RefreshCw size={15} className={isLoading ? styles.spinning : undefined} aria-hidden="true" />
            <span>{isLoading ? 'Refreshing…' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className={styles.messagesError} role="alert">
          {error}
        </div>
      )}

      <ProjectFilesPanel
        scopeCode={activeScopeCode}
        getAccessToken={getAccessToken}
        heading="Project Attachments"
      />

      <div className={styles.messagesThread} role="log" aria-live="polite" data-lenis-prevent>
        {isLoading && messages.length === 0 ? (
          <p className={styles.messagesEmpty}>Loading conversation…</p>
        ) : messages.length === 0 ? (
          <p className={styles.messagesEmpty}>
            No messages yet. Share context, links, or questions here — no call needed.
          </p>
        ) : (
          messages.map((message) => {
            const isClient = message.sender_role === 'client';
            return (
              <div
                key={message.id}
                className={`${styles.messageBubbleRow} ${isClient ? styles.messageBubbleRowClient : styles.messageBubbleRowAdmin}`}
              >
                <div className={`${styles.messageBubble} ${isClient ? styles.messageBubbleClient : styles.messageBubbleAdmin}`}>
                  <div className={styles.messageMeta}>
                    <span>{isClient ? 'You' : 'Prateek'}</span>
                    <time dateTime={message.created_at}>{formatTimestamp(message.created_at)}</time>
                  </div>
                  <p className={styles.messageBody}>{message.body}</p>
                </div>
              </div>
            );
          })
        )}
        <div ref={threadEndRef} />
      </div>

      {canPerformScopeAction(currentScope ? (currentScope.viewer_role ?? 'owner') : null, 'send_message') ? (
        <form className={styles.messagesComposer} onSubmit={handleSend}>
          <label className={styles.messagesSrOnly} htmlFor="project-message-draft">
            Message
          </label>
          <textarea
            id="project-message-draft"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={
              currentScope
                ? `Message about ${currentScope.company_name} (${currentScope.scope_code})…`
                : 'Write your message…'
            }
            maxLength={4000}
            rows={3}
          />
          <div className={styles.messagesComposerFooter}>
            <span className={styles.messagesCharCount}>{draft.length}/4000</span>
            <button type="submit" disabled={isSending || draft.trim().length === 0}>
              <Send size={15} /> {isSending ? 'Sending…' : 'Send message'}
            </button>
          </div>
        </form>
      ) : (
        <p className={styles.messagesEmpty} role="status">
          Read-only seat ({currentScope?.viewer_role}): ask the project owner to reply or upgrade your seat to Approver.
        </p>
      )}
    </section>
  );
}

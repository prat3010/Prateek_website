'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Users, UserPlus, Trash2, X, ShieldCheck, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import Portal from '@/components/ui/Portal';
import { useLenis } from 'lenis/react';
import type { ClientScope } from '@/lib/clientOrder';
import { SCOPE_SEAT_LABELS, type CollaboratorRole } from '@/lib/scopePermissions';
import styles from '@/app/dashboard/dashboard.module.css';

interface CollaboratorRow {
  id: string;
  scope_id: string;
  email: string;
  role: CollaboratorRole;
  invited_by_email: string;
  created_at: string;
}

interface CollaboratorsModalProps {
  scope: ClientScope | null;
  isOpen: boolean;
  onClose: () => void;
  getAccessToken: () => Promise<string | null>;
}

export function CollaboratorsModal({
  scope,
  isOpen,
  onClose,
  getAccessToken,
}: CollaboratorsModalProps) {
  const [collaborators, setCollaborators] = useState<CollaboratorRow[]>([]);
  const [emailInput, setEmailInput] = useState('');
  const [roleInput, setRoleInput] = useState<CollaboratorRole>('viewer');
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const modalRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const lastActiveElementRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const lenis = useLenis();

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    lenis?.stop();
    return () => {
      document.body.style.overflow = originalOverflow;
      lenis?.start();
    };
  }, [isOpen, lenis]);

  useEffect(() => {
    if (!isOpen) return;
    lastActiveElementRef.current = document.activeElement as HTMLElement | null;
    const timer = setTimeout(() => closeBtnRef.current?.focus(), 30);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current();
        return;
      }
      if (e.key === 'Tab' && modalRef.current) {
        const focusable = modalRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', handleKeyDown);
      lastActiveElementRef.current?.focus?.();
    };
  }, [isOpen]);

  const scopeCode = scope?.scope_code ?? '';
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    if (!isOpen || !scopeCode) return;
    let cancelled = false;
    void Promise.resolve().then(async () => {
      if (cancelled) return;
      setIsLoading(true);
      setError(null);
      try {
        const token = await getAccessToken();
        if (!token) {
          if (!cancelled) setError('Sign in again to manage team access.');
          return;
        }
        const res = await fetch(
          `/api/client/collaborators?scopeCode=${encodeURIComponent(scopeCode)}`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        const data = await res.json().catch(() => null);
        if (cancelled) return;
        if (!res.ok) {
          setError(data?.error || 'Could not load team seats.');
          return;
        }
        setCollaborators(Array.isArray(data?.collaborators) ? data.collaborators : []);
      } catch {
        if (!cancelled) setError('Network error while loading team seats.');
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, scopeCode, refreshTick, getAccessToken]);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scope?.scope_code) return;
    const trimmed = emailInput.trim().toLowerCase();
    if (!trimmed) return;

    setIsSubmitting(true);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        setError('Sign in again to invite collaborators.');
        return;
      }
      const res = await fetch('/api/client/collaborators', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          scopeCode: scope.scope_code,
          email: trimmed,
          role: roleInput,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not add collaborator seat.');
        return;
      }
      setEmailInput('');
      toast.success(`Invited ${trimmed} as ${roleInput}.`);
      setRefreshTick((n) => n + 1);
    } catch {
      setError('Network error inviting collaborator.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRevoke = async (collaboratorId: string, email: string) => {
    if (!scope?.scope_code) return;
    setRemovingId(collaboratorId);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        setError('Sign in again to revoke access.');
        return;
      }
      const res = await fetch(
        `/api/client/collaborators?scopeCode=${encodeURIComponent(scope.scope_code)}&collaboratorId=${encodeURIComponent(collaboratorId)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(data?.error || 'Could not revoke collaborator seat.');
        return;
      }
      setCollaborators((prev) => prev.filter((c) => c.id !== collaboratorId));
      toast.success(`Revoked access for ${email}.`);
    } catch {
      setError('Network error revoking collaborator.');
    } finally {
      setRemovingId(null);
    }
  };

  if (!isOpen || !scope) return null;

  return (
    <Portal>
      <div className={styles.modalOverlay} onClick={onClose} role="presentation">
        <div
          ref={modalRef}
          className={styles.modalCard}
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-modal="true"
          aria-labelledby="collaborators-modal-title"
          data-lenis-prevent
        >
          <div className={styles.modalHeader}>
            <div className={styles.modalHeaderTitle}>
              <Users size={20} className={styles.modalIcon} />
              <div>
                <h3 id="collaborators-modal-title">Stakeholder &amp; Team Access</h3>
                <p className={styles.modalSubtitle}>
                  #{scope.scope_code} · {scope.company_name}
                </p>
              </div>
            </div>
            <button
              ref={closeBtnRef}
              className={styles.closeBtn}
              onClick={onClose}
              type="button"
              aria-label="Close team access modal"
            >
              <X size={20} />
            </button>
          </div>

          <div className={styles.modalContent} data-lenis-prevent>
            <p className={styles.collaboratorsIntro}>
              Grant finance, engineering, or leadership stakeholders dedicated workspace access without sharing your personal login.
            </p>

            {error && (
              <div className={styles.messagesError} role="alert" style={{ marginBottom: '0.85rem' }}>
                {error}
              </div>
            )}

            <form className={styles.collaboratorForm} onSubmit={handleInvite}>
              <label className={styles.collaboratorField}>
                <span>Teammate Email</span>
                <input
                  type="email"
                  required
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="cto@company.com"
                  className={styles.collaboratorInput}
                  disabled={isSubmitting}
                />
              </label>
              <label className={styles.collaboratorField}>
                <span>Seat Permissions</span>
                <select
                  value={roleInput}
                  onChange={(e) => setRoleInput(e.target.value as CollaboratorRole)}
                  className={styles.collaboratorSelect}
                  disabled={isSubmitting}
                >
                  {(Object.keys(SCOPE_SEAT_LABELS) as CollaboratorRole[]).map((r) => (
                    <option key={r} value={r}>
                      {SCOPE_SEAT_LABELS[r]}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="submit"
                className={styles.collaboratorInviteBtn}
                disabled={isSubmitting || !emailInput.trim()}
              >
                {isSubmitting ? (
                  <Loader2 size={14} className={styles.spinning} aria-hidden="true" />
                ) : (
                  <UserPlus size={14} aria-hidden="true" />
                )}
                <span>{isSubmitting ? 'Inviting...' : 'Invite Seat'}</span>
              </button>
            </form>

            <div className={styles.collaboratorListWrap}>
              <div className={styles.collaboratorOwnerRow}>
                <div>
                  <strong>{scope.client_email || 'Primary Account'}</strong>
                  <span className={styles.collaboratorMeta}>Primary Owner</span>
                </div>
                <span className={`${styles.statusBadge} ${styles.statusBadgeLive}`}>
                  <ShieldCheck size={12} aria-hidden="true" /> Owner
                </span>
              </div>

              {isLoading ? (
                <p className={styles.collaboratorEmpty}>Loading team seats...</p>
              ) : collaborators.length === 0 ? (
                <p className={styles.collaboratorEmpty}>
                  No additional stakeholder seats added yet.
                </p>
              ) : (
                <ul className={styles.collaboratorList}>
                  {collaborators.map((row) => (
                    <li key={row.id} className={styles.collaboratorRow}>
                      <div>
                        <strong>{row.email}</strong>
                        <span className={styles.collaboratorMeta}>
                          {SCOPE_SEAT_LABELS[row.role] || row.role}
                        </span>
                      </div>
                      <button
                        type="button"
                        className={styles.collaboratorRemoveBtn}
                        disabled={removingId === row.id}
                        onClick={() => void handleRevoke(row.id, row.email)}
                        aria-label={`Revoke access for ${row.email}`}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                        <span>{removingId === row.id ? 'Removing...' : 'Revoke'}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>
    </Portal>
  );
}

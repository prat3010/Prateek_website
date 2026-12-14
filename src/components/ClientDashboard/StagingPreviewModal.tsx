'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Monitor,
  Smartphone,
  ExternalLink,
  CreditCard,
  CheckCircle2,
  RotateCcw,
  Send,
  AlertCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import Portal from '@/components/ui/Portal';
import { useLenis } from 'lenis/react';
import type { ClientScope, QaRevisionEntity } from '@/lib/clientOrder';
import styles from '@/app/dashboard/dashboard.module.css';

interface StagingPreviewModalProps {
  scope: ClientScope | null;
  isOpen: boolean;
  onClose: () => void;
  getAccessToken?: () => Promise<string | null>;
  onPayBeta?: (scope: ClientScope) => void;
  onPayBalance?: (scope: ClientScope) => void;
}

export function StagingPreviewModal({
  scope,
  isOpen,
  onClose,
  getAccessToken,
  onPayBeta,
  onPayBalance,
}: StagingPreviewModalProps) {
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [revisions, setRevisions] = useState<QaRevisionEntity[]>([]);
  const [loadingRevisions, setLoadingRevisions] = useState(false);
  const [area, setArea] = useState('');
  const [description, setDescription] = useState('');
  const [referenceUrl, setReferenceUrl] = useState('');
  const [submittingRevision, setSubmittingRevision] = useState(false);
  const [updatingRevisionId, setUpdatingRevisionId] = useState<string | null>(null);
  const [reopenNotes, setReopenNotes] = useState<Record<string, string>>({});
  const [qaError, setQaError] = useState<string | null>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const lastActiveElementRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const lenis = useLenis();

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Prevent background scrolling while modal is open and isolate from Lenis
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

  // Focus trapping and Escape key management (WCAG 2.1 AA)
  useEffect(() => {
    if (!isOpen) return;

    lastActiveElementRef.current = document.activeElement as HTMLElement | null;
    const focusTimer = setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 50);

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
      clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      lastActiveElementRef.current?.focus?.();
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !scope?.scope_code || !getAccessToken) return;
    let active = true;

    (async () => {
      try {
        const token = await getAccessToken();
        if (!token || !active) return;
        setLoadingRevisions(true);
        setQaError(null);
        const res = await fetch(
          `/api/client/qa-revisions?scopeCode=${encodeURIComponent(scope.scope_code)}`,
          {
            headers: { Authorization: `Bearer ${token}` },
          }
        );
        const data = await res.json().catch(() => ({}));
        if (!active) return;
        if (res.ok) {
          setRevisions(Array.isArray(data.revisions) ? data.revisions : []);
        } else {
          setQaError(data.error || 'Could not load QA revisions.');
        }
      } catch {
        if (active) setQaError('Network error loading QA revisions.');
      } finally {
        if (active) setLoadingRevisions(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [isOpen, scope?.scope_code, getAccessToken]);

  if (!isOpen || !scope) return null;

  const handleSubmitRevision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!getAccessToken) return;
    const trimmedArea = area.trim();
    const trimmedDesc = description.trim();
    const trimmedRef = referenceUrl.trim();

    if (!trimmedArea || !trimmedDesc) {
      setQaError('Please enter both the affected area and a description.');
      return;
    }
    if (trimmedRef && !/^https?:\/\//i.test(trimmedRef)) {
      setQaError('Reference URL must start with https:// or http://.');
      return;
    }

    setSubmittingRevision(true);
    setQaError(null);
    try {
      const token = await getAccessToken();
      const res = await fetch('/api/client/qa-revisions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          scopeCode: scope.scope_code,
          area: trimmedArea,
          description: trimmedDesc,
          referenceUrl: trimmedRef,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.revision) {
        setRevisions((prev) => [data.revision, ...prev]);
        setArea('');
        setDescription('');
        setReferenceUrl('');
        toast.success('QA revision logged.');
      } else {
        setQaError(data.error || 'Failed to log QA revision.');
      }
    } catch {
      setQaError('Network error submitting QA revision.');
    } finally {
      setSubmittingRevision(false);
    }
  };

  const handlePatchRevision = async (
    id: string,
    status: 'verified' | 'open',
    clientNote?: string
  ) => {
    if (!getAccessToken) return;
    if (status === 'open' && !clientNote?.trim()) {
      setQaError('Please add a brief reason before reopening a fixed revision.');
      return;
    }

    setUpdatingRevisionId(id);
    setQaError(null);
    try {
      const token = await getAccessToken();
      const res = await fetch('/api/client/qa-revisions', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          id,
          status,
          ...(clientNote !== undefined ? { clientNote: clientNote.trim() } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.revision) {
        setRevisions((prev) => prev.map((rev) => (rev.id === id ? data.revision : rev)));
        if (status === 'open') {
          setReopenNotes((prev) => {
            const next = { ...prev };
            delete next[id];
            return next;
          });
          toast.success('Revision reopened and developer notified.');
        } else {
          toast.success('Fix verified!');
        }
      } else {
        setQaError(data.error || 'Failed to update QA revision.');
      }
    } catch {
      setQaError('Network error updating QA revision.');
    } finally {
      setUpdatingRevisionId(null);
    }
  };

  const isBetaPaid = Boolean(scope.beta_paid);
  const isBalancePaid = Boolean(scope.balance_paid || scope.is_fully_paid);
  const isThreePart = scope.payment_structure === '40/30/30';
  const curr = (scope.currency === 'USD' ? 'USD' : 'INR') as 'USD' | 'INR';
  const totalCost = curr === 'USD' ? Number(scope.total_cost_usd || 0) : Number(scope.total_cost_inr || 0);
  const depositAmount = Math.round(totalCost * (isThreePart ? 0.4 : 0.5));
  const betaAmount = isThreePart ? Math.round(totalCost * 0.3) : 0;
  const balanceAmount = Math.max(0, totalCost - depositAmount - betaAmount);
  const betaDisplay = curr === 'USD' ? `$${betaAmount.toLocaleString('en-US')}` : `₹${betaAmount.toLocaleString('en-IN')}`;
  const balanceDisplay = curr === 'USD' ? `$${balanceAmount.toLocaleString('en-US')}` : `₹${balanceAmount.toLocaleString('en-IN')}`;

  const stagingUrl =
    scope.deliverables?.staging_url?.trim() ||
    (typeof scope.metadata?.staging_url === 'string' ? scope.metadata.staging_url.trim() : '');

  return (
    <Portal>
      <div className={styles.modalOverlay} onClick={onClose} role="presentation">
        <div
          ref={modalRef}
          className={`${styles.modalCard} ${styles.stagingPreviewModalCard}`}
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-modal="true"
          aria-labelledby="staging-preview-modal-title"
          data-lenis-prevent
        >
          <div className={styles.modalHeader}>
            <div className={styles.modalHeaderTitle}>
              <Monitor size={20} className={styles.modalIcon} />
              <div>
                <h3 id="staging-preview-modal-title">Live Staging Environment Preview</h3>
                <p className={styles.modalSubtitle}>Scope #{scope.scope_code}</p>
              </div>
            </div>
            <button
              ref={closeBtnRef}
              className={styles.closeBtn}
              onClick={onClose}
              aria-label="Close staging preview modal"
              type="button"
            >
              <X size={20} />
            </button>
          </div>

          <div className={styles.stagingControlBar}>
            <div className={styles.stagingViewportToggles}>
              <button
                type="button"
                className={`${styles.stagingViewportBtn} ${viewport === 'desktop' ? styles.stagingViewportBtnActive : ''}`}
                onClick={() => setViewport('desktop')}
              >
                <Monitor size={15} /> Desktop
              </button>
              <button
                type="button"
                className={`${styles.stagingViewportBtn} ${viewport === 'mobile' ? styles.stagingViewportBtnActive : ''}`}
                onClick={() => setViewport('mobile')}
              >
                <Smartphone size={15} /> Mobile
              </button>
            </div>

            <div className={styles.stagingUrlBar}>
              <span className={styles.stagingUrlText}>
                {stagingUrl || 'Staging URL pending provisioning'}
              </span>
              {stagingUrl && (
                <a
                  href={stagingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.stagingExternalLink}
                >
                  <ExternalLink size={14} /> Open in New Tab
                </a>
              )}
            </div>
          </div>

          <div className={styles.stagingFrameWrapper}>
            <div
              className={`${styles.stagingFrameContainer} ${viewport === 'mobile' ? styles.stagingMobileContainer : styles.stagingDesktopContainer}`}
            >
              <div className={styles.stagingMockBrowser}>
                <div className={styles.stagingMockHeader}>
                  <div className={styles.mockDots}>
                    <span className={styles.mockDot} />
                    <span className={styles.mockDot} />
                    <span className={styles.mockDot} />
                  </div>
                  <div className={styles.mockAddressBar}>
                    {stagingUrl || 'Staging URL pending deployment'}
                  </div>
                </div>
                {stagingUrl ? (
                  <iframe
                    src={stagingUrl}
                    title={`Staging preview for ${scope.company_name}`}
                    className={styles.stagingIframe}
                  />
                ) : (
                  <div className={styles.mockContent}>
                    <div className={styles.mockWatermark}>
                      <h4>Staging Environment Pending Provisioning</h4>
                      <p>Engine: {scope.base_engine}</p>
                      <p>Sprint Stage: {(scope.delivery_stage || 'engineering').toUpperCase()}</p>
                      <p className={styles.mockHint}>
                        Once your staging preview deployment URL is provisioned and linked to your
                        Deliverables Vault, you can inspect and test it live here.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {getAccessToken && (
              <section className={styles.qaQueueSection} aria-label="Staging QA revision queue">
                <div className={styles.qaQueueHeader}>
                  <div>
                    <h4 className={styles.qaQueueHeading}>Staging QA &amp; Revision Queue</h4>
                    <p className={styles.qaQueueSubheading}>
                      Log visual or functional feedback with a link, verify completed fixes, or reopen items that still need adjustment.
                    </p>
                  </div>
                  <span className={styles.qaQueueCount}>
                    {revisions.length} {revisions.length === 1 ? 'Item' : 'Items'}
                  </span>
                </div>

                {qaError && (
                  <div className={styles.qaErrorBanner} role="alert">
                    <AlertCircle size={14} aria-hidden="true" />
                    <span>{qaError}</span>
                  </div>
                )}

                <form className={styles.qaForm} onSubmit={handleSubmitRevision}>
                  <div className={styles.qaFormRow}>
                    <input
                      type="text"
                      className={styles.qaInput}
                      value={area}
                      onChange={(e) => setArea(e.target.value)}
                      maxLength={120}
                      placeholder="Affected area (e.g. Mobile Hero, Checkout)"
                      aria-label="QA affected area"
                    />
                    <input
                      type="url"
                      className={styles.qaInput}
                      value={referenceUrl}
                      onChange={(e) => setReferenceUrl(e.target.value)}
                      maxLength={500}
                      placeholder="Reference URL (https://..., optional)"
                      aria-label="QA reference URL"
                    />
                  </div>
                  <div className={styles.qaFormSubmitRow}>
                    <textarea
                      className={styles.qaTextarea}
                      rows={2}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      maxLength={2000}
                      placeholder="Describe what needs adjusting and expected behavior..."
                      aria-label="QA revision description"
                    />
                    <button
                      type="submit"
                      className={styles.qaSubmitBtn}
                      disabled={submittingRevision}
                    >
                      <Send size={13} aria-hidden="true" />
                      <span>{submittingRevision ? 'Submitting...' : 'Log QA Item'}</span>
                    </button>
                  </div>
                </form>

                {loadingRevisions ? (
                  <p className={styles.qaEmptyNote}>Loading QA revisions...</p>
                ) : revisions.length === 0 ? (
                  <p className={styles.qaEmptyNote}>
                    No QA items logged yet. Use the form above if anything on staging needs polish.
                  </p>
                ) : (
                  <ul className={styles.qaList}>
                    {revisions.map((rev) => (
                      <li key={rev.id} className={styles.qaItemCard}>
                        <div className={styles.qaItemTop}>
                          <div className={styles.qaItemTitleGroup}>
                            <span className={styles.qaRoundBadge}>Round #{rev.round_number}</span>
                            <strong className={styles.qaItemArea}>{rev.area}</strong>
                          </div>
                          <span
                            className={`${styles.qaStatusBadge} ${
                              rev.status === 'verified'
                                ? styles.qaStatusVerified
                                : rev.status === 'fixed'
                                ? styles.qaStatusFixed
                                : rev.status === 'in_progress'
                                ? styles.qaStatusInProgress
                                : styles.qaStatusOpen
                            }`}
                          >
                            {rev.status.replace('_', ' ')}
                          </span>
                        </div>
                        <p className={styles.qaItemDesc}>{rev.description}</p>
                        {rev.reference_url && /^https?:\/\//i.test(rev.reference_url) && (
                          <a
                            href={rev.reference_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={styles.qaRefLink}
                          >
                            <ExternalLink size={12} aria-hidden="true" /> {rev.reference_url}
                          </a>
                        )}
                        {rev.admin_note && (
                          <p className={styles.qaNoteBox}>
                            <strong>Developer note:</strong> {rev.admin_note}
                          </p>
                        )}
                        {rev.client_note && (
                          <p className={styles.qaNoteBox}>
                            <strong>Client note:</strong> {rev.client_note}
                          </p>
                        )}
                        {rev.status === 'fixed' && (
                          <div className={styles.qaClientActions}>
                            <button
                              type="button"
                              className={styles.qaVerifyBtn}
                              disabled={updatingRevisionId === rev.id}
                              onClick={() => handlePatchRevision(rev.id, 'verified')}
                            >
                              <CheckCircle2 size={13} aria-hidden="true" />
                              <span>Verify Fix</span>
                            </button>
                            <div className={styles.qaReopenGroup}>
                              <input
                                type="text"
                                className={styles.qaInput}
                                value={reopenNotes[rev.id] ?? ''}
                                onChange={(e) =>
                                  setReopenNotes((prev) => ({ ...prev, [rev.id]: e.target.value }))
                                }
                                placeholder="Reason if still broken..."
                                aria-label={`Reopen reason for ${rev.area}`}
                              />
                              <button
                                type="button"
                                className={styles.qaReopenBtn}
                                disabled={updatingRevisionId === rev.id}
                                onClick={() =>
                                  handlePatchRevision(rev.id, 'open', reopenNotes[rev.id] ?? '')
                                }
                              >
                                <RotateCcw size={13} aria-hidden="true" />
                                <span>Reopen</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
          </div>

          <div className={styles.modalActions}>
            <button type="button" className={styles.cancelBtn} onClick={onClose}>
              Close Preview
            </button>
            {isThreePart && !isBetaPaid && !isBalancePaid && onPayBeta ? (
              <button
                type="button"
                className={styles.balanceCtaBtn}
                onClick={() => {
                  onClose();
                  onPayBeta(scope);
                }}
              >
                <CreditCard size={15} /> Approve Staging & Pay Beta Tranche ({betaDisplay})
              </button>
            ) : (
              !isBalancePaid &&
              onPayBalance && (
                <button
                  type="button"
                  className={styles.balanceCtaBtn}
                  onClick={() => {
                    onClose();
                    onPayBalance(scope);
                  }}
                >
                  <CreditCard size={15} /> Approve Staging & Pay Final Balance ({balanceDisplay})
                </button>
              )
            )}
          </div>
        </div>
      </div>
    </Portal>
  );
}

'use client';

import React, { useMemo, useState } from 'react';
import {
  Send,
  Sparkles,
  RefreshCw,
  Building2,
  Mail,
  ExternalLink,
  X,
  Copy,
  Check,
  CheckCircle2,
  Search,
} from 'lucide-react';
import styles from '@/app/admin/admin.module.css';

import type { Lead } from '@/app/admin/page';

type OutreachFilter = 'all' | 'with_email' | 'manual_apply';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function OutreachQueueTab(props: any) {
  const {
    handleGenerateProspects,
    loadingLeads,
    fetchLeads,
    pendingLeads,
    approvedLeads = [],
    parsePitchFormats,
    editingPitchId,
    setEditingPitchId,
    editedPitchText,
    setEditedPitchText,
    handleDispatch,
  } = props;

  const [copiedLeadId, setCopiedLeadId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [outreachFilter, setOutreachFilter] = useState<OutreachFilter>('all');

  const handleCopyPitch = async (leadId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedLeadId(leadId);
      setTimeout(() => setCopiedLeadId((prev) => (prev === leadId ? null : prev)), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const filteredPending = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (pendingLeads as Lead[]).filter((lead) => {
      if (outreachFilter === 'with_email' && !lead.email) return false;
      if (outreachFilter === 'manual_apply' && Boolean(lead.email)) return false;
      if (!q) return true;
      return [lead.lead_name, lead.company, lead.role, lead.email, lead.intent_source]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [pendingLeads, searchQuery, outreachFilter]);

  return (
    <div>
      <div className={styles.actionsBar}>
        <div className={styles.actionsLeft}>
          <button
            type="button"
            onClick={handleGenerateProspects}
            disabled={loadingLeads}
            className={styles.primaryBtn}
          >
            <Sparkles size={16} aria-hidden="true" />
            <span>{loadingLeads ? 'Prospecting Web...' : 'Run AI Prospector'}</span>
          </button>
          <button type="button" onClick={fetchLeads} className={styles.secondaryBtn}>
            <RefreshCw size={16} aria-hidden="true" />
            <span>Refresh Queue</span>
          </button>
        </div>

        {pendingLeads.length > 0 && (
          <div className={styles.filterBar}>
            <label className={styles.searchWrap}>
              <Search size={14} aria-hidden="true" />
              <input
                type="search"
                className={styles.searchInput}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by company, role, source..."
                aria-label="Filter outreach queue"
              />
            </label>
            <div className={styles.filterChips} role="group" aria-label="Filter outreach leads">
              {(
                [
                  { id: 'all', label: `All (${pendingLeads.length})` },
                  { id: 'with_email', label: 'Direct Email' },
                  { id: 'manual_apply', label: 'Manual Apply' },
                ] as const
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setOutreachFilter(chip.id)}
                  className={`${styles.filterChip} ${outreachFilter === chip.id ? styles.filterChipActive : ''}`}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {filteredPending.length === 0 ? (
        <div className={styles.emptyState}>
          <Sparkles size={40} className={styles.emptyIcon} aria-hidden="true" />
          <h3 className={styles.emptyTitle}>
            {pendingLeads.length === 0 ? 'Outreach Queue is Clear' : 'No Matching Prospects'}
          </h3>
          <p className={styles.emptySubtitle}>
            {pendingLeads.length === 0 ? (
              <>
                No pending pitches in queue. Click <strong>Run AI Prospector</strong> above to discover new leads.
              </>
            ) : (
              'Try clearing your search or switching back to All leads.'
            )}
          </p>
        </div>
      ) : (
        <div className={styles.queueGrid}>
          {filteredPending.map((lead: Lead) => {
            const formats = parsePitchFormats(lead.ai_generated_pitch);
            return (
              <div key={lead.id} className={styles.card}>
                <div>
                  <div className={styles.cardHeader}>
                    <div>
                      <h3 className={styles.leadName}>{lead.lead_name}</h3>
                      <p className={styles.leadMeta}>
                        <Building2 size={14} aria-hidden="true" /> {lead.company} • {lead.role}
                      </p>
                    </div>
                    {lead.source_url && (
                      <a
                        href={lead.source_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={styles.linkIcon}
                        aria-label={`Visit source website for ${lead.company}`}
                      >
                        <ExternalLink size={16} />
                      </a>
                    )}
                  </div>

                  <div className={styles.badgeRow}>
                    <span className={styles.emailBadge} style={{ marginBottom: 0 }}>
                      <Mail size={13} aria-hidden="true" />{' '}
                      {lead.email || 'No direct email — apply via source link'}
                    </span>
                    {lead.intent_source && (
                      <span className={styles.pillInfo}>{lead.intent_source}</span>
                    )}
                    {typeof lead.quality_score === 'number' && (
                      <span className={styles.pillSuccess}>Score {lead.quality_score}</span>
                    )}
                    {lead.compensation && (
                      <span className={styles.pillNeutral}>{lead.compensation}</span>
                    )}
                  </div>

                  <div className={styles.pitchBox}>
                    {editingPitchId === lead.id ? (
                      <textarea
                        value={editedPitchText}
                        onChange={(e) => setEditedPitchText(e.target.value)}
                        className={styles.pitchTextarea}
                        aria-label="Edit pitch message text"
                        rows={6}
                      />
                    ) : (
                      <>
                        <p className={styles.pitchText}>
                          {formats.email || lead.ai_generated_pitch}
                        </p>
                        {formats.linkedin && (
                          <div className={styles.linkedinNoteBox}>
                            <p className={styles.linkedinNoteLabel}>
                              LinkedIn Note ({formats.linkedin.length}/300):
                            </p>
                            <p className={styles.linkedinNoteText}>{formats.linkedin}</p>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>

                <div className={styles.cardFooter}>
                  {editingPitchId === lead.id ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setEditingPitchId(null)}
                        className={styles.editBtn}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDispatch(lead.id, 'approve')}
                        className={styles.approveBtn}
                      >
                        <Send size={14} aria-hidden="true" />{' '}
                        {lead.email ? 'Save & Dispatch Email' : 'Save & Approve for Manual Apply'}
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPitchId(lead.id);
                          setEditedPitchText(formats.email || lead.ai_generated_pitch);
                        }}
                        className={styles.editBtn}
                      >
                        Edit Pitch
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDispatch(lead.id, 'reject')}
                        className={styles.rejectBtn}
                      >
                        <X size={14} aria-hidden="true" /> Dismiss
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDispatch(lead.id, 'approve')}
                        className={styles.approveBtn}
                      >
                        <Send size={14} aria-hidden="true" />{' '}
                        {lead.email ? '1-Click Approve & Send' : 'Approve for Manual Apply'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {approvedLeads.length > 0 && (
        <div className={styles.approvedSection}>
          <h3 className={styles.subSectionHeading}>
            <CheckCircle2 size={16} aria-hidden="true" />
            <span>Approved — Ready for Manual Apply ({approvedLeads.length})</span>
          </h3>
          <div className={styles.queueGrid}>
            {approvedLeads.map((lead: Lead) => {
              const formats = parsePitchFormats(lead.ai_generated_pitch);
              const pitchBody = formats.email || lead.ai_generated_pitch;
              return (
                <div key={lead.id} className={styles.card}>
                  <div>
                    <div className={styles.cardHeader}>
                      <div>
                        <h3 className={styles.leadName}>{lead.lead_name}</h3>
                        <p className={styles.leadMeta}>
                          <Building2 size={14} aria-hidden="true" /> {lead.company} • {lead.role}
                        </p>
                      </div>
                      {lead.source_url && (
                        <a
                          href={lead.source_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={styles.linkIcon}
                          aria-label={`Open application link for ${lead.company}`}
                        >
                          <ExternalLink size={16} />
                        </a>
                      )}
                    </div>
                    <div className={styles.pitchBox}>
                      <p className={styles.pitchText}>{pitchBody}</p>
                    </div>
                  </div>
                  <div className={styles.cardFooter}>
                    <button
                      type="button"
                      onClick={() => handleCopyPitch(lead.id, pitchBody)}
                      className={styles.editBtn}
                    >
                      {copiedLeadId === lead.id ? (
                        <Check size={14} aria-hidden="true" />
                      ) : (
                        <Copy size={14} aria-hidden="true" />
                      )}
                      {copiedLeadId === lead.id ? ' Copied' : ' Copy Pitch'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDispatch(lead.id, 'reject')}
                      className={styles.rejectBtn}
                    >
                      <X size={14} aria-hidden="true" /> Dismiss
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDispatch(lead.id, 'mark_sent')}
                      className={styles.approveBtn}
                    >
                      <CheckCircle2 size={14} aria-hidden="true" /> Mark Applied
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

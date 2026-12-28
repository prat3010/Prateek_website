'use client';

import React, { useMemo, useState } from 'react';
import {
  RefreshCw,
  MessageSquare,
  Bot,
  Search,
} from 'lucide-react';
import styles from '@/app/admin/admin.module.css';
import { stripEmojis } from '@/lib/text';

import type { AdminScopingTraceRecord, IntakeLeadRecord } from '@/app/admin/page';

type LeadFilter = 'all' | 'fde' | 'quick' | 'has_chat' | 'submitted' | 'draft';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function IntakeLeadsTab(props: any) {
  const {
    fetchIntakeLeads,
    loadingIntakeLeads,
    intakeLeads,
    scopingTraces,
    setSelectedLeadForDrawer,
    setLeadPitchDraft,
    handleConvertLeadToScope,
  } = props;

  const [searchQuery, setSearchQuery] = useState('');
  const [leadFilter, setLeadFilter] = useState<LeadFilter>('all');
  const [expandedTraceIds, setExpandedTraceIds] = useState<Record<string, boolean>>({});

  const filteredLeads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (intakeLeads as IntakeLeadRecord[]).filter((lead) => {
      const hasTranscript =
        Array.isArray(lead.chat_transcript) && lead.chat_transcript.length > 0;
      const isSubmitted = lead.status === 'submitted' || lead.status === 'confirmed';

      const isFdeLead = lead.discovery?.mode === 'fde' || lead.base_engine_id === 'ai_strategy_audit';
      const isQuickLead = lead.base_engine_id === 'quick_service';
      if (leadFilter === 'fde' && !isFdeLead) return false;
      if (leadFilter === 'quick' && !isQuickLead) return false;
      if (leadFilter === 'has_chat' && !hasTranscript) return false;
      if (leadFilter === 'submitted' && !isSubmitted) return false;
      if (leadFilter === 'draft' && isSubmitted) return false;

      if (!q) return true;
      return [
        lead.company_name,
        lead.contact_email,
        lead.scope_code,
        lead.base_engine_title,
        lead.project_goal,
        lead.target_audience,
        lead.discovery?.problem_statement,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [intakeLeads, searchQuery, leadFilter]);

  return (
    <div>
      <div className={styles.actionsBar}>
        <div className={styles.actionsLeft}>
          <button
            type="button"
            onClick={fetchIntakeLeads}
            disabled={loadingIntakeLeads}
            className={styles.secondaryBtn}
          >
            <RefreshCw size={16} aria-hidden="true" />
            <span>{loadingIntakeLeads ? 'Refreshing...' : 'Refresh Leads & Chats'}</span>
          </button>
        </div>

        {intakeLeads.length > 0 && (
          <div className={styles.filterBar}>
            <label className={styles.searchWrap}>
              <Search size={14} aria-hidden="true" />
              <input
                type="search"
                className={styles.searchInput}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search company, email, scope code..."
                aria-label="Search scoping leads"
              />
            </label>
            <div className={styles.filterChips} role="group" aria-label="Filter scoping leads">
              {(
                [
                  { id: 'all', label: `All (${intakeLeads.length})` },
                  { id: 'fde', label: 'FDE' },
                  { id: 'quick', label: 'Quick Service' },
                  { id: 'has_chat', label: 'With AI Chat' },
                  { id: 'submitted', label: 'Submitted' },
                  { id: 'draft', label: 'Drafts' },
                ] as const
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setLeadFilter(chip.id)}
                  className={`${styles.filterChip} ${leadFilter === chip.id ? styles.filterChipActive : ''}`}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {filteredLeads.length === 0 ? (
        <div className={styles.emptyState}>
          <MessageSquare size={48} className={styles.emptyIcon} aria-hidden="true" />
          <h3 className={styles.emptyTitle}>
            {intakeLeads.length === 0 ? 'No Scoping Leads Captured Yet' : 'No Matching Scoping Leads'}
          </h3>
          <p className={styles.emptySubtitle}>
            {intakeLeads.length === 0
              ? 'Drafts, estimates, and AI copilot conversations started by prospective clients in /scoping will automatically appear here.'
              : 'Try clearing the search query or switching back to All leads.'}
          </p>
        </div>
      ) : (
        <div className={styles.cardListStack}>
          {filteredLeads.map((lead: IntakeLeadRecord) => {
            const hasTranscript =
              Array.isArray(lead.chat_transcript) && lead.chat_transcript.length > 0;
            const isSubmitted = lead.status === 'submitted' || lead.status === 'confirmed';
            const isFdeLead = lead.discovery?.mode === 'fde' || lead.base_engine_id === 'ai_strategy_audit';
            const isQuickLead = lead.base_engine_id === 'quick_service';
            const featureCount = (lead.selected_features || []).length;

            return (
              <div
                key={lead.id || lead.scope_code}
                className={`${styles.clientCard} ${isSubmitted ? styles.tierBorderPro : styles.tierBorderStarter}`}
              >
                <div className={styles.cardHeader}>
                  <div>
                    <div className={styles.cardTitleRow}>
                      <span className={styles.cardTitleText}>
                        {lead.company_name || 'Anonymous Prospect'}
                      </span>
                      <span
                        className={isSubmitted ? styles.pillSuccess : styles.pillInfo}
                        style={{ textTransform: 'uppercase' }}
                      >
                        {lead.status}
                      </span>
                      <span className={styles.monoValue}>
                        Code: {lead.scope_code}
                      </span>
                      {isFdeLead && (
                        <span className={styles.pillInfo}>FDE</span>
                      )}
                      {isQuickLead && (
                        <span className={styles.pillInfo}>Quick Sprint</span>
                      )}
                      {lead.promo_code ? (
                        <span className={styles.pillSuccess}>Promo: {lead.promo_code}</span>
                      ) : null}
                      {lead.visitor_country && lead.visitor_country !== 'Unknown' && (
                        <span className={styles.pillNeutral}>{lead.visitor_country}</span>
                      )}
                      {lead.model_used ? (
                        <span className={styles.pillNeutral}>{lead.model_used}</span>
                      ) : null}
                      {lead.is_fallback ? (
                        <span className={styles.pillInfo}>Fallback</span>
                      ) : null}
                      {lead.latency_ms ? (
                        <span className={styles.pillNeutral}>{lead.latency_ms}ms</span>
                      ) : null}
                    </div>
                    <div className={styles.cardSubMeta}>
                      Email:{' '}
                      {lead.contact_email?.toLowerCase().endsWith('@unauthenticated.client') ? (
                        <span className={styles.statusTextDraft}>Unauthenticated Prospect</span>
                      ) : (
                        <strong>{lead.contact_email}</strong>
                      )}
                      {lead.contact_phone && <span> • Phone: {lead.contact_phone}</span>}
                      <span>
                        {' '}
                        • Captured:{' '}
                        {lead.created_at ? new Date(lead.created_at).toLocaleString() : 'Unknown'}
                      </span>
                    </div>
                  </div>

                  <div className={styles.leadHeaderRight}>
                    {hasTranscript ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedLeadForDrawer(lead);
                          setLeadPitchDraft(null);
                        }}
                        className={styles.leadChatBadge}
                      >
                        <Bot size={13} aria-hidden="true" />
                        <span>View Copilot Chat ({lead.chat_transcript?.length} msgs)</span>
                      </button>
                    ) : lead.chat_session_id ? (
                      <span className={styles.leadSessionMeta}>
                        Session: {lead.chat_session_id.slice(0, 8)}...
                      </span>
                    ) : (
                      <span className={styles.leadSessionMeta}>No Chat History</span>
                    )}
                  </div>
                </div>

                <div className={styles.metricsGrid}>
                  <div className={styles.metricBox}>
                    <span className={styles.metricLabel}>BASE ARCHITECTURE</span>
                    <strong>{lead.base_engine_title || lead.base_engine_id}</strong>
                  </div>
                  <div className={styles.metricBox}>
                    <span className={styles.metricLabel}>ESTIMATED TOTAL</span>
                    <strong>
                      ₹{Number(lead.total_cost_inr || 0).toLocaleString()} / $
                      {Number(lead.total_cost_usd || 0).toLocaleString()}
                    </strong>
                  </div>
                  <div className={styles.metricBox}>
                    <span className={styles.metricLabel}>
                      {isQuickLead ? 'QUICK SERVICES' : isFdeLead ? 'ENGAGEMENT' : 'ACTIVE FEATURES'}
                    </span>
                    <span>
                      {isFdeLead
                        ? '48-Hr Diagnosis'
                        : isQuickLead
                          ? `${featureCount} sprint item(s)`
                          : `${featureCount} module(s) selected`}
                    </span>
                  </div>
                  <div className={styles.metricBox}>
                    <span className={styles.metricLabel}>TIMELINE &amp; CARE</span>
                    <span>
                      {lead.timeline || 'Standard'} • {lead.maintenance_plan || 'No Care'}
                    </span>
                  </div>
                </div>

                {lead.discovery?.mode === 'fde' && lead.discovery.problem_statement && (
                  <div className={styles.projectGoalBox}>
                    <strong>Problem Brief:</strong>{' '}
                    {lead.discovery.problem_statement.slice(0, 240)}
                    {lead.discovery.problem_statement.length > 240 ? '…' : ''}
                    {lead.discovery.evidence_links && lead.discovery.evidence_links.length > 0 && (
                      <span className={styles.pillNeutral} style={{ marginLeft: '0.5rem' }}>
                        {lead.discovery.evidence_links.length} link(s)
                      </span>
                    )}
                  </div>
                )}

                {lead.project_goal && (
                  <div className={styles.projectGoalBox}>
                    <strong>Project Goal:</strong> {stripEmojis(lead.project_goal)}
                  </div>
                )}

                {handleConvertLeadToScope && lead.status !== 'converted' && (
                  <div style={{ marginTop: '0.6rem', display: 'flex', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className={styles.approveBtn}
                      onClick={() => handleConvertLeadToScope(lead)}
                    >
                      Convert to Scope
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* AI Scoping Telemetry Traces (Observability for unattached / active copilot chats) */}
      {scopingTraces && scopingTraces.length > 0 && (
        <div className={styles.tracesSection}>
          <h4 className={styles.subSectionHeading}>
            <Bot size={18} className={styles.statusTextInfo} aria-hidden="true" />
            <span>Recent AI Scoping Telemetry Traces ({scopingTraces.length})</span>
          </h4>
          <div className={styles.tracesList}>
            {scopingTraces.slice(0, 15).map((tr: AdminScopingTraceRecord) => {
              const cleanResponse = tr.assistant_response ? stripEmojis(tr.assistant_response) : '';
              const isExpanded = Boolean(expandedTraceIds[tr.id]);
              const isLong = cleanResponse.length > 200;

              return (
                <div key={tr.id} className={styles.traceCard}>
                  <div className={styles.traceHeader}>
                    <div className={styles.traceMetaGroup}>
                      <span className={styles.traceAuthor}>
                        {tr.user_email ? tr.user_email : `Session: ${tr.session_id.slice(0, 12)}...`}
                      </span>
                      {tr.scope_code && (
                        <span className={styles.ledgerInvoiceCode}>[{tr.scope_code}]</span>
                      )}
                      {tr.visitor_country && (
                        <span className={styles.traceMetaText}>{tr.visitor_country}</span>
                      )}
                      {tr.model_used && <span className={styles.pillInfo}>{tr.model_used}</span>}
                      {tr.is_fallback ? <span className={styles.pillNeutral}>Fallback</span> : null}
                      {tr.latency_ms ? (
                        <span className={styles.traceMetaText}>{tr.latency_ms}ms</span>
                      ) : null}
                    </div>
                    <span className={styles.traceMetaText}>
                      {new Date(tr.created_at).toLocaleString()}
                    </span>
                  </div>
                  <div className={styles.traceQueryText}>
                    <strong className={styles.statusTextInfo}>User:</strong> {tr.user_query}
                  </div>
                  {cleanResponse && (
                    <div className={styles.traceResponseText}>
                      <strong className={styles.statusTextSuccess}>Copilot:</strong>{' '}
                      {isExpanded || !isLong ? cleanResponse : `${cleanResponse.slice(0, 200)}...`}
                      {isLong && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedTraceIds((prev) => ({ ...prev, [tr.id]: !isExpanded }))
                          }
                          className={styles.filterChip}
                          style={{ marginLeft: '8px', padding: '2px 8px', fontSize: '11px' }}
                        >
                          {isExpanded ? 'Show less' : 'Show full'}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

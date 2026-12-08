'use client';

import React from 'react';
import {
  RefreshCw,
  MessageSquare,
  Bot,
} from 'lucide-react';
import styles from '@/app/admin/admin.module.css';
import { stripEmojis } from '@/lib/text';


import type { AdminScopingTraceRecord, IntakeLeadRecord } from '@/app/admin/page';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function IntakeLeadsTab(props: any) {
  const {
    fetchIntakeLeads,
    loadingIntakeLeads,
    intakeLeads,
    scopingTraces,
    setSelectedLeadForDrawer,
    setLeadPitchDraft,
  } = props;
  return (
          <div>
            <div className={styles.actionsBar}>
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

            {intakeLeads.length === 0 ? (
              <div className={styles.emptyState}>
                <MessageSquare size={48} className={styles.emptyIcon} aria-hidden="true" />
                <h3 className={styles.emptyTitle}>No Scoping Leads Captured Yet</h3>
                <p className={styles.emptySubtitle}>
                  Drafts, estimates, and AI copilot conversations started by prospective clients in /scoping will automatically appear here.
                </p>
              </div>
            ) : (
              <div className={styles.cardListStack}>
                {intakeLeads.map((lead: IntakeLeadRecord) => {
                  const hasTranscript = Array.isArray(lead.chat_transcript) && lead.chat_transcript.length > 0;
                  const isSubmitted = lead.status === 'submitted' || lead.status === 'confirmed';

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
                            <span className={styles.cardSubMeta} style={{ marginTop: 0, fontFamily: 'var(--font-code, monospace)' }}>
                              Code: {lead.scope_code}
                            </span>
                            {lead.promo_code ? (
                              <span className={styles.pillSuccess}>Promo: {lead.promo_code}</span>
                            ) : null}
                            {lead.visitor_country && lead.visitor_country !== 'Unknown' && (
                              <span className={styles.pillNeutral}>{lead.visitor_country}</span>
                            )}
                            {lead.model_used && (
                              <span className={styles.pillNeutral}>{lead.model_used}</span>
                            )}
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
                            <span> • Captured: {lead.created_at ? new Date(lead.created_at).toLocaleString() : 'Unknown'}</span>
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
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
                            <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
                              Session: {lead.chat_session_id.slice(0, 8)}...
                            </span>
                          ) : (
                            <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', opacity: 0.7 }}>
                              No Chat History
                            </span>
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
                          <strong>₹{Number(lead.total_cost_inr || 0).toLocaleString()} / ${Number(lead.total_cost_usd || 0).toLocaleString()}</strong>
                        </div>
                        <div className={styles.metricBox}>
                          <span className={styles.metricLabel}>ACTIVE FEATURES</span>
                          <span>{(lead.selected_features || []).length} module(s) selected</span>
                        </div>
                        <div className={styles.metricBox}>
                          <span className={styles.metricLabel}>TIMELINE &amp; CARE</span>
                          <span>{lead.timeline || 'Standard'} • {lead.maintenance_plan || 'No Care'}</span>
                        </div>
                      </div>

                      {lead.project_goal && (
                        <div className={styles.metricBox} style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
                          <strong style={{ color: 'var(--color-text)' }}>Project Goal:</strong> {stripEmojis(lead.project_goal)}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* AI Scoping Telemetry Traces (Observability for unattached / active copilot chats) */}
            {scopingTraces && scopingTraces.length > 0 && (
              <div style={{ marginTop: '2.5rem' }}>
                <h4 style={{ color: 'var(--color-text)', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '1.05rem', marginBottom: '0.85rem' }}>
                  <Bot size={18} className={styles.statusTextInfo} aria-hidden="true" />
                  <span>Recent AI Scoping Telemetry Traces ({scopingTraces.length})</span>
                </h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {scopingTraces.slice(0, 15).map((tr: AdminScopingTraceRecord) => (
                    <div key={tr.id} className={styles.traceCard}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', flexWrap: 'wrap', gap: '6px' }}>
                        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 700, color: 'var(--color-text)' }}>
                            {tr.user_email ? tr.user_email : `Session: ${tr.session_id.slice(0, 12)}...`}
                          </span>
                          {tr.scope_code && (
                            <span className={styles.ledgerInvoiceCode}>[{tr.scope_code}]</span>
                          )}
                          {tr.visitor_country && (
                            <span style={{ color: 'var(--color-text-muted)' }}>{tr.visitor_country}</span>
                          )}
                          {tr.model_used && (
                            <span className={styles.pillInfo}>{tr.model_used}</span>
                          )}
                          {tr.latency_ms ? (
                            <span style={{ color: 'var(--color-text-muted)', fontSize: '0.72rem' }}>{tr.latency_ms}ms</span>
                          ) : null}
                        </div>
                        <span style={{ color: 'var(--color-text-muted)', fontSize: '0.72rem' }}>
                          {new Date(tr.created_at).toLocaleString()}
                        </span>
                      </div>
                      <div className={styles.traceQueryText}>
                        <strong className={styles.statusTextInfo}>User:</strong> {tr.user_query}
                      </div>
                      {tr.assistant_response && (
                        <div className={styles.traceResponseText}>
                          <strong className={styles.statusTextSuccess}>Copilot:</strong> {stripEmojis(tr.assistant_response).slice(0, 200)}...
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
  );
}

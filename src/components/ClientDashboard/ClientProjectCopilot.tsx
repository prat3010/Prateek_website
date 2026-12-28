'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Bot, Send, Sparkles, X, FileText, CheckCircle2, RefreshCw } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useLenis } from 'lenis/react';
import Portal from '@/components/ui/Portal';
import { stripEmojis } from '@/lib/text';
import type { ClientScope } from '@/lib/clientOrder';
import styles from './ClientProjectCopilot.module.css';

interface Citation {
  id: string;
  label: string;
  type: 'sow' | 'milestone' | 'change_order' | 'sla';
}

interface CopilotMessage {
  sender: 'user' | 'copilot';
  text: string;
  citations?: Citation[];
  scopeCode?: string;
  deliveryStage?: string;
  isFallback?: boolean;
  retryQuery?: string;
}

const DEFAULT_SUGGESTED_PROMPTS = [
  'What features are in my scope?',
  'What is the current milestone status?',
  'What is the total cost & payment structure?',
  'Explain our warranty & support SLA',
];

const DIAGNOSTIC_SUGGESTED_PROMPTS = [
  'What is included in my 48-Hour Problem Diagnosis?',
  'What happens after the diagnosis brief is reviewed?',
  'What is the diagnosis fee & payment status?',
  'How do I share links or workflow recordings?',
];

const QUICK_SUGGESTED_PROMPTS = [
  'Which Quick Service items are included?',
  'What is the turnaround timeline for this sprint?',
  'What is the total cost & payment status?',
  'How do we verify the fixes after delivery?',
];

interface ClientProjectCopilotProps {
  scopes?: ClientScope[];
}

export default function ClientProjectCopilot({ scopes = [] }: ClientProjectCopilotProps) {
  const { getAccessToken } = useAuth();
  const lenis = useLenis();
  const [isOpen, setIsOpen] = useState(false);
  const [selectedScopeCode, setSelectedScopeCode] = useState<string>(() => scopes[0]?.scope_code || '');
  const [sessionIdByScope, setSessionIdByScope] = useState<Record<string, string>>({});
  const [inputQuery, setInputQuery] = useState('');
  const [loading, setLoading] = useState(false);

  const activeScopeCode = useMemo(() => {
    if (!scopes || scopes.length === 0) return '';
    if (selectedScopeCode && scopes.some((s) => s.scope_code === selectedScopeCode)) {
      return selectedScopeCode;
    }
    return scopes[0].scope_code;
  }, [scopes, selectedScopeCode]);

  const activeScope = useMemo(
    () => scopes.find((s) => s.scope_code === activeScopeCode) || scopes[0],
    [scopes, activeScopeCode]
  );

  const suggestedPrompts = useMemo(() => {
    if (!activeScope) return DEFAULT_SUGGESTED_PROMPTS;
    const isDiag =
      activeScope.payment_structure === '100%' ||
      activeScope.discovery?.mode === 'fde' ||
      String(activeScope.base_engine || '').toLowerCase().includes('diagnosis');
    if (isDiag) return DIAGNOSTIC_SUGGESTED_PROMPTS;
    const isQuick =
      String(activeScope.base_engine || '').toLowerCase().includes('quick service') ||
      activeScope.metadata?.engineId === 'quick_service' ||
      (Array.isArray(activeScope.metadata?.quickServiceIds) && activeScope.metadata.quickServiceIds.length > 0);
    if (isQuick) return QUICK_SUGGESTED_PROMPTS;
    return DEFAULT_SUGGESTED_PROMPTS;
  }, [activeScope]);
  const [messages, setMessages] = useState<CopilotMessage[]>([
    {
      sender: 'copilot',
      text: 'Hi! I am your Project Copilot, connected to your active project scope, SOW contract baseline, and milestone delivery stream. Ask me anything about your project deliverables, timeline, or SLAs!',
    },
  ]);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const modalRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    if (typeof messagesEndRef.current?.scrollIntoView === 'function') {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  };

  useEffect(() => {
    if (isOpen) {
      scrollToBottom();
    }
  }, [messages, isOpen, loading]);

  useEffect(() => {
    if (!isOpen) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    lenis?.stop();

    const focusables = modalRef.current?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    );
    focusables?.[0]?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setIsOpen(false);
      }

      if (e.key === 'Tab' && modalRef.current) {
        const els = modalRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (!els.length) return;
        const first = els[0];
        const last = els[els.length - 1];

        if (e.shiftKey) {
          if (document.activeElement === first) {
            e.preventDefault();
            last?.focus();
          }
        } else {
          if (document.activeElement === last) {
            e.preventDefault();
            first?.focus();
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      lenis?.start();
      window.removeEventListener('keydown', handleKeyDown);
      previouslyFocused?.focus();
    };
  }, [isOpen, lenis]);

  const handleSend = async (customQuery?: string) => {
    const query = (customQuery || inputQuery).trim();
    if (!query || loading) return;

    setMessages((prev) => [...prev, { sender: 'user', text: query }]);
    if (!customQuery) {
      setInputQuery('');
    }
    setLoading(true);

    try {
      const token = await getAccessToken();
      const existingSessionId = activeScopeCode ? sessionIdByScope[activeScopeCode] : undefined;
      const res = await fetch('/api/client/copilot', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          query,
          ...(activeScopeCode ? { scopeCode: activeScopeCode } : {}),
          ...(existingSessionId ? { sessionId: existingSessionId } : {}),
        }),
      });

      const data = await res.json();
      if (res.ok && data.answer) {
        if (activeScopeCode && typeof data.session_id === 'string' && data.session_id.trim()) {
          setSessionIdByScope((prev) => ({ ...prev, [activeScopeCode]: data.session_id.trim() }));
        }
        setMessages((prev) => [
          ...prev,
          {
            sender: 'copilot',
            text: stripEmojis(data.answer),
            citations: data.citations || [],
            scopeCode: data.scope_code,
            deliveryStage: data.delivery_stage,
            isFallback: Boolean(data.is_fallback),
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            sender: 'copilot',
            text: data.error || 'Could not retrieve project context. Please try again.',
            retryQuery: data.retryable !== false ? query : undefined,
          },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          sender: 'copilot',
          text: 'Network error contacting Project Copilot. Please check your connection.',
          retryQuery: query,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {/* Floating Trigger Button */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          aria-label="Open Client Project Copilot"
          className={styles.toggleButton}
        >
          <Sparkles size={17} />
          <span>Project Copilot</span>
          <span className={styles.pulseDot} />
        </button>
      )}

      {/* Copilot Modal escaped via Portal */}
      {isOpen && (
        <Portal>
          <div className={styles.backdropOverlay} onClick={() => setIsOpen(false)}>
            <div
              ref={modalRef}
              role="dialog"
              aria-modal="true"
              aria-label="Client Project Copilot"
              className={styles.copilotDialog}
              data-lenis-prevent
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className={styles.copilotHeader}>
                <div className={styles.headerTitleGroup}>
                  <div className={styles.botIconWrapper}>
                    <Bot size={18} className={styles.botIcon} />
                  </div>
                  <div>
                    <div className={styles.headerTitle}>Client Project Copilot</div>
                    <div className={styles.headerSubtitle}>Grounded in SOW Contract & Sprint Feeds</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label="Close Project Copilot"
                  className={styles.closeButton}
                >
                  <X size={18} />
                </button>
              </div>

              {scopes.length > 1 && (
                <div className={styles.scopeSelectorBar}>
                  <label htmlFor="copilot-scope-select" className={styles.scopeSelectorLabel}>
                    Scope:
                  </label>
                  <select
                    id="copilot-scope-select"
                    value={activeScopeCode}
                    onChange={(e) => setSelectedScopeCode(e.target.value)}
                    className={styles.scopeSelect}
                  >
                    {scopes.map((s) => (
                      <option key={s.scope_code} value={s.scope_code}>
                        {s.company_name ? `${s.company_name} (#${s.scope_code})` : `#${s.scope_code}`}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Messages Container */}
              <div className={styles.messagesList} data-lenis-prevent>
                {messages.map((m, idx) => (
                  <div
                    key={idx}
                    className={m.sender === 'user' ? styles.userMessageWrapper : styles.copilotMessageWrapper}
                  >
                    {m.sender === 'copilot' && (
                      <div className={styles.avatarMini}>
                        <Bot size={14} />
                      </div>
                    )}
                    <div className={m.sender === 'user' ? styles.userMessage : styles.copilotMessage}>
                      <div className={styles.messageText}>{m.text}</div>

                      {m.sender === 'copilot' && m.isFallback && (
                        <div
                          style={{
                            marginTop: '0.4rem',
                            fontSize: '0.72rem',
                            opacity: 0.78,
                          }}
                        >
                          Summary generated from your saved scope while live RAG indexing is pending.
                        </div>
                      )}

                      {m.sender === 'copilot' && m.retryQuery && (
                        <button
                          type="button"
                          onClick={() => handleSend(m.retryQuery)}
                          disabled={loading}
                          className={styles.suggestionChip}
                          style={{ marginTop: '0.5rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                        >
                          <RefreshCw size={12} aria-hidden="true" />
                          <span>Retry</span>
                        </button>
                      )}

                      {/* Grounded Citation Badges */}
                      {m.citations && m.citations.length > 0 && (
                        <div className={styles.citationContainer}>
                          <span className={styles.citationHeading}>Sources & Contracts:</span>
                          <div className={styles.citationGrid}>
                            {m.citations.map((c) => (
                              <span key={c.id} className={styles.citationBadge}>
                                {c.type === 'sow' && <FileText size={11} />}
                                {c.type === 'change_order' && <RefreshCw size={11} />}
                                {c.type === 'milestone' && <CheckCircle2 size={11} />}
                                {c.label}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                ))}

                {loading && (
                  <div className={styles.copilotMessageWrapper}>
                    <div className={styles.avatarMini}>
                      <Bot size={14} />
                    </div>
                    <div className={styles.loadingMessage}>
                      <span className={styles.loadingSpinner} />
                      <span>Copilot synthesizing grounded contract & sprint context...</span>
                    </div>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Prompt Suggestions */}
              {messages.length <= 2 && (
                <div className={styles.suggestionsArea}>
                  <div className={styles.suggestionsLabel}>Suggested Questions:</div>
                  <div className={styles.suggestionsList}>
                    {suggestedPrompts.map((prompt, idx) => (
                      <button
                        key={idx}
                        type="button"
                        className={styles.suggestionChip}
                        onClick={() => handleSend(prompt)}
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Input Area */}
              <div className={styles.inputArea}>
                <input
                  type="text"
                  value={inputQuery}
                  onChange={(e) => setInputQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                  placeholder="Ask about deliverables, SLAs, sprint status..."
                  aria-label="Ask Project Copilot about deliverables, SLAs, sprint status..."
                  className={styles.textInput}
                />
                <button
                  type="button"
                  onClick={() => handleSend()}
                  disabled={loading || !inputQuery.trim()}
                  aria-label="Send message to Project Copilot"
                  className={styles.sendButton}
                >
                  <Send size={15} />
                </button>
              </div>
            </div>
          </div>
        </Portal>
      )}
    </>
  );
}

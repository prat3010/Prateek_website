'use client';

import React, { useState, useRef, useEffect } from 'react';
import {
  Bot,
  Send,
  Zap,
  CheckCircle2,
  ArrowRight,
  RotateCcw,
  Loader2,
  FileUp,
  FileDown,
  X,
  Sparkles,
  Shield,
  TrendingDown,
  Clock,
  Lightbulb,
  Puzzle,
  Gamepad2,
  Mic,
  Building2,
  Rocket,
  User,
  Map as MapIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import NumberFlow from '@number-flow/react';
import { useAuth } from '@/context/AuthContext';
import type { ParseIntentResponse } from '@/lib/rag-client';
import { calcQuote, formatPricePair, type Currency } from '@/lib/pricing';
import { stripEmojis } from '@/lib/text';
import type {
  BaseEngineItem,
  FeatureItem,
  BrandAssetOption,
  MaintenancePlanOption,
  ResumeData,
} from '@/data/resume';
import defaultResume from '@/data/resume.json';
import { generateExecutiveBriefPDF, type QuestionnaireData } from '@/utils/pdfGenerator';
import questionnaireDefaults from '@/data/intakeQuestionnaireDefaults.json';
import { RfpUploaderModal } from './RfpUploaderModal';
import styles from './InlineScopingChatCard.module.css';

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp?: string;
  parsedBlueprint?: ParsedBlueprint | null;
}

export interface PhasedBreakdown {
  phase1: {
    title: string;
    featureIds: string[];
    suggestedTimeline: string;
    totalINR: number;
    totalUSD: number;
    deliverablesSummary: string;
  };
  phase2: {
    title: string;
    featureIds: string[];
    suggestedTimeline: string;
    totalINR: number;
    totalUSD: number;
    deliverablesSummary: string;
  };
}

export interface ParsedBlueprint {
  engagementMode?: 'full' | 'quick' | 'diagnostic';
  archetypeId: string;
  baseEngineId: string;
  featureIds: string[];
  quickServiceIds?: string[];
  brandAssetId?: string;
  maintenancePlanId?: string;
  targetAudience?: string;
  suggestedTimeline?: string;
  title: string;
  totalINR: number;
  totalUSD: number;
  phasedBreakdown?: PhasedBreakdown;
  unrecognizedRequirements?: string[];
}

export interface CurrentScopeContext {
  currentStep: number;
  engagementMode?: 'full' | 'quick' | 'diagnostic';
  baseEngineId: string;
  selectedFeatures: string[];
  selectedQuickServices?: string[];
  selectedBrandAssetId?: string;
  selectedMaintenanceId?: string;
  targetAudience?: string;
  scopeStartType?: string;
  timeline?: string;
  paymentStructure?: string;
  bundleDiscountPercent?: number;
  promoCode?: string;
  totalINR: number;
  totalUSD: number;
  scopeCode?: string;
}

export interface InlineScopingChatCardProps {
  currency: Currency;
  isNoir?: boolean;
  onApplyBlueprint: (blueprint: ParseIntentResponse, options?: { mode?: 'replace' | 'merge' }) => void;
  onNavigateStep?: (step: number) => void;
  chatSessionId: string | null;
  setChatSessionId: (id: string) => void;
  chatTranscript: Array<{ role: string; content: string; timestamp?: string }>;
  setChatTranscript: React.Dispatch<
    React.SetStateAction<Array<{ role: string; content: string; timestamp?: string }>>
  >;
  currentScope?: CurrentScopeContext | null;
  isDrawerMode?: boolean;
  onCloseDrawer?: () => void;
  resumeData?: ResumeData | null;
}

const STEP_2_QUICK_PROMPTS = [
  {
    icon: Shield,
    label: 'Run Architecture Tier Audit',
    query:
      'Run a comprehensive architecture audit on my active tier modules across the 5 tiers (Visitor, Security, Commerce, AI, Data). Are there any missing security, caching, or SLA safeguards?',
  },
  {
    icon: TrendingDown,
    label: 'Cut $1,000 / ₹75k (Prune to MVP)',
    query:
      'How can I cut ~$1,000 / ₹75,000 from this scope without losing core user experience?',
  },
  {
    icon: Zap,
    label: 'Optimize Latency & Scale',
    query:
      'How can I optimize the latency and edge performance of this selected architecture with caching and security layers?',
  },
  {
    icon: Clock,
    label: 'Delivery Timeline',
    query:
      'What is the estimated delivery timeline and sprint milestone breakdown for these exact active modules?',
  },
  {
    icon: Lightbulb,
    label: 'Suggest Lean Phase 1 MVP',
    query:
      'Suggest an optimal Phase 1 Lean MVP split for this selection so I can launch fast and defer scale add-ons.',
  },
  {
    icon: Puzzle,
    label: 'Architecture Dependencies',
    query:
      'Can you explain the technical dependencies between my selected modules and why they are required?',
  },
];

const QUICK_PROMPTS = [
  {
    icon: Lightbulb,
    label: 'Sculpt Lean MVP (< $3,000 / ₹2.5L)',
    query:
      'Can we sculpt a lean Phase 1 MVP under $3,000 / ₹2,50,000? What features can we de-scope or defer to v1.1?',
  },
  {
    icon: Gamepad2,
    label: 'Gaming YouTuber Merch & VIP',
    query:
      'I am a gaming YouTuber looking to sell custom merchandise and build a VIP vault for behind-the-scenes videos. What stack and features do I need, and how much will it cost?',
  },
  {
    icon: Mic,
    label: 'Podcaster Audio & Transcripts',
    query:
      'I host a podcast and need a platform with private audio hosting, AI transcript search over past episodes, newsletter capture, and premium subscriptions.',
  },
  {
    icon: Building2,
    label: 'Real Estate AI Search',
    query:
      'We are a real estate agency needing an interactive portal with AI search over property documents and contracts, client accounts, and tour booking.',
  },
  {
    icon: Rocket,
    label: 'SaaS MVP with Billing',
    query:
      'I want to launch a B2B SaaS MVP with team organization accounts, Stripe/Razorpay subscription tiers, role-based access control, and usage analytics.',
  },
];

function extractBlueprint(content: string, _currency: Currency = 'INR'): { cleanText: string; blueprint: ParsedBlueprint | null } {
  void _currency;
  const match = content.match(/<blueprint_action>([\s\S]*?)<\/blueprint_action>/i);
  if (match) {
    let rawJson = match[1].trim();
    if (rawJson.startsWith('```')) {
      rawJson = rawJson.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    }

    const cleanText = content.replace(/<blueprint_action>[\s\S]*?<\/blueprint_action>/gi, '').trim();

    try {
      const parsed = JSON.parse(rawJson);
      let phasedBreakdown: PhasedBreakdown | undefined = undefined;

      if (parsed.phasedBreakdown && parsed.phasedBreakdown.phase1) {
        phasedBreakdown = {
          phase1: {
            title: parsed.phasedBreakdown.phase1.title || 'Phase 1: Core Lean MVP',
            featureIds: Array.isArray(parsed.phasedBreakdown.phase1.featureIds)
              ? parsed.phasedBreakdown.phase1.featureIds
              : [],
            suggestedTimeline: parsed.phasedBreakdown.phase1.suggestedTimeline || '2–3 Weeks',
            totalINR: Number(parsed.phasedBreakdown.phase1.totalINR || 0),
            totalUSD: Number(parsed.phasedBreakdown.phase1.totalUSD || 0),
            deliverablesSummary: parsed.phasedBreakdown.phase1.deliverablesSummary || '',
          },
          phase2: {
            title: parsed.phasedBreakdown.phase2?.title || 'Phase 2: Scale & Automation',
            featureIds: Array.isArray(parsed.phasedBreakdown.phase2?.featureIds)
              ? parsed.phasedBreakdown.phase2.featureIds
              : [],
            suggestedTimeline: parsed.phasedBreakdown.phase2?.suggestedTimeline || '1–2 Weeks',
            totalINR: Number(parsed.phasedBreakdown.phase2?.totalINR || 0),
            totalUSD: Number(parsed.phasedBreakdown.phase2?.totalUSD || 0),
            deliverablesSummary: parsed.phasedBreakdown.phase2?.deliverablesSummary || '',
          },
        };
      }

      const rawMode = typeof parsed.engagementMode === 'string' ? parsed.engagementMode.toLowerCase().trim() : '';
      const engagementMode: 'full' | 'quick' | 'diagnostic' =
        rawMode === 'quick' || rawMode === 'diagnostic' ? rawMode : 'full';
      const quickServiceIds = Array.isArray(parsed.quickServiceIds)
        ? parsed.quickServiceIds.filter((id: unknown): id is string => typeof id === 'string')
        : [];
      const unrecognizedRequirements = Array.isArray(parsed.unrecognizedRequirements)
        ? parsed.unrecognizedRequirements.filter((item: unknown): item is string => typeof item === 'string' && item.trim().length > 0)
        : [];
      const targetAudience =
        typeof parsed.targetAudience === 'string' && parsed.targetAudience.trim()
          ? parsed.targetAudience.trim()
          : undefined;

      return {
        cleanText,
        blueprint: {
          engagementMode,
          archetypeId: parsed.archetypeId || 'business_multipage',
          baseEngineId: parsed.baseEngineId || 'multipage',
          featureIds: Array.isArray(parsed.featureIds) ? parsed.featureIds : [],
          quickServiceIds,
          brandAssetId: parsed.brandAssetId || 'ready',
          maintenancePlanId: parsed.maintenancePlanId || 'standard',
          targetAudience,
          suggestedTimeline: parsed.suggestedTimeline || '3–4 Weeks',
          title: parsed.title || 'Recommended Architecture Blueprint',
          totalINR: Number(parsed.totalINR || 0),
          totalUSD: Number(parsed.totalUSD || 0),
          phasedBreakdown,
          unrecognizedRequirements,
        },
      };
    } catch {
      // JSON parse error on blueprint action; do not leak raw markup or trigger wild fallback
      return { cleanText, blueprint: null };
    }
  }

  // If there is an unclosed <blueprint_action> (e.g. during active streaming), strip it from cleanText
  if (/<blueprint_action>/i.test(content)) {
    const cleanText = content.replace(/<blueprint_action>[\s\S]*$/i, '').trim();
    return { cleanText, blueprint: null };
  }

  // Only return structured blueprints backed by an explicit, server-validated
  // <blueprint_action> tag. Never scrape raw feature substrings from English prose.
  return { cleanText: content, blueprint: null };
}

function setClientCookie(name: string, value: string, maxAge = 2592000) {
  if (typeof document !== 'undefined') {
    try {
      document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=${maxAge}; SameSite=Lax;`;
    } catch {}
  }
}

export function InlineScopingChatCard({
  currency,
  isNoir = false,
  onApplyBlueprint,
  onNavigateStep,
  chatSessionId,
  setChatSessionId,
  chatTranscript,
  setChatTranscript,
  currentScope = null,
  isDrawerMode = false,
  onCloseDrawer,
  resumeData = null,
}: InlineScopingChatCardProps) {
  const { user, loginWithGoogle, getAccessToken } = useAuth();
  const [inputText, setInputText] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [isRfpModalOpen, setIsRfpModalOpen] = useState(false);
  const [appliedIndices, setAppliedIndices] = useState<Record<number, boolean>>({});
  const [fallbackIndices, setFallbackIndices] = useState<Record<number, boolean>>({});
  const [serverTurnGated, setServerTurnGated] = useState(false);
  const messagesViewportRef = useRef<HTMLDivElement>(null);

  // Freemium Conversational Turn Management (mirrored & enforced server-side)
  const ANONYMOUS_TURN_LIMIT = 4;
  const userTurnCount = chatTranscript.filter((m) => m.role === 'user').length;
  const isTurnGated = !user && (serverTurnGated || userTurnCount >= ANONYMOUS_TURN_LIMIT);
  const isNearLimit = !user && !serverTurnGated && userTurnCount === ANONYMOUS_TURN_LIMIT - 1;

  // Auto-scroll messages
  useEffect(() => {
    if (messagesViewportRef.current) {
      messagesViewportRef.current.scrollTop = messagesViewportRef.current.scrollHeight;
    }
  }, [chatTranscript, isStreaming]);

  // Pre-warm / establish chat session in the background on mount if not yet assigned
  useEffect(() => {
    if (!chatSessionId) {
      let isMounted = true;
      fetch('/api/scoping/session', { method: 'POST' })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (isMounted && data?.sessionId) {
            setChatSessionId(data.sessionId);
            setClientCookie('prateeq_chat_session_id', data.sessionId);
          }
        })
        .catch(() => {
          // Non-blocking pre-warm; chat route handles fallback creation
        });
      return () => {
        isMounted = false;
      };
    }
  }, [chatSessionId, setChatSessionId]);

  const handleRfpBlueprintExtracted = (blueprint: ParseIntentResponse) => {
    onApplyBlueprint(blueprint);
    toast.success(
      `RFP Parsed (${Math.round(blueprint.confidenceScore * 100)}% Confidence): ${blueprint.summaryRationale}`,
      {
        action: onNavigateStep
          ? {
              label: 'Review in Step 2 →',
              onClick: () => onNavigateStep(2),
            }
          : undefined,
        duration: 8000,
      }
    );
  };

  const handleSendMessage = async (textToSend?: string) => {
    const messageContent = (textToSend || inputText).trim();
    if (!messageContent || isStreaming || isTurnGated) return;

    setInputText('');
    const nowTimestamp = new Date().toISOString();

    // 1. Append user message
    const updatedMessages = [
      ...chatTranscript,
      { role: 'user', content: messageContent, timestamp: nowTimestamp },
    ];
    setChatTranscript(updatedMessages);
    setIsStreaming(true);

    let accumulatedText = '';

    try {
      // 2. Add placeholder assistant message
      setChatTranscript([
        ...updatedMessages,
        { role: 'assistant', content: '', timestamp: new Date().toISOString() },
      ]);

      // 3. Request streaming chat from BFF server endpoint
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (user && typeof getAccessToken === 'function') {
        const token = await getAccessToken().catch(() => null);
        if (token) headers.Authorization = `Bearer ${token}`;
      }

      const res = await fetch('/api/scoping/chat', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          message: messageContent,
          history: updatedMessages.slice(0, -1).slice(-16).map((m) => ({
            role: m.role,
            content: m.content,
          })),
          sessionId: chatSessionId || null,
          scopeCode: currentScope?.scopeCode || undefined,
          currency,
          turnIndex: userTurnCount + 1,
          currentScope: currentScope || undefined,
        }),
      });

      const returnedSessionId = res.headers.get('x-session-id');
      if (returnedSessionId) {
        if (returnedSessionId !== chatSessionId) {
          setChatSessionId(returnedSessionId);
        }
        setClientCookie('prateeq_chat_session_id', returnedSessionId);
      }

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        if (res.status === 429 && errorData?.code === 'GUEST_TURN_LIMIT') {
          setServerTurnGated(true);
          setChatTranscript(updatedMessages.slice(0, -1));
          toast.info('Free guest turn limit reached', {
            description: 'Sign in with Google to continue scoping and save your session.',
          });
          return;
        }
        throw new Error(errorData.error || `HTTP error ${res.status}`);
      }

      const assistantMsgIndex = updatedMessages.length;
      const isFallbackResponse = res.headers.get('x-fallback-mode') === 'true';
      setFallbackIndices((prev) => ({ ...prev, [assistantMsgIndex]: isFallbackResponse }));
      if (isFallbackResponse) {
        toast.info('Scoping engine busy', {
          description: 'This blueprint was generated locally while the cognitive engine warms up.',
        });
      }

      if (!res.body) {
        throw new Error('No readable stream received from scoping engine.');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          if (trimmed.startsWith('data: ')) {
            const raw = trimmed.slice(6).trim();
            if (raw === '[DONE]') continue;
            try {
              const parsed = JSON.parse(raw);
              if (parsed.delta) accumulatedText += parsed.delta;
              else if (parsed.text) accumulatedText += parsed.text;
              else if (parsed.content) accumulatedText += parsed.content;

              setChatTranscript([
                ...updatedMessages,
                {
                  role: 'assistant',
                  content: accumulatedText,
                  timestamp: new Date().toISOString(),
                },
              ]);
            } catch {
              // Ignore non-json chunk lines
            }
          } else if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
            try {
              const parsed = JSON.parse(trimmed);
              if (parsed.delta) accumulatedText += parsed.delta;
              else if (parsed.text) accumulatedText += parsed.text;
              else if (parsed.content) accumulatedText += parsed.content;

              setChatTranscript([
                ...updatedMessages,
                {
                  role: 'assistant',
                  content: accumulatedText,
                  timestamp: new Date().toISOString(),
                },
              ]);
            } catch {
              // Ignore non-json lines
            }
          }
        }
      }

      // Final pass to capture any trailing data remaining in buffer
      if (buffer.trim().length > 0) {
        const remaining = buffer.startsWith('data: ') ? buffer.slice(6).trim() : buffer.trim();
        if (remaining && remaining !== '[DONE]') {
          try {
            const parsed = JSON.parse(remaining);
            if (parsed.delta) accumulatedText += parsed.delta;
            else if (parsed.text) accumulatedText += parsed.text;
            else if (parsed.content) accumulatedText += parsed.content;
          } catch {
            if (accumulatedText.trim().length === 0) {
              accumulatedText = buffer;
            }
          }
        }
      }

      setChatTranscript([
        ...updatedMessages,
        {
          role: 'assistant',
          content: accumulatedText,
          timestamp: new Date().toISOString(),
        },
      ]);
    } catch (err: unknown) {
      console.error('Scoping chat error:', err);
      const errMsg = err instanceof Error ? err.message : String(err);
      toast.error('Scoping Copilot connection interrupted', {
        description: 'Unable to stream response from scoping engine.',
      });

      let fallbackContent = accumulatedText.trim();
      if (!fallbackContent) {
        const defaultEngine = currentScope?.baseEngineId || 'saas';
        const defaultFeatures = currentScope?.selectedFeatures?.length
          ? currentScope.selectedFeatures
          : ['auth', 'admin', 'email'];
        const quote = calcQuote(
          questionnaireDefaults.engines as BaseEngineItem[],
          questionnaireDefaults.features as FeatureItem[],
          questionnaireDefaults.brandAssets as BrandAssetOption[],
          questionnaireDefaults.maintenancePlans as MaintenancePlanOption[],
          {
            engineId: defaultEngine,
            featureIds: defaultFeatures,
            brandAssetId: 'ready',
            maintenancePlanId: 'standard',
          },
          currency
        );

        const offlineBlueprint = {
          archetypeId: 'saas_app',
          baseEngineId: defaultEngine,
          featureIds: defaultFeatures,
          brandAssetId: 'ready',
          maintenancePlanId: 'standard',
          suggestedTimeline: '3–4 Weeks',
          title: 'Resilient Offline Blueprint',
          totalINR: quote.netTotalINR,
          totalUSD: quote.netTotalUSD,
        };

        fallbackContent = `Note: Scoping engine response unavailable (${errMsg}). You can still use the prompt presets or manual archetype selection below.\n\n<blueprint_action>\n${JSON.stringify(offlineBlueprint, null, 2)}\n</blueprint_action>`;
      }

      setChatTranscript([
        ...updatedMessages,
        {
          role: 'assistant',
          content: fallbackContent,
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setIsStreaming(false);
    }
  };

  const handleApplyBlueprintClick = (
    blueprint: ParsedBlueprint,
    messageIndex: number,
    customFeatureIds?: string[],
    customTitle?: string,
    applyMode: 'replace' | 'merge' = 'replace'
  ) => {
    const featureIdsToApply = customFeatureIds || blueprint.featureIds;
    const titleToApply = customTitle || blueprint.title;
    const isFallbackMessage = Boolean(fallbackIndices[messageIndex]);
    const pathMode = blueprint.engagementMode || 'full';

    const payload: ParseIntentResponse = {
      success: true,
      engagementMode: pathMode,
      archetypeId: blueprint.archetypeId,
      baseEngineId: blueprint.baseEngineId,
      featureIds: featureIdsToApply,
      quickServiceIds: blueprint.quickServiceIds || [],
      brandAssetId: blueprint.brandAssetId || 'ready',
      maintenancePlanId: blueprint.maintenancePlanId || 'standard',
      ...(blueprint.targetAudience ? { targetAudience: blueprint.targetAudience } : {}),
      suggestedTimeline: blueprint.suggestedTimeline || '3–4 Weeks',
      confidenceScore: isFallbackMessage ? 0.65 : 0.9,
      summaryRationale: titleToApply,
      retrieverEngineRecommended: featureIdsToApply.includes('ai_rag') || blueprint.archetypeId === 'ai_rag_app',
      telemetry: {
        latencyMs: 0,
        semanticCacheHit: false,
        tenantId: 'scoping',
        modelUsed: isFallbackMessage ? 'heuristic-rule-engine' : 'retriever-vps',
        fallbackMode: isFallbackMessage,
      },
      unrecognizedRequirements: blueprint.unrecognizedRequirements || [],
    };

    if (applyMode === 'merge') {
      onApplyBlueprint(payload, { mode: 'merge' });
    } else {
      onApplyBlueprint(payload);
    }
    setAppliedIndices((prev) => ({ ...prev, [messageIndex]: true }));
    const toastDescription =
      pathMode === 'quick'
        ? `Switched to Quick Service (${(blueprint.quickServiceIds || []).length} selected).`
        : pathMode === 'diagnostic'
          ? 'Switched to 48-Hour Problem Diagnosis brief.'
          : applyMode === 'merge'
            ? `Merged into your active ${blueprint.baseEngineId.toUpperCase()} scope.`
            : `Configured ${blueprint.baseEngineId.toUpperCase()} engine with ${featureIdsToApply.length} features.`;
    toast.success(`Applied "${titleToApply}" to your scope!`, {
      description: toastDescription,
    });
  };

  const handleDownloadExecutiveMemo = async (
    blueprint: ParsedBlueprint,
    customPhase?: {
      title: string;
      featureIds: string[];
      suggestedTimeline: string;
      totalINR: number;
      totalUSD: number;
      deliverablesSummary: string;
    }
  ) => {
    try {
      setIsGeneratingPdf(true);
      toast.info('Generating branded Executive Scoping Memo (PDF)...');

      const targetTitle = customPhase?.title || blueprint.title;
      const targetEngine = (blueprint.baseEngineId || 'saas').toUpperCase();
      const targetFeatures = customPhase?.featureIds || blueprint.featureIds;
      const targetTimeline =
        customPhase?.suggestedTimeline || blueprint.suggestedTimeline || '2–4 Weeks';
      const targetCostINR = customPhase?.totalINR || blueprint.totalINR;
      const targetCostUSD = customPhase?.totalUSD || blueprint.totalUSD;

      const briefData: QuestionnaireData = {
        companyName: user?.user_metadata?.full_name || 'Prospective Client',
        contactEmail: user?.email || '',
        projectGoal: targetTitle,
        businessKPI:
          customPhase?.deliverablesSummary ||
          'Rapid market validation, high conversion, and sub-second edge performance.',
        projectCategory: `${targetEngine} Application Architecture`,
        timeline: targetTimeline,
        totalBuildCostINR: targetCostINR,
        totalBuildCostUSD: targetCostUSD,
        features: targetFeatures,
        assetsStatus: blueprint.brandAssetId || 'ready',
        maintenancePlan: blueprint.maintenancePlanId || 'standard',
        additionalNotes: `Generated via Prateeq Scoping Lab Solutions Architect Copilot (Session: ${chatSessionId || 'Direct'}).`,
      };

      const activeResume = (resumeData || defaultResume) as unknown as ResumeData;
      await generateExecutiveBriefPDF(activeResume, briefData, isNoir, currency);
      toast.success('Executive Scoping Memo generated successfully!');
    } catch (err) {
      console.error('Failed to generate Executive Scoping Memo PDF:', err);
      toast.error('Unable to generate PDF memo. Please try again.');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleResetChat = () => {
    setChatSessionId('');
    setChatTranscript([]);
    setAppliedIndices({});
    toast.info('Chat session reset.');
  };

  const activeQuickPrompts =
    currentScope && currentScope.currentStep >= 2
      ? STEP_2_QUICK_PROMPTS
      : QUICK_PROMPTS;

  return (
    <div className={`${styles.chatCardContainer} ${isNoir ? styles.noirTheme : ''} ${isDrawerMode ? styles.drawerMode : ''}`}>
      <div className={styles.headerRow}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <div className={styles.badge}>
            <Bot size={13} />
            <span>Conversational Scoping Copilot</span>
          </div>
          <span className={styles.modelBadge}>
            <Zap size={12} aria-hidden="true" />
            <span>Retriever • Gemini 3.8 Flash</span>
          </span>
        </div>

        <div className={styles.headerActions}>
          {user && (
            <div className={styles.verifiedUserPill} title={`Verified session: ${user.email}`}>
              <span className={styles.verifiedDot} />
              <span>Verified Workspace</span>
            </div>
          )}

          <button
            type="button"
            className={styles.rfpBtn}
            onClick={() => setIsRfpModalOpen(true)}
            aria-label="Upload RFP or PRD Document"
          >
            <FileUp size={14} />
            <span>Drop RFP / PRD (PDF)</span>
          </button>

          {chatTranscript.length > 0 && (
            <button
              type="button"
              onClick={handleResetChat}
              className={styles.resetChatBtn}
              title="Reset conversation"
              aria-label="Reset conversation"
            >
              <RotateCcw size={14} />
              <span>Reset</span>
            </button>
          )}

          {onCloseDrawer && (
            <button
              type="button"
              onClick={onCloseDrawer}
              className={`${styles.resetChatBtn} ${styles.drawerCloseBtn}`}
              title="Close drawer"
              aria-label="Close drawer"
            >
              <X size={15} />
            </button>
          )}
        </div>
      </div>

      {currentScope &&
        ((currentScope.engagementMode === 'quick' &&
          (currentScope.selectedQuickServices?.length || 0) > 0) ||
          currentScope.selectedFeatures.length > 0) && (
        <div className={styles.scopeSyncBanner}>
          <span className={styles.livePulseDot} />
          <span className={styles.scopeSyncText}>
            {currentScope.engagementMode === 'quick' ? (
              <>
                Live Scope Sync: <strong>QUICK SERVICE</strong> •{' '}
                {currentScope.selectedQuickServices?.length || 0}{' '}
                {(currentScope.selectedQuickServices?.length || 0) === 1 ? 'Service' : 'Services'} Active (
                {formatPricePair(currentScope.totalINR, currentScope.totalUSD, currency)})
              </>
            ) : (
              <>
                Live Scope Sync: <strong>{currentScope.baseEngineId.toUpperCase()}</strong> •{' '}
                {currentScope.selectedFeatures.length}{' '}
                {currentScope.selectedFeatures.length === 1 ? 'Module' : 'Modules'} Active (
                {formatPricePair(currentScope.totalINR, currentScope.totalUSD, currency)})
              </>
            )}
          </span>
        </div>
      )}

      <p className={styles.subHeading}>
        {currentScope && currentScope.currentStep >= 2
          ? 'Ask your AI solutions architect to negotiate budgets, optimize modules, or explain technical dependencies in real time.'
          : 'Describe your project vision in natural language or tap a creator preset. Your AI architect will design the optimal stack, calculate fixed costs, and provide an instant 1-click quote blueprint.'}
      </p>

      {/* Quick Prompt Pills */}
      <div className={styles.pillGrid} role="group" aria-label="Quick Scoping Suggestions">
        {activeQuickPrompts.map((pill, i) => {
          const PillIcon = pill.icon;
          return (
            <button
              key={i}
              type="button"
              disabled={isStreaming}
              className={styles.pillBtn}
              onClick={() => handleSendMessage(pill.query)}
            >
              <PillIcon size={13} aria-hidden="true" />
              <span>{pill.label}</span>
            </button>
          );
        })}
      </div>

      {/* Messages Viewport */}
      <div
        className={styles.messagesViewport}
        ref={messagesViewportRef}
        data-lenis-prevent
        data-lenis-prevent-wheel
        data-lenis-prevent-touch
        tabIndex={0}
        role="region"
        aria-label="Scoping conversation transcript"
      >
        {chatTranscript.length === 0 ? (
          <div className={styles.welcomeIntro}>
            <Bot size={22} style={{ flexShrink: 0, color: 'var(--color-primary)' }} />
            <div>
              <strong>Lead Solutions Architect:</strong>
              <div style={{ marginTop: '2px', opacity: 0.9 }}>
                &ldquo;Hi! I can help you scope any web application, creator platform, or enterprise tool. Ask me about features like video vaults, AI knowledge bases, Stripe checkout, or timelines.&rdquo;
              </div>
            </div>
          </div>
        ) : (
          chatTranscript.map((msg, idx) => {
            const isUser = msg.role === 'user';
            const { cleanText: rawCleanText, blueprint } = isUser
              ? { cleanText: msg.content, blueprint: null }
              : extractBlueprint(msg.content, currency);
            const cleanText = isUser ? rawCleanText : stripEmojis(rawCleanText);
            const isApplied = Boolean(appliedIndices[idx]);

            return (
              <div
                key={idx}
                className={isUser ? styles.chatBubbleUser : styles.chatBubbleAssistant}
              >
                <div className={styles.bubbleHeader}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                    {isUser ? <User size={12} aria-hidden="true" /> : <Bot size={12} aria-hidden="true" />}
                    <span>{isUser ? 'You' : 'Scoping Architect'}</span>
                  </span>
                  {msg.timestamp && (
                    <span>
                      {new Date(msg.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  )}
                </div>

                <div className={styles.bubbleBody}>
                  {cleanText}
                  {isStreaming && idx === chatTranscript.length - 1 && !isUser && (
                    <span className={styles.typingIndicator}>
                      <span className={styles.typingDot} />
                      <span className={styles.typingDot} />
                      <span className={styles.typingDot} />
                    </span>
                  )}
                </div>

                {/* Structured Blueprint Action Card */}
                {blueprint && (
                  <div className={styles.blueprintBox}>
                    <div className={styles.blueprintHeader}>
                      <div className={styles.blueprintTitle}>
                        <Zap size={15} />
                        <span>{stripEmojis(blueprint.title)}</span>
                      </div>
                      <div className={styles.blueprintPrice}>
                        <NumberFlow
                          value={currency === 'INR' ? (blueprint.totalINR || 0) : (blueprint.totalUSD || 0)}
                          locales={currency === 'INR' ? 'en-IN' : 'en-US'}
                          format={{ style: 'currency', currency, maximumFractionDigits: 0 }}
                        />
                      </div>
                    </div>

                    <div className={styles.blueprintBadges}>
                      {blueprint.engagementMode === 'quick' && (
                        <span className={styles.blueprintBadge}>
                          Path: Quick Service
                        </span>
                      )}
                      {blueprint.engagementMode === 'diagnostic' && (
                        <span className={styles.blueprintBadge}>
                          Path: 48-Hour Diagnosis
                        </span>
                      )}
                      <span className={styles.blueprintBadge}>
                        Engine: {blueprint.baseEngineId.toUpperCase()}
                      </span>
                      <span className={styles.blueprintBadge}>
                        {blueprint.engagementMode === 'quick'
                          ? `${blueprint.quickServiceIds?.length || 0} Quick Services`
                          : `${blueprint.featureIds.length} Feature Modules`}
                      </span>
                      <span className={styles.blueprintBadge} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        <Clock size={11} aria-hidden="true" />
                        <span>{blueprint.suggestedTimeline}</span>
                      </span>
                    </div>

                    {(blueprint.targetAudience || (blueprint.unrecognizedRequirements && blueprint.unrecognizedRequirements.length > 0)) && (
                      <div style={{ fontSize: '0.78rem', lineHeight: 1.45, marginTop: '0.45rem', opacity: 0.9 }}>
                        {blueprint.targetAudience && (
                          <div><strong>Audience:</strong> {stripEmojis(blueprint.targetAudience)}</div>
                        )}
                        {blueprint.unrecognizedRequirements && blueprint.unrecognizedRequirements.length > 0 && (
                          <div>
                            <strong>Custom / Outside Catalog:</strong>{' '}
                            {blueprint.unrecognizedRequirements.map(stripEmojis).join(', ')}
                          </div>
                        )}
                      </div>
                    )}

                    {blueprint.phasedBreakdown && (
                      <div className={styles.phasedGrid}>
                        {/* Phase 1 MVP Card */}
                        <div className={styles.phaseCard}>
                          <div className={styles.phaseCardHeader}>
                            <div className={styles.phaseBadge}>Phase 1 (MVP)</div>
                            <div className={styles.phasePrice}>
                              <NumberFlow
                                value={currency === 'INR' ? (blueprint.phasedBreakdown.phase1.totalINR || 0) : (blueprint.phasedBreakdown.phase1.totalUSD || 0)}
                                locales={currency === 'INR' ? 'en-IN' : 'en-US'}
                                format={{ style: 'currency', currency, maximumFractionDigits: 0 }}
                              />
                            </div>
                          </div>
                          <div className={styles.phaseCardTitle}>
                            {stripEmojis(blueprint.phasedBreakdown.phase1.title)}
                          </div>
                          {blueprint.phasedBreakdown.phase1.deliverablesSummary && (
                            <p className={styles.phaseCardSummary}>
                              {stripEmojis(blueprint.phasedBreakdown.phase1.deliverablesSummary)}
                            </p>
                          )}
                          <div className={styles.phaseMetaRow}>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                              <Clock size={11} aria-hidden="true" />
                              <span>{blueprint.phasedBreakdown.phase1.suggestedTimeline}</span>
                            </span>
                            <span>•</span>
                            <span>{blueprint.phasedBreakdown.phase1.featureIds.length} Modules</span>
                          </div>
                          <div className={styles.phaseCardActions}>
                            {!isApplied ? (
                              <button
                                type="button"
                                className={styles.applyPhaseBtn}
                                onClick={() =>
                                  handleApplyBlueprintClick(
                                    blueprint,
                                    idx,
                                    blueprint.phasedBreakdown!.phase1.featureIds,
                                    blueprint.phasedBreakdown!.phase1.title
                                  )
                                }
                              >
                                <Zap size={13} aria-hidden="true" />
                                <span>Apply Phase 1 MVP</span>
                              </button>
                            ) : null}
                            <button
                              type="button"
                              className={styles.downloadPdfSecondaryBtn}
                              onClick={() =>
                                handleDownloadExecutiveMemo(
                                  blueprint,
                                  blueprint.phasedBreakdown!.phase1
                                )
                              }
                              disabled={isGeneratingPdf}
                              title="Download Phase 1 MVP Brief (PDF)"
                            >
                              {isGeneratingPdf ? (
                                <Loader2 size={12} className={styles.spinIcon} />
                              ) : (
                                <FileDown size={12} />
                              )}
                              <span>MVP Memo</span>
                            </button>
                          </div>
                        </div>

                        {/* Full Scope Card */}
                        <div className={`${styles.phaseCard} ${styles.phaseCardFull}`}>
                          <div className={styles.phaseCardHeader}>
                            <div className={`${styles.phaseBadge} ${styles.phaseBadgeFull}`}>Full Roadmap</div>
                            <div className={styles.phasePrice}>
                              <NumberFlow
                                value={currency === 'INR' ? (blueprint.totalINR || 0) : (blueprint.totalUSD || 0)}
                                locales={currency === 'INR' ? 'en-IN' : 'en-US'}
                                format={{ style: 'currency', currency, maximumFractionDigits: 0 }}
                              />
                            </div>
                          </div>
                          <div className={styles.phaseCardTitle}>
                            Full Architecture Scope
                          </div>
                          {blueprint.phasedBreakdown.phase2.deliverablesSummary && (
                            <p className={styles.phaseCardSummary}>
                              {stripEmojis(blueprint.phasedBreakdown.phase2.deliverablesSummary)}
                            </p>
                          )}
                          <div className={styles.phaseMetaRow}>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                              <Clock size={11} aria-hidden="true" />
                              <span>{blueprint.suggestedTimeline}</span>
                            </span>
                            <span>•</span>
                            <span>{blueprint.featureIds.length} Total Modules</span>
                          </div>
                          {!isApplied ? (
                            <button
                              type="button"
                              className={styles.applyFullBtn}
                              onClick={() => handleApplyBlueprintClick(blueprint, idx)}
                            >
                              <Zap size={13} aria-hidden="true" />
                              <span>Apply Full Scope</span>
                            </button>
                          ) : null}
                        </div>
                      </div>
                    )}

                    {(() => {
                      const canCheckDrop =
                        !isApplied &&
                        (blueprint.engagementMode || 'full') === 'full' &&
                        currentScope?.engagementMode !== 'quick' &&
                        Boolean(currentScope?.selectedFeatures?.length);
                      const incomingSet = new Set(blueprint.featureIds || []);
                      const droppedLabels = canCheckDrop
                        ? (currentScope?.selectedFeatures || [])
                            .filter((id) => !incomingSet.has(id))
                            .map((id) => {
                              const match = (questionnaireDefaults.features as FeatureItem[]).find((f) => f.id === id);
                              return match?.label || id;
                            })
                        : [];

                      return (
                        <>
                          {droppedLabels.length > 0 && (
                            <p
                              role="note"
                              style={{
                                margin: '0.5rem 0 0.25rem',
                                fontSize: '0.78rem',
                                lineHeight: 1.4,
                                color: 'var(--color-text)',
                                opacity: 0.85,
                              }}
                            >
                              Applying this blueprint as-is will drop{' '}
                              <strong>{droppedLabels.length}</strong> active module
                              {droppedLabels.length > 1 ? 's' : ''}: {droppedLabels.join(', ')}.
                            </p>
                          )}
                          <div className={styles.blueprintActionRow}>
                            {isApplied ? (
                              <div className={styles.appliedBadge}>
                                <CheckCircle2 size={14} aria-hidden="true" />
                                <span>Applied to Interactive Quote</span>
                              </div>
                            ) : !blueprint.phasedBreakdown ? (
                              droppedLabels.length > 0 ? (
                                <>
                                  <button
                                    type="button"
                                    className={styles.applyBlueprintBtn}
                                    onClick={() =>
                                      handleApplyBlueprintClick(blueprint, idx, undefined, undefined, 'merge')
                                    }
                                  >
                                    <Zap size={14} aria-hidden="true" />
                                    <span>Merge &amp; Keep Current</span>
                                  </button>
                                  <button
                                    type="button"
                                    className={styles.downloadPdfBtn}
                                    onClick={() =>
                                      handleApplyBlueprintClick(blueprint, idx, undefined, undefined, 'replace')
                                    }
                                  >
                                    <span>Replace Scope</span>
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  className={styles.applyBlueprintBtn}
                                  onClick={() => handleApplyBlueprintClick(blueprint, idx)}
                                >
                                  <Zap size={14} aria-hidden="true" />
                                  <span>
                                    {blueprint.engagementMode === 'quick'
                                      ? 'Apply Quick Service'
                                      : blueprint.engagementMode === 'diagnostic'
                                        ? 'Start Diagnosis Brief'
                                        : 'Apply Blueprint to Quote'}
                                  </span>
                                </button>
                              )
                            ) : null}

                      <button
                        type="button"
                        className={styles.downloadPdfBtn}
                        onClick={() => handleDownloadExecutiveMemo(blueprint)}
                        disabled={isGeneratingPdf}
                        title="Download 1-Page Executive Pitch Brief (PDF)"
                      >
                        {isGeneratingPdf ? (
                          <Loader2 size={13} className={styles.spinIcon} />
                        ) : (
                          <FileDown size={13} />
                        )}
                        <span>Executive Memo (PDF)</span>
                      </button>

                      {onNavigateStep && (
                        <button
                          type="button"
                          className={styles.inspectScopeBtn}
                          onClick={() => {
                            onNavigateStep(2);
                            if (isDrawerMode && onCloseDrawer) {
                              onCloseDrawer();
                            }
                          }}
                        >
                          <MapIcon size={12} aria-hidden="true" />
                          <span>View in Architecture Topology Map</span>
                          <ArrowRight size={12} aria-hidden="true" />
                        </button>
                      )}
                          </div>
                        </>
                      );
                    })()}
                  </div>
                )}
              </div>
            );
          })
        )}

        {isTurnGated && (
          <div className={styles.softGateCard} role="alert">
            <div className={styles.softGateHeader}>
              <div className={styles.softGateIconWrap}>
                <Sparkles size={20} />
              </div>
              <div>
                <h4 className={styles.softGateTitle}>
                  You&apos;ve Explored 4 Custom Architecture Revisions!
                </h4>
                <p className={styles.softGateText}>
                  To continue this deep planning session, generate unlimited blueprint variations, and persist your entire history to your client workspace, connect your Google account in 1-click.
                </p>
              </div>
            </div>
            <div className={styles.softGateActionRow}>
              <button
                type="button"
                className={styles.softGateBtn}
                onClick={() => {
                  loginWithGoogle(
                    typeof window !== 'undefined'
                      ? window.location.pathname + window.location.search
                      : '/scoping'
                  );
                }}
              >
                <Zap size={14} />
                <span>Continue with Google (1-Click Fast Pass)</span>
                <ArrowRight size={14} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Near Limit Alert */}
      {!user && isNearLimit && (
        <div className={styles.nearLimitAlert} role="status">
          <Sparkles size={14} className={styles.nearLimitIcon} />
          <span>
            <strong>1 Free Turn Remaining:</strong> Connect with Google to unlock unlimited turns and auto-save this entire scoping session.
          </span>
        </div>
      )}

      {/* Input Bar */}
      <div className={styles.inputForm}>
        <div className={styles.inputWrapper}>
          <textarea
            className={styles.textInput}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                e.stopPropagation();
                handleSendMessage();
              }
            }}
            aria-label="Describe your project idea or ask an architecture question"
            placeholder={
              isTurnGated
                ? 'Turn limit reached for anonymous session. Sign in with Google above to continue.'
                : "Describe your idea or ask a question (e.g. 'I want a video vault for streamers with Stripe billing')..."
            }
            rows={1}
            disabled={isStreaming || isTurnGated}
          />
        </div>

        <button
          type="button"
          disabled={!inputText.trim() || isStreaming || isTurnGated}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            handleSendMessage();
          }}
          className={styles.sendBtn}
          aria-label="Send message"
        >
          {isStreaming ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
          <span>Send</span>
        </button>
      </div>

      <RfpUploaderModal
        isOpen={isRfpModalOpen}
        onClose={() => setIsRfpModalOpen(false)}
        onBlueprintExtracted={handleRfpBlueprintExtracted}
        currency={currency}
        isNoir={isNoir}
      />
    </div>
  );
}

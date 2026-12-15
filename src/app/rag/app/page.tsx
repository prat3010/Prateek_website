"use client";

import { useState, useEffect, useCallback, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { m } from "framer-motion";
import {
  BarChart3,
  Clock,
  FileText,
  GitBranch,
  Key,
  Lock,
  MessageSquare,
  Orbit,
  Plug,
  Search,
  Settings,
  ShieldCheck,
  Users,
  Zap,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { RetrieverClient } from "@/lib/rag-client";
import { OverviewPanel } from "@/components/rag/OverviewPanel";
import { ChatPanel } from "@/components/rag/ChatPanel";
import { DocumentsPanel } from "@/components/rag/DocumentsPanel";
import { SearchPanel } from "@/components/rag/SearchPanel";
import { CachePanel } from "@/components/rag/CachePanel";
import { ConfigPanel } from "@/components/rag/ConfigPanel";
import { TeamPanel } from "@/components/rag/TeamPanel";
import { IntegrationsPanel } from "@/components/rag/IntegrationsPanel";
import { GatewayPanel } from "@/components/rag/GatewayPanel";
import { GuardrailsPanel } from "@/components/rag/GuardrailsPanel";
import { VectorVisualizerPanel } from "@/components/rag/VectorVisualizerPanel";
import { ApiKeysPanel } from "@/components/rag/ApiKeysPanel";
import { QuickLaunchWizardModal } from "@/components/rag/QuickLaunchWizardModal";
import { RagErrorBoundary } from "@/components/rag/ErrorBoundary";
import { WorkspaceSwitcher } from "@/components/ui/WorkspaceSwitcher";
import styles from "@/components/rag/ragStyles";

type SubViewTab =
  | "overview"
  | "chat"
  | "upload"
  | "search"
  | "cache"
  | "config"
  | "keys"
  | "team"
  | "visualizer"
  | "integrations"
  | "gateway"
  | "guardrails";

export default function RagAppStudioPage() {
  const router = useRouter();
  const { user, loading: authLoading, getAccessToken, loginWithGoogle } = useAuth();

  const [activeTab, setActiveTab] = useState<SubViewTab>("overview");
  const [tenantId, setTenantId] = useState<string>("");
  const [apiKey, setApiKey] = useState<string>("");
  const [userId, setUserId] = useState<string>("");
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [client, setClient] = useState<RetrieverClient | null>(null);
  const [tenantLoading, setTenantLoading] = useState<boolean>(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [planTier, setPlanTier] = useState<string>("starter");
  const [trialDaysRemaining, setTrialDaysRemaining] = useState<number>(7);
  const [isPaidSubscription, setIsPaidSubscription] = useState<boolean>(false);
  const [isExpired, setIsExpired] = useState<boolean>(false);
  const [showQuickWizard, setShowQuickWizard] = useState<boolean>(false);
  const [isUpgradedCelebration, setIsUpgradedCelebration] = useState<boolean>(false);
  const [advancedOpen, setAdvancedOpen] = useState<boolean>(false);

  const initWorkspace = useCallback(async () => {
    if (!user) {
      setTenantId("");
      setApiKey("");
      setUserId("");
      setClient(null);
      setTenantLoading(false);
      return;
    }

    setTenantLoading(true);
    try {
      const token = await getAccessToken();
      if (!token) {
        setClient(null);
        return;
      }

      const res = await fetch("/api/rag/tenant", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!res.ok) {
        console.warn("RAG Studio workspace resolution failed:", res.status);
        setClient(null);
        return;
      }

      const data = await res.json();
      const resolvedTenant = data.tenantId;
      const resolvedUser = data.userId || user.id;

      if (!data.apiKey) {
        console.warn("RAG Studio workspace did not return a tenant API key.");
        setClient(null);
        return;
      }

      setTenantId(resolvedTenant);
      setApiKey(data.apiKey);
      setUserId(resolvedUser);
      setIsAdmin(data.role === "owner" || data.role === "admin");
      setPlanTier(data.planTier || "starter");
      setTrialDaysRemaining(data.trialDaysRemaining ?? 7);
      setIsPaidSubscription(data.isPaidSubscription ?? false);
      setIsExpired(data.isExpired ?? false);

      const cli = new RetrieverClient({
        apiUrl: process.env.NEXT_PUBLIC_RETRIEVER_API_URL || "https://rag.prateeq.in",
        tenantId: resolvedTenant,
        apiKey: data.apiKey,
        userId: resolvedUser,
      });
      setClient(cli);

      if (typeof window !== "undefined") {
        const urlParams = new URLSearchParams(window.location.search);
        if (urlParams.get("upgraded") === "true") {
          setIsUpgradedCelebration(true);
        }
        if (urlParams.get("onboarding") === "true") {
          setShowQuickWizard(true);
        }
        const rawTab = urlParams.get("tab");
        const requestedTab = rawTab === "apikeys" ? "keys" : rawTab;
        const validTabs: SubViewTab[] = [
          "overview",
          "chat",
          "upload",
          "search",
          "cache",
          "config",
          "keys",
          "team",
          "visualizer",
          "integrations",
          "gateway",
          "guardrails",
        ];
        if (requestedTab && validTabs.includes(requestedTab as SubViewTab)) {
          setActiveTab(requestedTab as SubViewTab);
          if (["visualizer", "integrations", "gateway", "guardrails"].includes(requestedTab)) {
            setAdvancedOpen(true);
          }
        }
      }
    } catch (err) {
      console.warn("RAG Studio workspace resolution warning:", err);
      setClient(null);
    } finally {
      setTenantLoading(false);
    }
  }, [user, getAccessToken]);

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace(`/login?context=rag&redirect_to=${encodeURIComponent("/rag/app")}`);
    }
  }, [authLoading, user, router]);

  useEffect(() => {
    if (!authLoading && user) {
      const timer = setTimeout(() => {
        void initWorkspace();
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [authLoading, user, initWorkspace]);

  const handleExitStudio = () => {
    router.push("/rag");
  };

  const coreNavItems: { id: SubViewTab; label: string; icon: ReactNode }[] = [
    { id: "overview", label: "Overview & Usage", icon: <BarChart3 size={15} aria-hidden="true" /> },
    { id: "upload", label: "Knowledge & Documents", icon: <FileText size={15} aria-hidden="true" /> },
    { id: "chat", label: "Chat Studio", icon: <MessageSquare size={15} aria-hidden="true" /> },
    { id: "search", label: "Search Inspector", icon: <Search size={15} aria-hidden="true" /> },
    { id: "cache", label: "Semantic Cache", icon: <Zap size={15} aria-hidden="true" /> },
    { id: "config", label: "AI Persona & Widget", icon: <Settings size={15} aria-hidden="true" /> },
    { id: "keys", label: "API Keys & SDK", icon: <Key size={15} aria-hidden="true" /> },
    { id: "team", label: "Team & Access", icon: <Users size={15} aria-hidden="true" /> },
  ];

  const advancedNavItems: { id: SubViewTab; label: string; icon: ReactNode }[] = [
    { id: "visualizer", label: "Vector Space Visualizer", icon: <Orbit size={15} aria-hidden="true" /> },
    { id: "integrations", label: "Connectors & Ingestion", icon: <Plug size={15} aria-hidden="true" /> },
    { id: "gateway", label: "Model Router & Fallback", icon: <GitBranch size={15} aria-hidden="true" /> },
    { id: "guardrails", label: "Safety & Guardrails", icon: <ShieldCheck size={15} aria-hidden="true" /> },
  ];

  const allNavItems = [...coreNavItems, ...advancedNavItems];

  return (
    <div className={styles.landingWrapper} style={{ minHeight: "100vh", background: "var(--color-bg, #0b0f19)" }}>
      {/* Sleek Unified 56px B2B AI Studio Top Header Bar */}
      <header className={styles.studioTopBar}>
        <div className={styles.studioTopLeft}>
          <Link href="/rag" className={styles.studioBrandTitle}>
            <Zap size={16} aria-hidden="true" />
            <span>Retriever Studio</span>
          </Link>
          <span className={styles.tenantPill}>
            {tenantLoading ? "Loading…" : tenantId ? `Tenant: ${tenantId.slice(0, 8)}…` : "Demo Tier"}
          </span>
        </div>

        <div className={styles.studioTopCenter}>
          {planTier === "pro" || planTier === "business" ? (
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.4rem",
                padding: "0.25rem 0.75rem",
                borderRadius: "20px",
                background: "rgba(0, 230, 118, 0.12)",
                border: "1px solid #00E676",
                fontSize: "0.78rem",
                color: "#00E676",
                fontWeight: 600,
              }}
            >
              <Zap size={14} aria-hidden="true" />
              <span>{planTier.toUpperCase()} WORKSPACE (Active)</span>
            </div>
          ) : (
            <Link
              href="/rag#pricing"
              className={`${styles.trialPillCompact} ${trialDaysRemaining <= 0 ? styles.trialPillExpired : ""}`}
            >
              <span style={{ display: "inline-flex", alignItems: "center" }}>
                {trialDaysRemaining <= 0 ? <Lock size={13} aria-hidden="true" /> : <Clock size={13} aria-hidden="true" />}
              </span>
              <span>
                {trialDaysRemaining <= 0
                  ? "Trial Expired (Soft Paywall Active)"
                  : `${trialDaysRemaining} Days Starter Trial`}
              </span>
              <span style={{ fontSize: "0.7rem", opacity: 0.8 }}>→ Upgrade</span>
            </Link>
          )}
        </div>

        <div className={styles.studioTopRight}>
          <WorkspaceSwitcher active="rag" variant="inline" />

          <button
            onClick={() => setShowQuickWizard(true)}
            className="comic-btn comic-btn-outline"
            style={{ padding: "0.25rem 0.65rem", fontSize: "0.75rem" }}
          >
            Quick Setup
          </button>

          {authLoading ? (
            <button
              className="comic-btn comic-btn-blue"
              style={{ padding: "0.25rem 0.65rem", fontSize: "0.78rem", opacity: 0.6 }}
              disabled
            >
              Sign In
            </button>
          ) : user ? (
            <span className={styles.userBadgePill}>
              <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#00E676", display: "inline-block" }} />
              {user.email} {isAdmin ? "(Owner)" : ""}
            </span>
          ) : (
            <button
              onClick={() => loginWithGoogle("/rag/app")}
              className="comic-btn comic-btn-blue"
              style={{ padding: "0.25rem 0.65rem", fontSize: "0.78rem" }}
            >
              Sign In
            </button>
          )}

          <button className={styles.exitStudioBtn} onClick={handleExitStudio}>
            Exit Studio →
          </button>
        </div>
      </header>

      {/* Mobile Drawer Toggle */}
      <button
        className={styles.mobileToggleBtn}
        onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
      >
        <span>≡</span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: "0.45rem" }}>
          {allNavItems.find((n) => n.id === activeTab)?.icon}
          <span>{allNavItems.find((n) => n.id === activeTab)?.label}</span>
        </span>
      </button>

      {/* Phase 2 Left Sidebar Studio Grid */}
      <div className={styles.studioContainer}>
        {/* Left Sidebar Navigation */}
        <aside className={`${styles.studioSidebar} ${mobileMenuOpen ? styles.mobileSidebarOpen : ""}`}>
          <div className={styles.sidebarTitle}>Core Essentials</div>
          <nav className={styles.sidebarNav} role="tablist" aria-label="Retriever Studio Core Views">
            {coreNavItems.map((item) => (
              <button
                key={item.id}
                role="tab"
                aria-selected={activeTab === item.id}
                tabIndex={activeTab === item.id ? 0 : -1}
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`${styles.sidebarItem} ${activeTab === item.id ? styles.sidebarItemActive : ""}`}
              >
                {activeTab === item.id && (
                  <m.span
                    layoutId="ragStudioTabPill"
                    className={styles.sidebarTabPill}
                    transition={{ type: "spring", stiffness: 400, damping: 32 }}
                  />
                )}
                <span style={{ position: "relative", zIndex: 1, display: "inline-flex", alignItems: "center" }}>{item.icon}</span>
                <span style={{ position: "relative", zIndex: 1 }}>{item.label}</span>
              </button>
            ))}
          </nav>

          {/* Advanced Batteries Collapsible Section */}
          <div style={{ marginTop: "1.25rem", borderTop: "1px solid var(--color-border, #222)", paddingTop: "1rem" }}>
            <button
              onClick={() => setAdvancedOpen(!advancedOpen)}
              style={{
                width: "100%",
                background: "transparent",
                border: "none",
                color: "var(--color-text-muted)",
                fontSize: "0.75rem",
                textTransform: "uppercase",
                letterSpacing: "0.05em",
                fontWeight: 700,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                cursor: "pointer",
                padding: "0.25rem 0.5rem",
              }}
            >
              <span>Developer Tools ({advancedNavItems.length})</span>
              <span>{advancedOpen ? "▲" : "▼"}</span>
            </button>

            {advancedOpen && (
              <nav className={styles.sidebarNav} style={{ marginTop: "0.5rem" }} role="tablist" aria-label="Retriever Studio Developer Tools">
                {advancedNavItems.map((item) => (
                  <button
                    key={item.id}
                    role="tab"
                    aria-selected={activeTab === item.id}
                    tabIndex={activeTab === item.id ? 0 : -1}
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`${styles.sidebarItem} ${activeTab === item.id ? styles.sidebarItemActive : ""}`}
                  >
                    {activeTab === item.id && (
                      <m.span
                        layoutId="ragStudioTabPill"
                        className={styles.sidebarTabPill}
                        transition={{ type: "spring", stiffness: 400, damping: 32 }}
                      />
                    )}
                    <span style={{ position: "relative", zIndex: 1, display: "inline-flex", alignItems: "center" }}>{item.icon}</span>
                    <span style={{ position: "relative", zIndex: 1 }}>{item.label}</span>
                  </button>
                ))}
              </nav>
            )}
          </div>
        </aside>

        {/* Main Sub-View Content Panel Container */}
        <div className={styles.panelContainer}>
          <RagErrorBoundary>
            {/* Post-Purchase Celebratory Banner */}
            {isUpgradedCelebration && (
              <div
                style={{
                  background: "rgba(0, 230, 118, 0.12)",
                  border: "1px solid #00E676",
                  borderRadius: "8px",
                  padding: "0.85rem 1.25rem",
                  marginBottom: "1.25rem",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  color: "var(--color-text)",
                  fontSize: "0.875rem",
                }}
              >
                <span>
                  <strong>Subscription Active:</strong> Welcome to Retriever {planTier.toUpperCase()}! Your workspace limits are now {planTier === "business" ? "10,000,000" : planTier === "pro" ? "1,500,000" : "250,000"} monthly tokens with {planTier === "business" ? "500" : planTier === "pro" ? "100" : "20"} documents and priority hybrid search unlocked.
                </span>
                <button
                  type="button"
                  onClick={() => setIsUpgradedCelebration(false)}
                  aria-label="Dismiss subscription notification"
                  style={{
                    background: "transparent",
                    border: "none",
                    color: "#00E676",
                    fontSize: "1rem",
                    cursor: "pointer",
                    fontWeight: 700,
                  }}
                >
                  ✕
                </button>
              </div>
            )}

            {/* Expired / Inactive Subscription Alert */}
            {isExpired && (
              <div
                style={{
                  background: "rgba(255, 77, 77, 0.12)",
                  border: "1px solid #FF5252",
                  borderRadius: "8px",
                  padding: "0.85rem 1.25rem",
                  marginBottom: "1.25rem",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  color: "var(--color-text)",
                  fontSize: "0.875rem",
                  gap: "1rem",
                }}
              >
                <span>
                  <strong>Workspace Restricted:</strong> Your 7-day free trial or subscription is inactive. Document uploads and chat queries are paused until renewal.
                </span>
                <Link
                  href="/rag?upgrade=true"
                  style={{
                    background: "var(--color-accent, #00E676)",
                    color: "#000",
                    fontWeight: 700,
                    padding: "0.45rem 0.95rem",
                    borderRadius: "6px",
                    textDecoration: "none",
                    fontSize: "0.8rem",
                    whiteSpace: "nowrap",
                  }}
                >
                  Renew or Upgrade
                </Link>
              </div>
            )}

            <OverviewPanel client={client} hidden={activeTab !== "overview"} onNavigateTab={(tab) => setActiveTab(tab as SubViewTab)} />
            <DocumentsPanel client={client} hidden={activeTab !== "upload"} isExpired={isExpired} />
            <ChatPanel client={client} hidden={activeTab !== "chat"} isExpired={isExpired} />
            <SearchPanel client={client} hidden={activeTab !== "search"} />
            <CachePanel client={client} hidden={activeTab !== "cache"} />
            <ConfigPanel
              client={client}
              config={
                client
                  ? {
                      apiUrl: process.env.NEXT_PUBLIC_RETRIEVER_API_URL || "https://rag.prateeq.in",
                      tenantId,
                      apiKey,
                      userId,
                    }
                  : null
              }
              onSave={(cfg) => {
                setTenantId(cfg.tenantId);
                setApiKey(cfg.apiKey);
                setUserId(cfg.userId);
                setClient(new RetrieverClient(cfg));
              }}
              onClear={() => {
                setTenantId("");
                setApiKey("");
                setUserId("");
                setClient(null);
              }}
              hidden={activeTab !== "config"}
            />
            <ApiKeysPanel hidden={activeTab !== "keys"} tenantId={tenantId} apiKey={apiKey} planTier={planTier} />
            <TeamPanel
              hidden={activeTab !== "team"}
              tenantId={tenantId}
              planTier={planTier}
              isPaidSubscription={isPaidSubscription}
              trialDaysRemaining={trialDaysRemaining}
              isExpired={isExpired}
            />
            <VectorVisualizerPanel client={client} hidden={activeTab !== "visualizer"} />
            <IntegrationsPanel hidden={activeTab !== "integrations"} tenantId={tenantId} />
            <GatewayPanel client={client} hidden={activeTab !== "gateway"} />
            <GuardrailsPanel client={client} hidden={activeTab !== "guardrails"} />

            <QuickLaunchWizardModal
              isOpen={showQuickWizard}
              onClose={() => setShowQuickWizard(false)}
              tenantId={tenantId}
              apiKey={apiKey}
              client={client}
              onSuccessComplete={() => {
                setShowQuickWizard(false);
                setActiveTab("chat");
              }}
            />
          </RagErrorBoundary>
        </div>
      </div>
    </div>
  );
}

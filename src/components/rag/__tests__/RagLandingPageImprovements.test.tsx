import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { HeroCognitiveSandbox } from "../HeroCognitiveSandbox";
import { PricingSection } from "../PricingSection";
import RagLandingPage from "@/app/rag/page";

const mockSearchResponse = {
  query: "What are the payment terms, milestone split, and deliverable standards for a SaaS build?",
  results: [
    {
      chunkId: "84348cd0-7d0e-4700-9ad8-5c3b7f9a5a56",
      documentId: "6faee03a-3cf1-4e10-9684-ea29bd3f3513",
      content:
        "[Document: 04_commercial_governance_and_sow.md]\n1. **50/50 Milestone Escrow Structure:**\n- 50% Upfront Deposit: Required prior to initiating development.",
      score: 6.528,
      metadata: {},
    },
  ],
  searchMeta: {
    strategy: "exact_cache_hit",
    totalCandidates: 2,
    returnedResults: 1,
    durationMs: 14.2,
    stages: {
      embeddingMs: 0.0,
      searchMs: 0.0,
      fusionMs: 0.0,
    },
  },
};

// Mocks
const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
}));

const mockUseAuth = vi.fn();
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => mockUseAuth(),
}));

const mockScrollTo = vi.fn();
vi.mock("lenis/react", () => ({
  useLenis: () => ({
    scrollTo: mockScrollTo,
  }),
}));

vi.mock("sonner", () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
  },
}));

vi.mock("@/components/ui/MagneticButton", () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/components/ui/TiltCard", () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/components/ScrollSection/ScrollSection", () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/components/rag/ArchitectureComparisonCanvas", () => ({
  ArchitectureComparisonCanvas: () => <div id="architecture">Architecture Canvas</div>,
}));

vi.mock("@/components/rag/BatteriesBentoMatrix", () => ({
  BatteriesBentoMatrix: () => <div>Batteries Bento</div>,
}));

vi.mock("@/components/rag/TcoCalculator", () => ({
  TcoCalculator: () => <div>TCO Calculator</div>,
}));

vi.mock("@/components/rag/BenchmarkSection", () => ({
  BenchmarkSection: () => <div id="benchmarks">Benchmarks</div>,
}));

vi.mock("@/components/rag/InteractiveWidgetCustomizer", () => ({
  InteractiveWidgetCustomizer: () => <div id="widget-customizer">Widget Customizer</div>,
}));

vi.mock("@/components/rag/ComparisonSection", () => ({
  ComparisonSection: () => <div>Comparison Section</div>,
}));

vi.mock("@/components/rag/DeveloperApiSection", () => ({
  DeveloperApiSection: () => <div>Developer API</div>,
}));

vi.mock("@/components/rag/SegmentedPersonaSection", () => ({
  SegmentedPersonaSection: () => <div>Segmented Personas</div>,
}));

vi.mock("@/components/rag/FloatingChatWidget", () => ({
  FloatingChatWidget: () => <div>Floating Chat Widget</div>,
}));

describe("RAG Landing Page Improvements", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseAuth.mockReturnValue({
      user: null,
      loading: false,
      getAccessToken: vi.fn().mockResolvedValue(null),
    });

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => mockSearchResponse,
    });
  });

  describe("HeroCognitiveSandbox", () => {
    it("renders the live tenant context pill and performs live query on mount", async () => {
      render(<HeroCognitiveSandbox />);

      expect(
        screen.getByText("Querying Live Index: Prateeq Engineering SOW & Scoping Knowledge")
      ).toBeInTheDocument();
      expect(screen.getByText("LIVE COGNITIVE REPL • rag.prateeq.in")).toBeInTheDocument();

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          "/api/rag/guest/search",
          expect.objectContaining({
            method: "POST",
          })
        );
      });

      await waitFor(() => {
        // Source filename parsed from [Document: ...]
        expect(screen.getByText(/04_commercial_governance_and_sow.md/)).toBeInTheDocument();
        // Top score rendered from real result
        expect(screen.getByText(/Top Score: 6.528/)).toBeInTheDocument();
        // Server telemetry strategy
        expect(screen.getByText(/EXACT CACHE HIT/)).toBeInTheDocument();
      });
    });

    it("displays honest connection notice and retry button on fetch failure without fake numbers", async () => {
      global.fetch = vi.fn().mockRejectedValue(new Error("Network connection lost"));

      render(<HeroCognitiveSandbox />);

      await waitFor(() => {
        expect(screen.getByRole("alert")).toBeInTheDocument();
        expect(screen.getByText(/Network connection lost/)).toBeInTheDocument();
        expect(screen.getByRole("button", { name: /retry/i })).toBeInTheDocument();
      });

      // Assert that synthetic fallback values are NOT present
      expect(screen.queryByText("16.4ms")).toBeNull();
      expect(screen.queryByText("0.978 (High)")).toBeNull();
    });

    it("surfaces specific HTTP status messages for upstream errors", async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 502,
        json: async () => ({}),
      });

      render(<HeroCognitiveSandbox />);

      await waitFor(() => {
        expect(screen.getByRole("alert")).toBeInTheDocument();
        expect(screen.getByText(/HTTP 502/)).toBeInTheDocument();
      });
    });

    it("renders Convex Fusion label and server rerank/overhead breakdown", async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          query: "test",
          results: [
            {
              chunkId: "c1",
              documentId: "d1",
              content: "[Document: sow.md]\nMilestone payment terms.",
              score: 9.1,
            },
          ],
          searchMeta: {
            strategy: "hybrid_convex_reranked",
            durationMs: 1000,
            stages: { embeddingMs: 200, searchMs: 300, fusionMs: 5 },
            totalCandidates: 10,
            returnedResults: 1,
          },
        }),
      });

      render(<HeroCognitiveSandbox />);

      await waitFor(() => {
        expect(screen.getByText("3. Convex Fusion")).toBeInTheDocument();
        expect(screen.getByText("4. Rerank / Overhead")).toBeInTheDocument();
        expect(screen.getByText("495.0 ms")).toBeInTheDocument();
        expect(screen.getByText("5. Network Transit")).toBeInTheDocument();
      });
    });
  });

  describe("PricingSection unauthenticated routing", () => {
    it("routes unauthenticated users clicking Starter to /login?context=rag&redirect_to=/rag/app?onboarding=true", () => {
      render(<PricingSection />);
      const starterBtn = screen.getByRole("button", { name: /start 7-day free trial/i });
      fireEvent.click(starterBtn);

      expect(mockPush).toHaveBeenCalledWith(
        `/login?context=rag&redirect_to=${encodeURIComponent("/rag/app?onboarding=true")}`
      );
    });

    it("routes unauthenticated users clicking Pro to /login?context=rag&redirect_to=...#pricing", () => {
      render(<PricingSection />);
      const proBtn = screen.getByRole("button", { name: /upgrade to pro/i });
      fireEvent.click(proBtn);

      expect(mockPush).toHaveBeenCalledWith(
        expect.stringContaining("/login?context=rag&redirect_to=")
      );
      expect(mockPush).toHaveBeenCalledWith(
        expect.stringContaining(encodeURIComponent("#pricing"))
      );
    });

    it("fails closed on incomplete Razorpay callback fields without sentinels or upgraded redirect", async () => {
      const { toast } = await import("sonner");
      type CheckoutOptions = {
        handler: (response: Record<string, unknown>) => Promise<void>;
      };
      let capturedOptions: CheckoutOptions | null = null;
      const originalRazorpay = (window as unknown as { Razorpay?: unknown }).Razorpay;
      const openMock = vi.fn();
      (window as unknown as { Razorpay?: unknown }).Razorpay = function (options: CheckoutOptions) {
        capturedOptions = options;
        return { open: openMock };
      };

      mockUseAuth.mockReturnValue({
        user: { email: "client@example.com" },
        loading: false,
        getAccessToken: vi.fn().mockResolvedValue("token-123"),
      });

      const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/v1/config/pricing")) {
          return new Response("{}", { status: 404 });
        }
        if (url.includes("/api/client/create-razorpay-subscription")) {
          return new Response(
            JSON.stringify({ keyId: "rzp_test_key", subscriptionId: "sub_razorpay_1" }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ success: true }), { status: 200 });
      });
      vi.stubGlobal("fetch", fetchMock);

      try {
        render(<PricingSection />);
        fireEvent.click(screen.getByRole("button", { name: /upgrade to pro/i }));

        await waitFor(() => expect(capturedOptions).not.toBeNull());
        await capturedOptions!.handler({});
        await capturedOptions!.handler({
          razorpay_subscription_id: "sub_razorpay_1",
          razorpay_payment_id: "pay_1",
        });
        await capturedOptions!.handler({
          razorpay_subscription_id: "sub_razorpay_1",
          razorpay_signature: "sig_1",
        });

        const verifyCalls = fetchMock.mock.calls.filter((call) =>
          String(call[0]).includes("/api/client/verify-razorpay-subscription")
        );
        expect(verifyCalls).toHaveLength(0);
        const serializedCalls = JSON.stringify(fetchMock.mock.calls);
        expect(serializedCalls).not.toContain("pay_verified");
        expect(serializedCalls).not.toContain("sig_verified");
        expect(mockPush).not.toHaveBeenCalledWith("/rag/app?upgraded=true");
        expect(toast.error).toHaveBeenCalled();
      } finally {
        if (originalRazorpay === undefined) {
          delete (window as unknown as { Razorpay?: unknown }).Razorpay;
        } else {
          (window as unknown as { Razorpay?: unknown }).Razorpay = originalRazorpay;
        }
        vi.unstubAllGlobals();
      }
    });
  });

  describe("RagLandingPage layout & stats strip", () => {
    it("delegates section navigation to main Navbar without rendering duplicate in-page nav", async () => {
      render(<RagLandingPage />);
      await waitFor(() => expect(global.fetch).toHaveBeenCalled());

      expect(screen.queryByRole("navigation", { name: /quick page navigation/i })).toBeNull();
    });

    it("renders Hero Micro-Stats Strip with all production metrics", async () => {
      render(<RagLandingPage />);
      await waitFor(() => expect(global.fetch).toHaveBeenCalled());

      expect(screen.getByText("~272ms Edge / ~2.20s DB p50")).toBeInTheDocument();
      expect(screen.getByText("PostgreSQL RLS Multi-Tenancy")).toBeInTheDocument();
      expect(screen.getByText("$0 Local Embedding Cost")).toBeInTheDocument();
      expect(screen.getByText("1-Line Drop-In Script")).toBeInTheDocument();
    });

    it("routes unauthenticated Hero CTA to unified login with rag context", async () => {
      render(<RagLandingPage />);
      await waitFor(() => expect(global.fetch).toHaveBeenCalled());

      const heroCta = screen.getByRole("link", { name: /start free sandbox/i });
      expect(heroCta).toHaveAttribute(
        "href",
        `/login?context=rag&redirect_to=${encodeURIComponent("/rag/app?onboarding=true")}`
      );
    });

    it("routes authenticated Hero CTA directly to app studio", async () => {
      mockUseAuth.mockReturnValue({
        user: { id: "test-user-id", email: "tester@example.com" },
        loading: false,
        getAccessToken: vi.fn().mockResolvedValue("test-token"),
      });

      render(<RagLandingPage />);
      await waitFor(() => expect(global.fetch).toHaveBeenCalled());

      const heroCta = screen.getByRole("link", { name: /start free sandbox/i });
      expect(heroCta).toHaveAttribute("href", "/rag/app?onboarding=true");
    });

    it("handles hero secondary CTA click by updating history hash and scrolling to #sandbox-demo", async () => {
      const replaceStateSpy = vi.spyOn(window.history, "replaceState");
      render(<RagLandingPage />);
      await waitFor(() => expect(global.fetch).toHaveBeenCalled());

      const demoCta = screen.getByRole("link", { name: /test live dogfooding sandbox/i });
      fireEvent.click(demoCta);

      expect(mockScrollTo).toHaveBeenCalledWith("#sandbox-demo", {
        duration: 1.2,
        offset: -120, // NAVBAR_SCROLL_OFFSET (-80) - 40
      });
      expect(replaceStateSpy).toHaveBeenCalledWith(null, "", "#sandbox-demo");
    });

    it("scrolls to hash target on mount if window.location.hash is present", async () => {
      window.location.hash = "#benchmarks";

      render(<RagLandingPage />);
      await waitFor(() => expect(global.fetch).toHaveBeenCalled());

      // Wait for the hash timer (50ms) to fire wrapped in act
      await React.act(async () => {
        await new Promise((r) => setTimeout(r, 80));
      });

      expect(mockScrollTo).toHaveBeenCalledWith("#benchmarks", {
        duration: 1.0,
        offset: -120,
      });

      // Reset hash
      window.location.hash = "";
    });
  });

  describe("FloatingChatWidget guest proxy configuration", () => {
    it("injects the widget without a browser API key and points it at the guest proxy", async () => {
      const { FloatingChatWidget: ActualFloatingChatWidget } =
        await vi.importActual<typeof import("../FloatingChatWidget")>("../FloatingChatWidget");
      render(<ActualFloatingChatWidget />);
      const script = document.getElementById("retriever-floating-widget-script");
      expect(script).toBeInTheDocument();
      expect(script).not.toHaveAttribute("data-key");
      expect(script).toHaveAttribute("data-tenant", "guest");
      expect(script).toHaveAttribute("data-api-url", "/api/rag/guest");
      expect(script?.getAttribute("src")).toContain("https://rag.prateeq.in/widget.js");
    });
  });

  describe("Audit UI/UX regression checks", () => {
    it("renders BatteriesBentoMatrix with defined CSS module classes (never undefined) and filters categories", async () => {
      const { BatteriesBentoMatrix: ActualBatteries } =
        await vi.importActual<typeof import("../BatteriesBentoMatrix")>("../BatteriesBentoMatrix");
      const { container } = render(<ActualBatteries />);

      const section = container.querySelector("section#batteries");
      expect(section).toBeInTheDocument();
      expect(section?.className).toBeTruthy();
      expect(section?.className).not.toContain("undefined");

      const filterBtns = screen.getAllByRole("button");
      expect(filterBtns.length).toBe(6);
      filterBtns.forEach((btn) => {
        expect(btn.className).toBeTruthy();
        expect(btn.className).not.toContain("undefined");
      });

      fireEvent.click(screen.getByRole("button", { name: /Core Retrieval \(4\)/i }));
      expect(screen.getByText("Sublinear BM25 Keyword Search")).toBeInTheDocument();
      expect(screen.queryByText("RLM Python REPL Execution Sandbox")).toBeNull();
    });

    it("formats raw Markdown chunks cleanly inside InteractiveWidgetCustomizer Live Preview", async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          results: [
            {
              content:
                "[Document: 05_retriever_product_architecture.md]\n## 1. Product Overview\n**Retriever AI** is a standalone cognitive search engine.",
            },
          ],
        }),
      });

      const { InteractiveWidgetCustomizer: ActualCustomizer } =
        await vi.importActual<typeof import("../InteractiveWidgetCustomizer")>("../InteractiveWidgetCustomizer");
      render(<ActualCustomizer />);

      fireEvent.click(screen.getByRole("button", { name: /Open Live Widget Preview/i }));
      const input = screen.getByPlaceholderText("Type a test question…");
      fireEvent.change(input, { target: { value: "What is Retriever AI?" } });
      fireEvent.click(screen.getByRole("button", { name: "Send" }));

      await waitFor(() => {
        expect(screen.getByText(/Retriever AI is a standalone cognitive search engine\./)).toBeInTheDocument();
        expect(screen.getByText(/Source: 05_retriever_product_architecture\.md/)).toBeInTheDocument();
      });
      expect(screen.queryByText(/## 1\. Product Overview/)).toBeNull();
    });

    it("keeps ComparisonSection consistent with Lexical MaxSim and valid model labels", async () => {
      const { ComparisonSection: ActualComparison } =
        await vi.importActual<typeof import("../ComparisonSection")>("../ComparisonSection");
      render(<ActualComparison />);

      expect(screen.getByText(/Lexical MaxSim Rerank/i)).toBeInTheDocument();
      expect(screen.queryByText(/Cohere Rerank/i)).toBeNull();
      expect(screen.queryByText(/Gemini 2\.5\/3\.8/i)).toBeNull();
    });
  });
});

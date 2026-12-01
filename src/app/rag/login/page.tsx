"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Zap } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import styles from "@/components/rag/ragStyles";

export default function RagLoginPage() {
  const router = useRouter();
  const { loginWithGoogle } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const searchParams = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
  const nextTarget = searchParams?.get("next") || searchParams?.get("returnTo") || "/rag/app";

  useEffect(() => {
    router.replace(`/login?context=rag&redirect_to=${encodeURIComponent(nextTarget)}`);
  }, [nextTarget, router]);

  const handleGoogleLogin = async () => {
    setLoading(true);
    setError("");
    try {
      await loginWithGoogle(nextTarget);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Google Sign-In failed");
      setLoading(false);
    }
  };

  return (
    <div className={styles.authContainer}>
      <div className={styles.authCard}>
        <div style={{ display: "flex", justifyContent: "center", marginBottom: "0.75rem" }}>
          <Zap size={28} aria-hidden="true" />
        </div>
        <h1 className={styles.authTitle}>Sign In to Retriever AI</h1>
        <p className={styles.authDesc}>
          Access your AI Knowledge Base, manage documents, and get your 1-line website embed script.
        </p>

        {error && <p className={styles.error} style={{ marginBottom: "1rem" }}>{error}</p>}

        <button
          className="comic-btn comic-btn-blue"
          style={{ width: "100%", justifyContent: "center", marginBottom: "1rem" }}
          onClick={handleGoogleLogin}
          disabled={loading}
        >
          {loading ? "Authenticating..." : "Sign in with Google"}
        </button>

        <p style={{ fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
          Back to <Link href="/rag" style={{ color: "var(--color-link)" }}>Product Landing Page</Link>
        </p>
      </div>
    </div>
  );
}

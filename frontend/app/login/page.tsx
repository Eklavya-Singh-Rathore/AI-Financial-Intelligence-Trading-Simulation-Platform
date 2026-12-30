"use client";

import { ArrowRight, Eye, EyeOff, Github, X } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button, Input } from "@/components/ui";
import { authConfigured, supabaseBrowser } from "@/lib/supabase";
import { enterGuestWorkspace, getGuestSession, isGuestWorkspace, leaveGuestWorkspace } from "@/lib/localGuest";
import earthBackground from "./earth-background.webp";
import styles from "./landing.module.css";

const REPO_URL =
  "https://github.com/Eklavya-Singh-Rathore/AI-Financial-Intelligence-Trading-Simulation-Platform";

// Phase 7: drop any stored floating-chat session on an auth transition so the
// dock never resumes a previous (or another user's) conversation.
function clearAssistantSession() {
  try {
    localStorage.removeItem("assistant_session_id");
  } catch {
    /* localStorage unavailable — nothing to clear */
  }
}

async function wakeSleepingBackend(signal: AbortSignal) {
  try {
    const response = await fetch("/api/guest", { cache: "no-store", signal });
    if (!response.ok) return;
    const { wakeUrl } = await response.json();
    if (typeof wakeUrl !== "string") return;
    // Render may throttle server-to-server requests while it sleeps. The
    // browser asks Render to wake once, while the server verifies readiness.
    await fetch(wakeUrl, {
      mode: "no-cors",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      cache: "no-store",
      signal,
    });
  } catch {
    // The same-origin entry request owns loading, retry, and error feedback.
  }
}

export default function LandingPage() {
  const router = useRouter();
  const [authMode, setAuthMode] = useState<"signin" | "signup" | null>(null);
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [guestBusy, setGuestBusy] = useState(false);
  const [guestError, setGuestError] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("confirmation") === "failed") {
      setAuthMode("signin");
      setNotice("Sign in if you already confirmed your email. If the link expired, sign up again to request a new one.");
    }
  }, []);

  useEffect(() => {
    const el = dialog.current;
    if (authMode && el && !el.open) el.showModal();
    if (!authMode && el?.open) el.close();
  }, [authMode]);

  const openAuth = (mode: "signin" | "signup") => {
    setError(null);
    setNotice(null);
    setGuestError(null);
    setPassword("");
    setShowPw(false);
    setAuthMode(mode);
  };

  const continueAsGuest = async () => {
    setGuestBusy(true);
    setGuestError(null);
    const wake = new AbortController();
    void wakeSleepingBackend(wake.signal);
    try {
      await getGuestSession();
      clearAssistantSession();
      enterGuestWorkspace();
      // Keep the newly allocated per-document workspace through navigation.
      router.replace("/");
    } catch (err) {
      setGuestError(err instanceof Error ? err.message : String(err));
    } finally {
      wake.abort();
      setGuestBusy(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    const wake = new AbortController();
    try {
      const address = email.trim();
      const profileName = username.trim();
      if (authMode === "signup" && !profileName) {
        setError("Enter a username.");
        return;
      }
      setStarting(true);
      void wakeSleepingBackend(wake.signal);
      const ready = await fetch("/api/guest?mode=account", { method: "POST", cache: "no-store" });
      if (!ready.ok) {
        const problem = await ready.json().catch(() => null);
        throw new Error(problem?.error ?? "FinIntel could not start. Please try again.");
      }
      setStarting(false);
      const supabase = supabaseBrowser();
      if (authMode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: address,
          password,
          options: {
            data: { username: profileName },
            emailRedirectTo: new URL("/login/confirm", window.location.origin).toString(),
          },
        });
        if (error) throw error;
        if (!data.session) {
          openAuth("signin");
          setNotice("Check your inbox to confirm your email, then sign in.");
          return;
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: address, password });
        if (error?.code === "email_not_confirmed") {
          setError("Confirm your email using the link in your inbox, then try signing in again.");
          return;
        }
        if (error) throw error;
      }
      clearAssistantSession();
      if (isGuestWorkspace()) {
        leaveGuestWorkspace("/");
        return;
      }
      router.replace("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      wake.abort();
      setStarting(false);
      setBusy(false);
    }
  };

  return (
    <div className={styles.landing}>
      <Image src={earthBackground} alt="" fill unoptimized priority className={styles.artwork} />

      <header className="relative flex min-h-[4.5rem] items-center justify-between border-b border-white/15 px-[clamp(1.25rem,4.2vw,4rem)]">
        <span className={styles.wordmark}>FinIntel</span>
        <a
          href={REPO_URL}
          aria-label="FinIntel on GitHub"
          target="_blank"
          rel="noreferrer"
          className="grid size-11 place-items-center rounded-sm text-white hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <Github size={24} aria-hidden="true" />
        </a>
      </header>

      <section aria-labelledby="landing-title" className={styles.intro}>
        <h1 id="landing-title" className={styles.title}>
          <span>Study the market.</span>{" "}
          <span>Follow the evidence.</span>
        </h1>
        <p className="mx-auto mt-5 max-w-[52rem] text-base leading-relaxed text-neutral-300 sm:text-xl">
          Price charts, company financials, and multi-agent research for Indian equities.
        </p>
        <div className={styles.actions}>
          <Button variant="outline" className={styles.signIn} disabled={guestBusy} onClick={() => openAuth("signin")}>
            Sign in
          </Button>
          <Button className={styles.signUp} disabled={guestBusy} onClick={() => openAuth("signup")}>
            Sign up
          </Button>
        </div>
        <button
          type="button"
          onClick={continueAsGuest}
          disabled={guestBusy}
          className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-sm px-2 text-base underline underline-offset-4 hover:text-neutral-300 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60 sm:text-lg"
        >
          Continue as Guest <ArrowRight size={17} aria-hidden="true" />
        </button>
        {guestBusy && !authMode && <p role="status" className="mt-2 text-sm text-neutral-300">Starting FinIntel. This can take about a minute after it’s been idle.</p>}
        {guestError && !authMode && <p role="alert" className="mt-2 text-sm text-loss">{guestError}</p>}
      </section>

      <dialog ref={dialog} onClose={() => setAuthMode(null)} aria-labelledby="auth-title"
        onCancel={(event) => { if (busy || guestBusy) event.preventDefault(); }}
        className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[26rem] overflow-y-auto border border-line bg-surface p-6 text-ink shadow-lg backdrop:bg-black/35 sm:p-8">
        <button type="button" aria-label="Close" disabled={busy || guestBusy} onClick={() => setAuthMode(null)}
          className="absolute right-4 top-4 grid size-9 place-items-center text-ink-2 hover:bg-surface-2">
          <X size={18} />
        </button>
        <h2 id="auth-title" className="pr-9 font-editorial text-4xl">{authMode === "signup" ? "Create your account" : "Welcome back"}</h2>
        <p className="mt-1 text-sm text-ink-2">
          {authMode === "signup"
            ? "Create an account to save your watchlists and research."
            : "Use your email and password to access your saved watchlists and research."}
        </p>
        {!authConfigured() ? (
          <p role="alert" className="mt-5 text-sm text-loss">Account access is unavailable in this preview.</p>
        ) : (
          <form onSubmit={submit} className="mt-6 space-y-4">
            {authMode === "signup" && (
              <label className="block text-sm font-medium">
                Username
                <Input name="username" required maxLength={40} autoComplete="username" autoCapitalize="none"
                  value={username} onChange={(event) => setUsername(event.target.value)} className="mt-1 h-10" />
              </label>
            )}
            <label className="block text-sm font-medium">
              Email
              <Input name="email" type="email" required autoComplete={authMode === "signup" ? "email" : "username"}
                value={email} onChange={(event) => setEmail(event.target.value)} className="mt-1 h-10" />
            </label>
            <div>
              <label htmlFor="landing-password" className="block text-sm font-medium">Password</label>
              <span className="relative mt-1 block">
                <Input id="landing-password" name="password" type={showPw ? "text" : "password"}
                  required autoComplete={authMode === "signup" ? "new-password" : "current-password"}
                  value={password} onChange={(event) => setPassword(event.target.value)} className="h-10 pr-10" />
                <button type="button" aria-label={showPw ? "Hide password" : "Show password"} onClick={() => setShowPw(!showPw)}
                  className="absolute inset-y-0 right-0 grid w-10 place-items-center text-ink-3 hover:text-ink">
                  {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </span>
            </div>
            {error && <p role="alert" className="text-sm text-loss">{error}</p>}
            {notice && <p role="status" className="text-sm text-gain">{notice}</p>}
            {starting && <p role="status" className="text-sm text-ink-2">Starting FinIntel. This can take about a minute after it’s been idle.</p>}
            <Button type="submit" disabled={busy || guestBusy} className="h-11 w-full">
              {busy ? "Please wait…" : authMode === "signup" ? "Create account" : "Sign in"}
            </Button>
            <button type="button" disabled={busy || guestBusy} onClick={() => openAuth(authMode === "signup" ? "signin" : "signup")}
              className="w-full text-center text-sm text-accent underline underline-offset-4">
              {authMode === "signup" ? "Already have an account? Sign in" : "New to FinIntel? Create an account"}
            </button>
          </form>
        )}
        <button type="button" disabled={busy || guestBusy} onClick={continueAsGuest}
          className="mt-3 min-h-10 w-full text-sm text-ink-2 underline underline-offset-4 hover:text-ink disabled:opacity-60">
          Continue as Guest
        </button>
        {guestBusy && <p role="status" className="mt-2 text-sm text-ink-2">Starting FinIntel. This can take about a minute after it’s been idle.</p>}
        {guestError && <p role="alert" className="mt-2 text-sm text-loss">{guestError}</p>}
      </dialog>
    </div>
  );
}

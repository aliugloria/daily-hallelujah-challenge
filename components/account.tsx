"use client";

import type { Session } from "@supabase/supabase-js";
import { UserRound, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { importBrowserProgress, useProgressSync } from "../lib/progress-store";
import { refreshCloudProgress } from "../lib/cloud-progress";
import { getSupabaseClient } from "../lib/supabase";

export function AccountModal() {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [email, setEmail] = useState("");
  const [challengeEmail, setChallengeEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const sync = useProgressSync();

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });
    return () => subscription.unsubscribe();
  }, []);

  async function sendCode(address: string) {
    const client = getSupabaseClient();
    if (!client || busy) return;
    setBusy(true);
    setFeedback("");
    try {
      const { error } = await client.auth.signInWithOtp({ email: address });
      if (error) throw error;
      setChallengeEmail(address);
      setCode("");
      setFeedback("Check your email. Enter the sign-in code here, or open the confirmation link in this browser if you received a link.");
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Couldn’t send a sign-in code. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!challengeEmail) {
      await sendCode(email.trim());
      return;
    }
    const client = getSupabaseClient();
    if (!client || busy) return;
    setBusy(true);
    setFeedback("");
    try {
      const { error } = await client.auth.verifyOtp({ email: challengeEmail, token: code.trim(), type: "email" });
      if (error) throw error;
      setChallengeEmail("");
      setCode("");
      setFeedback("Signed in.");
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Couldn’t verify the code. Try again.");
    } finally {
      setBusy(false);
    }
  }


  async function signOut() {
    const client = getSupabaseClient();
    if (!client || busy) return;
    setBusy(true);
    setFeedback("");
    try {
      const { error } = await client.auth.signOut({ scope: "local" });
      if (error) throw error;
      setFeedback("Signed out on this device.");
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Couldn’t sign out. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        ref={trigger}
        className="inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-white/30 text-paper hover:bg-white/10 sm:size-11"
        type="button"
        aria-label="Account"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      >
        <UserRound size={18} aria-hidden="true" />
      </button>
      <dialog
        ref={dialog}
        onClose={() => trigger.current?.focus()}
        className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-3xl border border-white/20 bg-navy p-5 text-paper shadow-xl backdrop:bg-black/60 backdrop:backdrop-blur-[12px] sm:p-8"
        aria-labelledby="account-title"
      >
        <div className="flex items-center justify-between gap-4">
          <h2 id="account-title">{session ? "Your account" : "Sign in"}</h2>
          <form method="dialog">
            <button
              className="inline-flex size-11 items-center justify-center rounded-full border border-white/25 text-paper hover:bg-white/10"
              type="submit"
              aria-label="Close account"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </form>
        </div>

        <p className="italic text-xs">sign in to keep your streak going</p>

        {session === undefined ? (
          <p className="mt-4 text-muted" role="status">Checking sign-in…</p>
        ) : session ? (
          <div className="mt-5 flex flex-col items-start gap-4">
            <p className="max-w-full break-words text-muted">{session.user.email}</p>
            {sync && (
              <div className="grid gap-3">
                <p className="text-sm text-muted" role="status">
                  {sync.status === "error"
                    ? "Couldn’t sync progress. Try again when you’re connected."
                    : sync.importing ? "Importing progress…"
                    : sync.status === "loading" ? "Loading your progress…"
                    : sync.status === "syncing" ? "Saving your progress…"
                    : sync.imported ? "Browser progress imported and synced." : "Progress is synced to your account."}
                </p>
                {sync.canImport && !sync.importing && (
                  <div className="grid justify-items-start gap-2">
                    <p className="text-sm text-muted">Bring the streak and counts saved in this browser into your account.</p>
                    <button className="primary-button" type="button" onClick={importBrowserProgress}>
                      Import browser progress
                    </button>
                  </div>
                )}
                {sync.status === "error" && (
                  <button className="outline-button justify-self-start" type="button" onClick={refreshCloudProgress}>
                    Retry sync
                  </button>
                )}
              </div>
            )}
            <button className="outline-button" type="button" onClick={signOut} disabled={busy}>
              {busy ? "Signing out…" : "Sign out"}
            </button>
          </div>
        ) : (
          <form className="mt-5 grid gap-4" onSubmit={submit}>
            {challengeEmail ? (
              <>
                <p className="break-words text-sm text-muted">Email sent to {challengeEmail}</p>
                <label className="grid gap-2 text-sm font-semibold" key="code">
                  Sign-in code
                  <input
                    className="rounded-xl border border-white/30 bg-slate-950 px-4 py-3 text-base focus-visible:outline-2 focus-visible:outline-gold"
                    autoComplete="one-time-code"
                    inputMode="numeric"
                    pattern="[0-9]+"
                    required
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                  />
                </label>
              </>
            ) : (
              <label className="grid gap-2 text-sm font-semibold" key="email">
                Email address
                <input
                  className="rounded-xl border border-white/30 bg-slate-950 px-4 py-3 text-base focus-visible:outline-2 focus-visible:outline-gold"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </label>
            )}
            <button className="primary-button" type="submit" disabled={busy}>
              {busy ? (challengeEmail ? "Checking code…" : "Sending code…") : challengeEmail ? "Verify code" : "Send sign-in code"}
            </button>
            {challengeEmail && (
              <div className="flex flex-wrap gap-x-4">
                <button
                  className="text-link min-h-11 text-sm"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setChallengeEmail("");
                    setCode("");
                    setFeedback("");
                  }}
                >
                  Change email
                </button>
                <button className="text-link min-h-11 text-sm" type="button" disabled={busy} onClick={() => sendCode(challengeEmail)}>
                  Resend code
                </button>
              </div>
            )}
          </form>
        )}
        <p className="mt-4 text-sm text-muted empty:mt-0" role="status">{feedback}</p>
      </dialog>
    </>
  );
}

"use client";

import React, { useState } from "react";
import { Lock, Mail, User, Sparkles } from "lucide-react";
import { TrionLogo } from "./TrionLogo";
import { trionApi } from "@/lib/api";
import { TRANSLATIONS } from "@/lib/i18n";
import type { LanguageCode } from "@/lib/types";

export function AuthScreen({
  language,
  onAuthenticated,
  onEnterDemoMode,
}: {
  language: LanguageCode;
  onAuthenticated: (token: string, refreshToken: string) => void;
  onEnterDemoMode: () => void;
}) {
  const t = TRANSLATIONS[language];
  const [tab, setTab] = useState<"login" | "register">("register");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (tab === "register") {
        const res = await trionApi.register({
          email,
          password,
          display_name: displayName || "Friend",
          language,
        });
        onAuthenticated(res.access_token, res.refresh_token);
      } else {
        const res = await trionApi.login({ email, password });
        onAuthenticated(res.access_token, res.refresh_token);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative flex min-h-screen w-full items-center justify-center bg-trion-midnight px-4 py-10 text-trion-pearl">
      <div className="pointer-events-none absolute h-96 w-96 rounded-full bg-trion-deep/60 blur-[130px]" />

      <div className="relative z-10 w-full max-w-md rounded-3xl border border-trion-silver/20 bg-trion-deep/45 p-8 shadow-glow backdrop-blur-xl">
        <div className="mb-6 flex justify-center">
          <TrionLogo size="md" showTagline />
        </div>

        <h1 className="text-center text-2xl font-semibold">{t.authTitle}</h1>
        <p className="mt-1.5 text-center text-sm text-trion-silver/80">{t.authSubtitle}</p>

        <div className="mt-6 grid grid-cols-2 gap-2 rounded-2xl border border-trion-silver/15 bg-trion-midnight/60 p-1">
          <button
            type="button"
            onClick={() => setTab("register")}
            className={`rounded-xl py-2 text-xs font-semibold transition ${
              tab === "register"
                ? "bg-trion-pearl text-trion-midnight"
                : "text-trion-silver hover:text-trion-pearl"
            }`}
          >
            {t.registerTab}
          </button>
          <button
            type="button"
            onClick={() => setTab("login")}
            className={`rounded-xl py-2 text-xs font-semibold transition ${
              tab === "login"
                ? "bg-trion-pearl text-trion-midnight"
                : "text-trion-silver hover:text-trion-pearl"
            }`}
          >
            {t.loginTab}
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {tab === "register" && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-trion-silver">
                {t.displayNameLabel}
              </label>
              <div className="flex items-center gap-2 rounded-2xl border border-trion-silver/25 bg-trion-midnight/70 px-3.5 py-2.5">
                <User className="h-4 w-4 text-trion-silver/70" />
                <input
                  type="text"
                  required
                  minLength={2}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full bg-transparent text-sm text-trion-pearl outline-none"
                />
              </div>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-medium text-trion-silver">
              {t.emailLabel}
            </label>
            <div className="flex items-center gap-2 rounded-2xl border border-trion-silver/25 bg-trion-midnight/70 px-3.5 py-2.5">
              <Mail className="h-4 w-4 text-trion-silver/70" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-transparent text-sm text-trion-pearl outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-trion-silver">
              {t.passwordLabel}
            </label>
            <div className="flex items-center gap-2 rounded-2xl border border-trion-silver/25 bg-trion-midnight/70 px-3.5 py-2.5">
              <Lock className="h-4 w-4 text-trion-silver/70" />
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-transparent text-sm text-trion-pearl outline-none"
              />
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-400/40 bg-rose-950/50 px-3.5 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-2xl bg-trion-pearl py-3 text-sm font-semibold text-trion-midnight transition hover:bg-white disabled:opacity-50"
          >
            {loading ? "..." : tab === "register" ? t.registerBtn : t.loginBtn}
          </button>
        </form>

        <div className="mt-5 border-t border-trion-silver/15 pt-4">
          <button
            type="button"
            onClick={onEnterDemoMode}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-trion-silver/25 bg-trion-midnight/50 py-2.5 text-xs font-medium text-trion-silver transition hover:border-trion-pearl/50 hover:text-trion-pearl"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>{t.demoBypassBtn}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

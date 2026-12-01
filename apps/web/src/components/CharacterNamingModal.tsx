"use client";

import React, { useState } from "react";
import { Users } from "lucide-react";
import { TRANSLATIONS } from "@/lib/i18n";
import type { LanguageCode } from "@/lib/types";

export function CharacterNamingModal({
  language,
  initialMaleName = "",
  initialFemaleName = "",
  onSave,
}: {
  language: LanguageCode;
  initialMaleName?: string;
  initialFemaleName?: string;
  onSave: (maleName: string, femaleName: string) => Promise<void>;
}) {
  const t = TRANSLATIONS[language];
  const [maleName, setMaleName] = useState(initialMaleName);
  const [femaleName, setFemaleName] = useState(initialFemaleName);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const m = maleName.trim().replace(/\s+/g, " ");
    const f = femaleName.trim().replace(/\s+/g, " ");
    if (m.length < 2 || f.length < 2) {
      setError(t.nameErrorEmpty);
      return;
    }
    if (m.toLowerCase() === f.toLowerCase()) {
      setError(t.nameErrorDistinct);
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await onSave(m, f);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save names");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-trion-midnight/85 px-4 backdrop-blur-lg">
      <div className="w-full max-w-md rounded-3xl border border-trion-silver/25 bg-trion-deep/90 p-7 text-trion-pearl shadow-glow">
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-trion-silver/30 bg-trion-midnight">
            <Users className="h-5 w-5 text-trion-silver" />
          </div>
          <div>
            <h2 className="text-lg font-semibold">{t.namingTitle}</h2>
            <p className="text-xs text-trion-silver/80">{t.namingSubtitle}</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-trion-silver">
              {t.malePlaceholder}
            </label>
            <input
              type="text"
              value={maleName}
              onChange={(e) => setMaleName(e.target.value)}
              placeholder="Amir / Sardor / Alex..."
              className="w-full rounded-2xl border border-trion-silver/25 bg-trion-midnight/80 px-4 py-3 text-sm text-trion-pearl outline-none focus:border-trion-pearl"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-trion-silver">
              {t.femalePlaceholder}
            </label>
            <input
              type="text"
              value={femaleName}
              onChange={(e) => setFemaleName(e.target.value)}
              placeholder="Laylo / Madina / Luna..."
              className="w-full rounded-2xl border border-trion-silver/25 bg-trion-midnight/80 px-4 py-3 text-sm text-trion-pearl outline-none focus:border-trion-pearl"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-rose-400/40 bg-rose-950/50 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-2xl bg-trion-pearl py-3 text-sm font-semibold text-trion-midnight transition hover:bg-white disabled:opacity-50"
          >
            {saving ? "..." : t.saveNamesBtn}
          </button>
        </form>
      </div>
    </div>
  );
}

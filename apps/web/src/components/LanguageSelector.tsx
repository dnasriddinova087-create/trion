"use client";

import React from "react";
import { Globe, Check } from "lucide-react";
import { TrionLogo } from "./TrionLogo";
import { TRANSLATIONS } from "@/lib/i18n";
import type { LanguageCode } from "@/lib/types";

const LANG_OPTIONS: Array<{ code: LanguageCode; label: string; native: string }> = [
  { code: "uz", label: "Uzbek", native: "O‘zbek tili" },
  { code: "ru", label: "Russian", native: "Русский язык" },
  { code: "en", label: "English", native: "English" },
];

export function LanguageSelector({
  selected,
  onSelect,
  onContinue,
}: {
  selected: LanguageCode;
  onSelect: (lang: LanguageCode) => void;
  onContinue: () => void;
}) {
  const t = TRANSLATIONS[selected];

  return (
    <div className="relative flex min-h-screen w-full items-center justify-center bg-trion-midnight px-4 py-10 text-trion-pearl">
      <div className="pointer-events-none absolute top-0 h-80 w-80 rounded-full bg-trion-deep/50 blur-[120px]" />

      <div className="relative z-10 w-full max-w-lg rounded-3xl border border-trion-silver/20 bg-trion-deep/40 p-8 shadow-glow backdrop-blur-xl">
        <div className="mb-6 flex justify-center">
          <TrionLogo size="md" showTagline />
        </div>

        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl border border-trion-silver/25 bg-trion-midnight/70">
            <Globe className="h-5 w-5 text-trion-silver" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-trion-pearl">
            {t.chooseLanguage}
          </h1>
          <p className="mt-2 text-sm text-trion-silver/80">{t.languageSubtitle}</p>
        </div>

        <div className="space-y-3">
          {LANG_OPTIONS.map((opt) => {
            const active = selected === opt.code;
            return (
              <button
                key={opt.code}
                type="button"
                onClick={() => onSelect(opt.code)}
                className={`flex w-full items-center justify-between rounded-2xl border px-5 py-4 text-left transition-all ${
                  active
                    ? "border-trion-pearl bg-trion-deep/90 shadow-glow"
                    : "border-trion-silver/20 bg-trion-midnight/50 hover:border-trion-silver/50"
                }`}
              >
                <div>
                  <div className="text-base font-medium text-trion-pearl">{opt.native}</div>
                  <div className="text-xs text-trion-silver/70">{opt.label}</div>
                </div>
                {active && (
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-trion-pearl text-trion-midnight">
                    <Check className="h-4 w-4" />
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onContinue}
          className="mt-6 w-full rounded-2xl bg-trion-pearl px-6 py-3.5 text-sm font-semibold text-trion-midnight transition hover:bg-white"
        >
          {t.continueBtn}
        </button>
      </div>
    </div>
  );
}

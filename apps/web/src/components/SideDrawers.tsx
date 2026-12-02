"use client";

import React, { useState } from "react";
import {
  X,
  Plus,
  Trash2,
  Shield,
  Sun,
  Moon,
  Check,
  Sparkles,
  Sliders,
  Volume2,
  KeyRound,
} from "lucide-react";
import { TRANSLATIONS } from "@/lib/i18n";
import { voiceQueue } from "@/lib/voiceQueue";
import type {
  CharacterProfile,
  EnvironmentScene,
  LanguageCode,
  MemoryItem,
  OutfitOption,
  ThemeMode,
} from "@/lib/types";

export type DrawerTab =
  | null
  | "history"
  | "scenes"
  | "appearance"
  | "memory"
  | "settings"
  | "admin";

interface SideDrawersProps {
  activeTab: DrawerTab;
  onClose: () => void;
  language: LanguageCode;
  theme: ThemeMode;
  lowPower3d: boolean;
  memoryEnabled: boolean;
  voiceAutoplay: boolean;
  characters: CharacterProfile[];
  scenes: EnvironmentScene[];
  activeSceneCode: string;
  outfits: OutfitOption[];
  memories: MemoryItem[];
  conversations: Array<{ id: string; title: string; mode: string; updated_at: string }>;
  isAdmin: boolean;
  isDemoMode: boolean;
  adminOverview: {
    system: {
      api_status: string;
      ai_provider: string;
      ai_is_mock: boolean;
      voice_provider: string;
      voice_is_mock: boolean;
    };
    stats: {
      total_users: number;
      active_users: number;
      total_conversations: number;
      total_messages: number;
      private_sessions_count: number;
      total_chat_tokens: number;
      estimated_cost_usd: number;
    };
    privacy_policy_enforced: boolean;
  } | null;
  adminUsers: Array<{
    id: string;
    email: string;
    display_name: string;
    language: string;
    is_active: boolean;
  }>;
  onSelectConversation: (convId: string) => void;
  onSelectScene: (sceneCode: string) => void;
  onUpdateOutfit: (characterId: string, outfitCode: string) => void;
  onUpdatePersonality: (
    characterId: string,
    patch: Partial<CharacterProfile["personality"]>
  ) => void;
  onOpenRename: () => void;
  onCreateMemory: (category: MemoryItem["category"], content: string) => Promise<void>;
  onToggleMemory: (id: string, is_active: boolean) => Promise<void>;
  onDeleteMemory: (id: string) => Promise<void>;
  onChangeLanguage: (lang: LanguageCode) => void;
  onToggleTheme: () => void;
  onToggleLowPower: () => void;
  onToggleMemoryGlobal: () => void;
  onToggleVoiceAutoplay: () => void;
  onAdminToggleUser: (userId: string, is_active: boolean) => void;
  onDeleteAccount: () => void;
  onLogout: () => void;
  geminiKey: string;
  openaiKey: string;
  onSaveApiKeys: (geminiKey: string, openaiKey: string) => void;
}

export function SideDrawers(props: SideDrawersProps) {
  const { activeTab, onClose, language } = props;
  const t = TRANSLATIONS[language];
  const [newMemCat, setNewMemCat] = useState<MemoryItem["category"]>("preference");
  const [newMemText, setNewMemText] = useState("");
  const [selectedCharIdx, setSelectedCharIdx] = useState(0);
  const [gemInput, setGemInput] = useState(props.geminiKey);
  const [oaiInput, setOaiInput] = useState(props.openaiKey);

  if (!activeTab) return null;

  const sceneTitle = (s: EnvironmentScene) =>
    language === "ru" ? s.title_ru : language === "en" ? s.title_en : s.title_uz;

  const selectedChar = props.characters[selectedCharIdx] || props.characters[0];

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/50 backdrop-blur-sm">
      <div className="flex h-full w-full max-w-md flex-col border-l border-trion-silver/20 bg-trion-midnight p-5 text-trion-pearl shadow-2xl">
        <div className="mb-4 flex items-center justify-between border-b border-trion-silver/15 pb-3">
          <h2 className="text-base font-semibold tracking-wide">
            {activeTab === "history" && t.historyTitle}
            {activeTab === "scenes" && t.scenesTitle}
            {activeTab === "appearance" && t.appearanceTitle}
            {activeTab === "memory" && t.memoriesTitle}
            {activeTab === "settings" && t.settingsTitle}
            {activeTab === "admin" && t.adminTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="rounded-xl border border-trion-silver/20 p-1.5 text-trion-silver hover:text-trion-pearl"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto pr-1">
          {activeTab === "history" && (
            <div className="space-y-2.5">
              {props.conversations.length === 0 ? (
                <p className="text-xs text-trion-silver/70">No saved sessions yet.</p>
              ) : (
                props.conversations.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      props.onSelectConversation(c.id);
                      onClose();
                    }}
                    className="w-full rounded-2xl border border-trion-silver/20 bg-trion-deep/50 p-3.5 text-left transition hover:border-trion-pearl/40"
                  >
                    <div className="truncate text-sm font-medium text-trion-pearl">{c.title}</div>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-trion-silver/70">
                      <span>{c.mode}</span>
                      <span>{new Date(c.updated_at).toLocaleDateString()}</span>
                    </div>
                  </button>
                ))
              )}
            </div>
          )}

          {activeTab === "scenes" && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {props.scenes.map((s) => {
                const active = s.code === props.activeSceneCode;
                return (
                  <button
                    key={s.code}
                    type="button"
                    onClick={() => props.onSelectScene(s.code)}
                    className={`relative overflow-hidden rounded-2xl border p-3.5 text-left transition ${
                      active
                        ? "border-trion-pearl shadow-glow"
                        : "border-trion-silver/20 hover:border-trion-silver/50"
                    }`}
                    style={{
                      background: `linear-gradient(155deg, ${s.sky_top_hex}, ${s.sky_bottom_hex})`,
                    }}
                  >
                    <div className="flex items-center justify-between">
                      {s.time_of_day === "morning" ? (
                        <Sun className="h-4 w-4 text-amber-200" />
                      ) : (
                        <Moon className="h-4 w-4 text-trion-silver" />
                      )}
                      {active && <Check className="h-4 w-4 text-white" />}
                    </div>
                    <div className="mt-4 text-xs font-semibold text-white drop-shadow">
                      {sceneTitle(s)}
                    </div>
                    <div className="text-[10px] text-white/75 capitalize">
                      {s.season} • {s.particle_type.replace("_", " ")}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {activeTab === "appearance" && selectedChar && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2">
                {props.characters.map((ch, idx) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => setSelectedCharIdx(idx)}
                    className={`rounded-2xl border py-2.5 text-xs font-semibold ${
                      idx === selectedCharIdx
                        ? "border-trion-pearl bg-trion-deep text-trion-pearl"
                        : "border-trion-silver/20 text-trion-silver"
                    }`}
                  >
                    {ch.custom_name || (ch.gender === "male" ? "Male" : "Female")}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={props.onOpenRename}
                className="w-full rounded-2xl border border-trion-silver/30 bg-trion-deep/40 py-2.5 text-xs font-medium text-trion-pearl hover:border-trion-pearl"
              >
                {t.namingTitle}
              </button>

              <div>
                <div className="mb-2 text-xs font-semibold text-trion-silver">
                  Approved Outfit Catalog
                </div>
                <div className="space-y-2">
                  {props.outfits
                    .filter(
                      (o) =>
                        o.gender_target === selectedChar.gender || o.gender_target === "unisex"
                    )
                    .map((outfit) => {
                      const active = selectedChar.appearance.outfit_code === outfit.code;
                      return (
                        <button
                          key={outfit.code}
                          type="button"
                          onClick={() => props.onUpdateOutfit(selectedChar.id, outfit.code)}
                          className={`flex w-full items-center justify-between rounded-2xl border px-3.5 py-2.5 text-left text-xs ${
                            active
                              ? "border-trion-pearl bg-trion-deep"
                              : "border-trion-silver/20 bg-trion-deep/30"
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <span
                              className="h-5 w-5 rounded-full border border-white/30"
                              style={{ backgroundColor: outfit.primary_color }}
                            />
                            <div>
                              <div className="font-medium text-trion-pearl">{outfit.name}</div>
                              <div className="text-[10px] text-trion-silver/70">
                                {outfit.season_tag}
                              </div>
                            </div>
                          </div>
                          {active && <Check className="h-4 w-4 text-trion-pearl" />}
                        </button>
                      );
                    })}
                </div>
              </div>

              <div className="space-y-2.5 rounded-2xl border border-trion-silver/15 bg-trion-deep/30 p-3.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-trion-silver">
                  <Sliders className="h-3.5 w-3.5" />
                  <span>Personality Tuning</span>
                </div>
                {(["warmth", "humor", "logic", "curiosity"] as const).map((trait) => (
                  <label key={trait} className="block text-[11px] text-trion-silver">
                    <div className="mb-1 flex justify-between capitalize">
                      <span>{trait}</span>
                      <span>{Math.round((selectedChar.personality[trait] || 0.7) * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={selectedChar.personality[trait] || 0.7}
                      onChange={(e) =>
                        props.onUpdatePersonality(selectedChar.id, {
                          [trait]: parseFloat(e.target.value),
                        })
                      }
                      className="w-full accent-trion-silver"
                    />
                  </label>
                ))}
              </div>
            </div>
          )}

          {activeTab === "memory" && (
            <div className="space-y-4">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!newMemText.trim()) return;
                  await props.onCreateMemory(newMemCat, newMemText.trim());
                  setNewMemText("");
                }}
                className="space-y-2 rounded-2xl border border-trion-silver/20 bg-trion-deep/40 p-3"
              >
                <div className="flex gap-2">
                  <select
                    value={newMemCat}
                    onChange={(e) => setNewMemCat(e.target.value as MemoryItem["category"])}
                    className="rounded-xl border border-trion-silver/25 bg-trion-midnight px-2.5 py-2 text-xs text-trion-pearl"
                  >
                    <option value="preference">Preference</option>
                    <option value="interest">Interest</option>
                    <option value="hobby">Hobby</option>
                    <option value="fact">Fact</option>
                  </select>
                  <input
                    type="text"
                    value={newMemText}
                    onChange={(e) => setNewMemText(e.target.value)}
                    placeholder="Add consented memory..."
                    className="flex-1 rounded-xl border border-trion-silver/25 bg-trion-midnight px-3 py-2 text-xs text-trion-pearl outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-xl bg-trion-pearl px-3 py-2 text-trion-midnight"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </form>

              <div className="space-y-2">
                {props.memories.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-start justify-between gap-2 rounded-2xl border border-trion-silver/20 bg-trion-deep/30 p-3 text-xs"
                  >
                    <div>
                      <span className="rounded bg-trion-deep px-1.5 py-0.5 text-[10px] uppercase text-trion-silver">
                        {m.category}
                      </span>
                      <p className={`mt-1.5 ${m.is_active ? "text-trion-pearl" : "line-through opacity-50"}`}>
                        {m.content}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => props.onToggleMemory(m.id, !m.is_active)}
                        className="rounded-lg border border-trion-silver/20 px-2 py-1 text-[10px]"
                      >
                        {m.is_active ? "Pause" : "Resume"}
                      </button>
                      <button
                        type="button"
                        onClick={() => props.onDeleteMemory(m.id)}
                        className="rounded-lg p-1 text-rose-300 hover:bg-rose-950/50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === "settings" && (
            <div className="space-y-3 text-xs">
              <div className="rounded-2xl border border-trion-silver/20 bg-trion-deep/30 p-3.5">
                <div className="mb-2 font-semibold text-trion-silver">Language</div>
                <div className="grid grid-cols-3 gap-2">
                  {(["uz", "ru", "en"] as LanguageCode[]).map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => props.onChangeLanguage(code)}
                      className={`rounded-xl border py-2 font-semibold uppercase ${
                        props.language === code
                          ? "border-trion-pearl bg-trion-pearl text-trion-midnight"
                          : "border-trion-silver/20 text-trion-silver"
                      }`}
                    >
                      {code}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={props.onToggleTheme}
                className="flex w-full items-center justify-between rounded-2xl border border-trion-silver/20 bg-trion-deep/30 px-4 py-3"
              >
                <span>{t.themeToggle}</span>
                <span className="font-semibold uppercase text-trion-silver">{props.theme}</span>
              </button>

              <button
                type="button"
                onClick={props.onToggleLowPower}
                className="flex w-full items-center justify-between rounded-2xl border border-trion-silver/20 bg-trion-deep/30 px-4 py-3"
              >
                <span>{t.lowPower3d}</span>
                <span className="font-semibold">{props.lowPower3d ? "ON" : "OFF"}</span>
              </button>

              <button
                type="button"
                onClick={props.onToggleMemoryGlobal}
                className="flex w-full items-center justify-between rounded-2xl border border-trion-silver/20 bg-trion-deep/30 px-4 py-3"
              >
                <span>{t.memoriesTitle}</span>
                <span className="font-semibold">{props.memoryEnabled ? "ON" : "PAUSED"}</span>
              </button>

              <button
                type="button"
                onClick={props.onToggleVoiceAutoplay}
                className="flex w-full items-center justify-between rounded-2xl border border-trion-silver/20 bg-trion-deep/30 px-4 py-3"
              >
                <span>Voice Autoplay</span>
                <span className="font-semibold">{props.voiceAutoplay ? "ON" : "OFF"}</span>
              </button>

              <div className="space-y-2 rounded-2xl border border-trion-silver/20 bg-trion-deep/30 p-3.5">
                <div className="flex items-center gap-1.5 font-semibold text-trion-silver">
                  <Volume2 className="h-3.5 w-3.5" />
                  <span>Voice Test (28y Male / 25y Female)</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      voiceQueue.speakSample(
                        "male",
                        language,
                        language === "ru"
                          ? "Привет! Я твой 28-летний ИИ-друг."
                          : language === "en"
                          ? "Hey, I am your twenty eight year old male AI companion."
                          : "Salom! Men sening 28 yoshli erkak sun'iy intellekt do'stingman."
                      )
                    }
                    className="rounded-xl border border-trion-silver/25 bg-trion-midnight py-2 text-[11px] font-medium text-trion-pearl hover:border-trion-pearl"
                  >
                    Test Male (28y)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      voiceQueue.speakSample(
                        "female",
                        language,
                        language === "ru"
                          ? "Привет! Я твоя 25-летняя ИИ-подруга."
                          : language === "en"
                          ? "Hi there! I am your twenty five year old female AI companion."
                          : "Salom! Men sening 25 yoshli qiz sun'iy intellekt do'stingman."
                      )
                    }
                    className="rounded-xl border border-trion-silver/25 bg-trion-midnight py-2 text-[11px] font-medium text-trion-pearl hover:border-trion-pearl"
                  >
                    Test Female (25y)
                  </button>
                </div>
              </div>

              <div className="space-y-2.5 rounded-2xl border border-trion-silver/20 bg-trion-deep/30 p-3.5">
                <div className="flex items-center gap-1.5 font-semibold text-trion-silver">
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>Live AI API Key (Browser Local)</span>
                </div>
                <p className="text-[11px] text-trion-silver/70">
                  Gemini yoki OpenAI API kalitini kiritsangiz, qahramonlar to‘liq real LLM bilan jonli javob beradi (kalit faqat brauzeringizda saqlanadi).
                </p>
                <input
                  type="password"
                  value={gemInput}
                  onChange={(e) => setGemInput(e.target.value)}
                  placeholder="Gemini API Key (AIza...)"
                  className="w-full rounded-xl border border-trion-silver/25 bg-trion-midnight px-3 py-2 text-xs text-trion-pearl outline-none"
                />
                <input
                  type="password"
                  value={oaiInput}
                  onChange={(e) => setOaiInput(e.target.value)}
                  placeholder="OpenAI API Key (sk-...)"
                  className="w-full rounded-xl border border-trion-silver/25 bg-trion-midnight px-3 py-2 text-xs text-trion-pearl outline-none"
                />
                <button
                  type="button"
                  onClick={() => props.onSaveApiKeys(gemInput.trim(), oaiInput.trim())}
                  className="w-full rounded-xl bg-trion-pearl py-2 text-xs font-semibold text-trion-midnight"
                >
                  Save API Key
                </button>
              </div>

              <div className="rounded-2xl border border-trion-silver/15 bg-trion-deep/20 p-3 text-[11px] text-trion-silver/80">
                <Sparkles className="mb-1 inline h-3.5 w-3.5 text-trion-silver" />{" "}
                {t.aiTransparencyNote}
              </div>

              {!props.isDemoMode && (
                <button
                  type="button"
                  onClick={props.onDeleteAccount}
                  className="w-full rounded-2xl border border-rose-500/40 bg-rose-950/40 py-2.5 font-semibold text-rose-200 hover:bg-rose-900/50"
                >
                  Delete Account
                </button>
              )}

              <button
                type="button"
                onClick={props.onLogout}
                className="w-full rounded-2xl border border-trion-silver/25 py-2.5 font-semibold text-trion-pearl hover:bg-trion-deep"
              >
                {t.logoutBtn}
              </button>
            </div>
          )}

          {activeTab === "admin" && props.isAdmin && (
            <div className="space-y-4 text-xs">
              {props.adminOverview ? (
                <>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-2xl border border-trion-silver/20 bg-trion-deep/40 p-3">
                      <div className="text-trion-silver/70">Users</div>
                      <div className="mt-1 text-lg font-semibold">
                        {props.adminOverview.stats.active_users} /{" "}
                        {props.adminOverview.stats.total_users}
                      </div>
                    </div>
                    <div className="rounded-2xl border border-trion-silver/20 bg-trion-deep/40 p-3">
                      <div className="text-trion-silver/70">Messages</div>
                      <div className="mt-1 text-lg font-semibold">
                        {props.adminOverview.stats.total_messages}
                      </div>
                    </div>
                    <div className="rounded-2xl border border-trion-silver/20 bg-trion-deep/40 p-3">
                      <div className="text-trion-silver/70">AI Provider</div>
                      <div className="mt-1 font-semibold uppercase">
                        {props.adminOverview.system.ai_provider}
                      </div>
                    </div>
                    <div className="rounded-2xl border border-trion-silver/20 bg-trion-deep/40 p-3">
                      <div className="text-trion-silver/70">Tokens</div>
                      <div className="mt-1 font-semibold">
                        {props.adminOverview.stats.total_chat_tokens}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-950/30 p-3 text-emerald-200">
                    <Shield className="h-4 w-4 shrink-0" />
                    <span>
                      Privacy policy enforced: Admin dashboard cannot view private user chat
                      transcripts.
                    </span>
                  </div>

                  <div className="space-y-2">
                    <div className="font-semibold text-trion-silver">Users</div>
                    {props.adminUsers.map((u) => (
                      <div
                        key={u.id}
                        className="flex items-center justify-between rounded-2xl border border-trion-silver/20 bg-trion-deep/30 p-3"
                      >
                        <div>
                          <div className="font-medium text-trion-pearl">{u.display_name}</div>
                          <div className="text-[11px] text-trion-silver/70">{u.email}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => props.onAdminToggleUser(u.id, !u.is_active)}
                          className={`rounded-xl px-2.5 py-1 text-[11px] font-semibold ${
                            u.is_active
                              ? "bg-emerald-500/20 text-emerald-200"
                              : "bg-rose-500/20 text-rose-200"
                          }`}
                        >
                          {u.is_active ? "Active" : "Suspended"}
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p className="text-trion-silver/70">Loading admin telemetry...</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

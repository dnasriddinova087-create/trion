"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  Clock,
  Lock,
  Mic,
  MicOff,
  Palette,
  Send,
  Settings,
  Shield,
  Sparkles,
  SunMoon,
  Unlock,
  Volume2,
  VolumeX,
  Brain,
  UserCheck,
} from "lucide-react";

import { AuthScreen } from "@/components/AuthScreen";
import { CharacterNamingModal } from "@/components/CharacterNamingModal";
import { LanguageSelector } from "@/components/LanguageSelector";
import { SideDrawers, type DrawerTab } from "@/components/SideDrawers";
import { SplashScreen } from "@/components/SplashScreen";
import { TrionLogo } from "@/components/TrionLogo";

const Stage3D = dynamic(() => import("@/components/Stage3D").then((m) => m.Stage3D), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center rounded-3xl border border-trion-silver/20 bg-trion-deep/40 text-xs text-trion-silver">
      Loading 3D Stage...
    </div>
  ),
});
import { animationManager } from "@/lib/animationStateManager";
import { generateBrowserLiveOrSmartReply } from "@/lib/companionBrain";
import { planFrontendChoreography } from "@/lib/emotionEngine";
import {
  FALLBACK_OUTFITS,
  FALLBACK_SCENES,
  getApiBaseUrl,
  trionApi,
} from "@/lib/api";
import { TRANSLATIONS } from "@/lib/i18n";
import type {
  AnimationCue,
  CharacterProfile,
  ChatMessageItem,
  ConversationMode,
  EmotionState,
  EnvironmentScene,
  GazeTarget,
  LanguageCode,
  MemoryItem,
  OutfitOption,
  StageViewMode,
  ThemeMode,
  UserSessionData,
  VisemeFrame,
} from "@/lib/types";
import { voiceQueue } from "@/lib/voiceQueue";

type AppStep = "splash" | "language" | "auth" | "stage";

const DEMO_CHARACTERS: CharacterProfile[] = [
  {
    id: "demo-male",
    slot: 1,
    gender: "male",
    custom_name: null,
    is_named: false,
    model_asset_url: "/models/trion-male-rig",
    personality: {
      archetype: "calm_logical_wit",
      warmth: 0.72,
      humor: 0.7,
      logic: 0.88,
      curiosity: 0.68,
      assertiveness: 0.65,
      traits: ["calm", "logical", "witty"],
    },
    voice: {
      provider: "edge_tts",
      voice_id: "uz-UZ-SardorNeural",
      speech_rate: 0.98,
      pitch: 0.96,
      pause_ms: 220,
      volume: 1.0,
      intonation: "warm",
      voice_language: "uz",
    },
    appearance: {
      outfit_code: "navy_tailored",
      primary_color: "#252C40",
      accent_color: "#B9C0CE",
      hairstyle: "textured_side",
      accessory: "silver_watch",
    },
  },
  {
    id: "demo-female",
    slot: 2,
    gender: "female",
    custom_name: null,
    is_named: false,
    model_asset_url: "/models/trion-female-rig",
    personality: {
      archetype: "warm_curious_spark",
      warmth: 0.9,
      humor: 0.78,
      logic: 0.7,
      curiosity: 0.88,
      assertiveness: 0.62,
      traits: ["warm", "curious", "cheerful"],
    },
    voice: {
      provider: "edge_tts",
      voice_id: "uz-UZ-MadinaNeural",
      speech_rate: 1.02,
      pitch: 1.04,
      pause_ms: 190,
      volume: 1.0,
      intonation: "warm",
      voice_language: "uz",
    },
    appearance: {
      outfit_code: "pearl_jacket_female",
      primary_color: "#2E3752",
      accent_color: "#F4F5F7",
      hairstyle: "soft_waves",
      accessory: "silver_earrings",
    },
  },
];

export default function TrionApp() {
  const [step, setStep] = useState<AppStep>("splash");
  const [language, setLanguage] = useState<LanguageCode>("uz");
  const [theme, setTheme] = useState<ThemeMode>("dark");
  const [token, setToken] = useState<string | null>(null);
  const [isDemoMode, setIsDemoMode] = useState(false);

  const [session, setSession] = useState<UserSessionData | null>(null);
  const [characters, setCharacters] = useState<CharacterProfile[]>(DEMO_CHARACTERS);
  const [scenes, setScenes] = useState<EnvironmentScene[]>(FALLBACK_SCENES);
  const [activeSceneCode, setActiveSceneCode] = useState<string>("spring_morning");
  const [outfits, setOutfits] = useState<OutfitOption[]>(FALLBACK_OUTFITS);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [conversations, setConversations] = useState<
    Array<{ id: string; title: string; mode: string; updated_at: string }>
  >([]);

  const [conversationId, setConversationId] = useState<string | null>(null);
  const [mode, setMode] = useState<ConversationMode>("friends");
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [privateMessages, setPrivateMessages] = useState<ChatMessageItem[]>([]);
  const [inputText, setInputText] = useState("");
  const [sending, setSending] = useState(false);

  const [geminiKey, setGeminiKey] = useState("");
  const [openaiKey, setOpenaiKey] = useState("");
  const [elevenLabsKey, setElevenLabsKey] = useState("");
  const [backendUrl, setBackendUrl] = useState("");
  const usedOutputsRef = useRef<Set<string>>(new Set());

  const [showNamingModal, setShowNamingModal] = useState(false);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>(null);
  const [posture, setPosture] = useState<"stand" | "sit" | "walk">("stand");
  const [stageViewMode, setStageViewMode] = useState<StageViewMode>("rig3d");
  const [lowPower3d, setLowPower3d] = useState(false);
  const [memoryEnabled, setMemoryEnabled] = useState(true);
  const [voiceAutoplay, setVoiceAutoplay] = useState(true);
  const [isListeningMic, setIsListeningMic] = useState(false);

  // Private Mode state
  const [privateSessionId, setPrivateSessionId] = useState<string | null>(null);
  const [privateAllowedCharId, setPrivateAllowedCharId] = useState<string | null>(null);
  const [privateExcludedCharId, setPrivateExcludedCharId] = useState<string | null>(null);

  // AI provider transparency state
  const [aiIsMock, setAiIsMock] = useState(true);
  const [aiProviderName, setAiProviderName] = useState("mock");

  // 3D character animation & lip-sync runtime state
  const [runtimeByCharId, setRuntimeByCharId] = useState<
    Record<
      string,
      {
        cue: AnimationCue;
        emotion?: EmotionState | string;
        gazeTarget?: GazeTarget;
        isSpeaking: boolean;
        isExcludedInPrivate: boolean;
        isAllowedInPrivate: boolean;
        visemes: VisemeFrame[];
        speechStartedAt: number;
        targetPos?: [number, number];
        isSeated?: boolean;
      }
    >
  >({});

  // Admin telemetry
  const [adminOverview, setAdminOverview] = useState<
    React.ComponentProps<typeof SideDrawers>["adminOverview"]
  >(null);
  const [adminUsers, setAdminUsers] = useState<
    React.ComponentProps<typeof SideDrawers>["adminUsers"]
  >([]);

  const chatScrollRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<unknown>(null);

  const t = TRANSLATIONS[language];

  const activeScene = useMemo(
    () => scenes.find((s) => s.code === activeSceneCode) || scenes[0] || FALLBACK_SCENES[0],
    [scenes, activeSceneCode]
  );

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [messages, privateMessages, privateSessionId]);

  const syncPrivateVisuals = useCallback(
    (allowedId: string | null, excludedId: string | null) => {
      setRuntimeByCharId((prev) => {
        const next = { ...prev };
        for (const ch of characters) {
          const cur = next[ch.id] || {
            cue: "idle_listen" as AnimationCue,
            isSpeaking: false,
            isExcludedInPrivate: false,
            isAllowedInPrivate: false,
            visemes: [],
            speechStartedAt: 0,
          };
          next[ch.id] = {
            ...cur,
            isExcludedInPrivate: Boolean(excludedId && ch.id === excludedId),
            isAllowedInPrivate: Boolean(allowedId && ch.id === allowedId),
            cue:
              excludedId && ch.id === excludedId
                ? "cover_ears"
                : allowedId && ch.id === allowedId
                ? "lean_listen"
                : "idle_listen",
          };
        }
        return next;
      });
    },
    [characters]
  );

  const loadWorkspace = useCallback(async (authToken: string) => {
    const [me, chars, sceneList, outfitList, memList, convList, health] = await Promise.all([
      trionApi.me(authToken),
      trionApi.listCharacters(authToken),
      trionApi.listScenes(authToken),
      trionApi.listOutfits(authToken),
      trionApi.listMemories(authToken),
      trionApi.listConversations(authToken),
      trionApi.health().catch(() => null),
    ]);
    setSession(me);
    setLanguage(me.preferences.language);
    setTheme(me.preferences.theme);
    setActiveSceneCode(me.preferences.active_scene_code);
    setLowPower3d(me.preferences.low_power_3d);
    setMemoryEnabled(me.preferences.memory_enabled);
    setVoiceAutoplay(me.preferences.voice_autoplay);
    setCharacters(chars);
    setScenes(sceneList.length ? sceneList : FALLBACK_SCENES);
    setOutfits(outfitList.length ? outfitList : FALLBACK_OUTFITS);
    setMemories(memList);
    setConversations(convList);
    if (health) {
      setAiIsMock(health.ai_is_mock);
      setAiProviderName(health.ai_provider);
    }
    const unnamed = chars.some((c) => !c.is_named);
    setShowNamingModal(unnamed);
  }, []);

  useEffect(() => {
    const savedLang = typeof window !== "undefined" ? localStorage.getItem("trion_lang") : null;
    if (savedLang === "uz" || savedLang === "ru" || savedLang === "en") {
      setLanguage(savedLang);
    }
    if (typeof window !== "undefined") {
      const gKey = localStorage.getItem("trion_byok_gemini") || "";
      const oKey = localStorage.getItem("trion_byok_openai") || "";
      const elKey = localStorage.getItem("trion_byok_elevenlabs") || "";
      const bUrl = localStorage.getItem("trion_api_url") || getApiBaseUrl();
      setGeminiKey(gKey);
      setOpenaiKey(oKey);
      setElevenLabsKey(elKey);
      setBackendUrl(bUrl);
      if (gKey || oKey) {
        setAiIsMock(false);
        setAiProviderName(gKey ? "gemini-byok" : "openai-byok");
      }
    }
    const savedToken = typeof window !== "undefined" ? localStorage.getItem("trion_token") : null;
    if (savedToken) {
      setToken(savedToken);
      loadWorkspace(savedToken)
        .then(() => setStep("stage"))
        .catch(() => {
          localStorage.removeItem("trion_token");
          setToken(null);
        });
    }
  }, [loadWorkspace]);

  const handleAuthenticated = async (accessToken: string, refreshToken: string) => {
    localStorage.setItem("trion_token", accessToken);
    localStorage.setItem("trion_refresh", refreshToken);
    setToken(accessToken);
    setIsDemoMode(false);
    await loadWorkspace(accessToken);
    setStep("stage");
  };

  const handleEnterDemoMode = () => {
    setIsDemoMode(true);
    if (!geminiKey && !openaiKey) {
      setAiIsMock(true);
      setAiProviderName("trion-local-brain");
    }
    setCharacters(DEMO_CHARACTERS);
    setShowNamingModal(true);
    setStep("stage");
  };

  const handleSaveNames = async (maleName: string, femaleName: string) => {
    if (isDemoMode || !token) {
      setCharacters((prev) =>
        prev.map((c) => ({
          ...c,
          custom_name: c.gender === "male" ? maleName : femaleName,
          is_named: true,
        }))
      );
      setShowNamingModal(false);
      return;
    }
    const updated = await trionApi.nameCharacters(token, maleName, femaleName);
    setCharacters(updated);
    setShowNamingModal(false);
  };

  const enqueueSpeechForTurn = useCallback(
    async (turn: {
      character_id: string;
      gender: "male" | "female";
      content: string;
      emotion?: string;
      gaze_target?: GazeTarget;
      locomotion_goal?: string;
      animation_cue: AnimationCue;
      partner_reaction_cue?: AnimationCue;
      visemes: VisemeFrame[];
    }) => {
      const char = characters.find((c) => c.id === turn.character_id);
      const partner = characters.find((c) => c.id !== turn.character_id);
      const safeCue = animationManager.pickNonRepeatingCue(turn.character_id, turn.animation_cue);

      if (turn.locomotion_goal === "sit_bench") setPosture("sit");
      else if (turn.locomotion_goal === "stand_default") setPosture("stand");

      const voiceLang = char?.voice.voice_language || language;
      let audioBase64: string | null = null;
      let mimeType: string | null = null;
      if (voiceAutoplay && token && !isDemoMode) {
        try {
          const tts = await trionApi.synthesizeTTS(token, {
            character_id: turn.character_id,
            text: turn.content,
            language: voiceLang,
          });
          audioBase64 = tts.audio_base64;
          mimeType = tts.mime_type;
        } catch {
          // Falls back cleanly to direct OpenAI/ElevenLabs or browser SpeechSynthesis
        }
      }

      if (!voiceAutoplay) {
        setRuntimeByCharId((prev) => ({
          ...prev,
          [turn.character_id]: {
            ...(prev[turn.character_id] || {
              isExcludedInPrivate: false,
              isAllowedInPrivate: false,
            }),
            cue: safeCue,
            emotion: turn.emotion || "calm",
            gazeTarget: turn.gaze_target || "user",
            isSpeaking: false,
            visemes: turn.visemes,
            speechStartedAt: 0,
          },
        }));
        return;
      }

      voiceQueue.enqueue({
        characterId: turn.character_id,
        gender: turn.gender,
        text: turn.content,
        language: voiceLang,
        voiceId: char?.voice.voice_id,
        rate: char?.voice.speech_rate || 1.0,
        pitch: char?.voice.pitch || (turn.gender === "male" ? 0.96 : 1.04),
        volume: char?.voice.volume ?? 1.0,
        audioBase64,
        mimeType,
        openaiKey,
        elevenLabsKey,
        visemes: turn.visemes,
        onStart: () => {
          setRuntimeByCharId((prev) => ({
            ...prev,
            [turn.character_id]: {
              ...(prev[turn.character_id] || {
                isExcludedInPrivate: false,
                isAllowedInPrivate: false,
              }),
              cue: safeCue,
              emotion: turn.emotion || "calm",
              gazeTarget: turn.gaze_target || "user",
              isSpeaking: true,
              visemes: turn.visemes,
              speechStartedAt: performance.now(),
            },
            ...(partner && !privateExcludedCharId
              ? {
                  [partner.id]: {
                    ...(prev[partner.id] || {
                      isExcludedInPrivate: false,
                      isAllowedInPrivate: false,
                      visemes: [],
                      speechStartedAt: 0,
                    }),
                    cue: turn.partner_reaction_cue || "nod_listen",
                    gazeTarget: "partner",
                    isSpeaking: false,
                  },
                }
              : {}),
          }));
        },
        onEnd: () => {
          setRuntimeByCharId((prev) => ({
            ...prev,
            [turn.character_id]: {
              ...(prev[turn.character_id] || {
                isExcludedInPrivate: false,
                isAllowedInPrivate: false,
              }),
              cue: "breathe_calm",
              emotion: "calm",
              gazeTarget: "user",
              isSpeaking: false,
              visemes: [],
              speechStartedAt: 0,
            },
          }));
        },
      });
    },
    [characters, elevenLabsKey, isDemoMode, language, openaiKey, privateExcludedCharId, token, voiceAutoplay]
  );

  const startPrivateSessionWith = async (allowedCharId: string) => {
    const excluded = characters.find((c) => c.id !== allowedCharId);
    if (!excluded) return;
    setPrivateMessages([]);
    if (isDemoMode || !token) {
      setPrivateSessionId("demo-private");
      setPrivateAllowedCharId(allowedCharId);
      setPrivateExcludedCharId(excluded.id);
      setMode("private");
      syncPrivateVisuals(allowedCharId, excluded.id);
      return;
    }
    const res = await trionApi.startPrivate(token, allowedCharId, false);
    setPrivateSessionId(res.private_conversation_id);
    setPrivateAllowedCharId(res.allowed_character_id);
    setPrivateExcludedCharId(res.excluded_character_id);
    setMode("private");
    syncPrivateVisuals(res.allowed_character_id, res.excluded_character_id);
  };

  const exitPrivateSession = async () => {
    if (privateSessionId && token && !isDemoMode) {
      await trionApi.endPrivate(token, privateSessionId, true).catch(() => null);
    }
    setPrivateMessages([]);
    setPrivateSessionId(null);
    setPrivateAllowedCharId(null);
    setPrivateExcludedCharId(null);
    setMode("friends");
    syncPrivateVisuals(null, null);
  };

  const appendMessage = (item: ChatMessageItem, isPriv: boolean) => {
    if (isPriv) {
      setPrivateMessages((prev) => [...prev, item]);
    } else {
      setMessages((prev) => [...prev, item]);
    }
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const text = inputText.trim();
    if (!text || sending) return;

    const currentlyPrivate = Boolean(privateSessionId);
    setInputText("");
    setSending(true);
    appendMessage(
      {
        id: `u-${Date.now()}`,
        sender_type: "user",
        speaker_name: session?.profile.display_name || "You",
        content: text,
        emotion: "neutral",
        animation_cue: "idle_listen",
      },
      currentlyPrivate
    );

    try {
      if (isDemoMode || !token) {
        const lower = text.toLowerCase();
        const male = characters.find((c) => c.gender === "male") || characters[0];
        const female = characters.find((c) => c.gender === "female") || characters[1];
        const mName = male.custom_name || "Amir";
        const fName = female.custom_name || "Aliya";

        if (
          currentlyPrivate &&
          /(suhbat tugadi|sherigingni chaqir|endi hammamiz|разговор окончен|позови напарника|talk is over|call your partner)/i.test(
            lower
          )
        ) {
          await exitPrivateSession();
          return;
        }

        if (
          !currentlyPrivate &&
          /(qulog'?ingni yop|qulog‘ingni yop|senga aytadigan sir|sirim bor|maxfiy suhbat|faqat senga|закрой уши|по секрету|cover your ears|i have a secret|private talk)/i.test(
            lower
          )
        ) {
          const mentionsMale = lower.includes(mName.toLowerCase());
          const mentionsFemale = lower.includes(fName.toLowerCase());
          const isCoverCmd = /(qulog'?ingni yop|qulog‘ingni yop|закрой уши|cover your ears)/i.test(lower);

          let target = female;
          if (mentionsMale && !mentionsFemale) {
            target = isCoverCmd && !/(senga|bilan)/i.test(lower) ? female : male;
          } else if (mentionsFemale && !mentionsMale) {
            target = isCoverCmd && !/(senga|bilan)/i.test(lower) ? male : female;
          } else if (/(yigit|aka|erkak|\bhe\b|он)/i.test(lower)) {
            target = male;
          }

          await startPrivateSessionWith(target.id);
          const privTurns = await generateBrowserLiveOrSmartReply({
            userMessage: text,
            language,
            mode: "private",
            characters,
            userName: session?.profile.display_name || "Do'stim",
            history: [],
            privateAllowedCharId: target.id,
            usedOutputs: usedOutputsRef.current,
            geminiKey,
            openaiKey,
          });
          for (const dt of privTurns) {
            setAiIsMock(dt.is_mock);
            setAiProviderName(dt.provider);
            appendMessage(
              {
                id: `p-${Date.now()}-${dt.character_id}`,
                sender_type: "character",
                character_id: dt.character_id,
                speaker_name: dt.speaker_name,
                content: dt.content,
                emotion: dt.emotion,
                animation_cue: dt.animation_cue,
                is_mock: dt.is_mock,
              },
              true
            );
            await enqueueSpeechForTurn({ ...dt, visemes: [] });
          }
          return;
        }

        const activeFeed = currentlyPrivate ? privateMessages : messages;
        const turns = await generateBrowserLiveOrSmartReply({
          userMessage: text,
          language,
          mode: currentlyPrivate ? "private" : mode,
          characters,
          userName: session?.profile.display_name || "Do'stim",
          history: activeFeed.map((m) => ({ speaker: m.speaker_name, text: m.content })),
          privateAllowedCharId: currentlyPrivate ? privateAllowedCharId : null,
          usedOutputs: usedOutputsRef.current,
          geminiKey,
          openaiKey,
        });

        for (let idx = 0; idx < turns.length; idx += 1) {
          const dt = turns[idx];
          const choreo = planFrontendChoreography({
            userText: text,
            replyText: dt.content,
            mode: currentlyPrivate ? "private" : mode,
            gender: dt.gender,
            isSecondTurn: idx > 0,
          });
          setAiIsMock(dt.is_mock);
          setAiProviderName(dt.provider);
          appendMessage(
            {
              id: `d-${Date.now()}-${dt.character_id}`,
              sender_type: "character",
              character_id: dt.character_id,
              speaker_name: dt.speaker_name,
              content: dt.content,
              emotion: choreo.emotion,
              animation_cue: choreo.bodyAction,
              partner_reaction_cue: choreo.partnerReaction,
              is_mock: dt.is_mock,
            } as ChatMessageItem,
            currentlyPrivate
          );
          await enqueueSpeechForTurn({
            ...dt,
            emotion: choreo.emotion,
            gaze_target: choreo.gazeTarget,
            locomotion_goal: choreo.locomotionGoal,
            animation_cue: choreo.bodyAction,
            partner_reaction_cue: choreo.partnerReaction,
            visemes: [],
          });
        }
        return;
      }

      // Live / Authenticated FastAPI flow
      if (privateSessionId) {
        const res = await trionApi.sendPrivateMessage(token, privateSessionId, text);
        if (res.private_mode_ended) {
          await exitPrivateSession();
          return;
        }
        if (res.turn) {
          setAiIsMock(res.turn.is_mock);
          setAiProviderName(res.turn.ai_provider);
          appendMessage(
            {
              id: res.turn!.message_id,
              sender_type: "character",
              character_id: res.turn!.character_id,
              speaker_name: res.turn!.speaker_name,
              content: res.turn!.content,
              emotion: res.turn!.emotion,
              animation_cue: res.turn!.animation_cue as AnimationCue,
              is_mock: res.turn!.is_mock,
              provider: res.turn!.ai_provider,
            },
            true
          );
          await enqueueSpeechForTurn({
            character_id: res.turn.character_id,
            gender: res.turn.gender,
            content: res.turn.content,
            animation_cue: res.turn.animation_cue as AnimationCue,
            visemes: res.turn.visemes,
          });
        }
        return;
      }

      const res = await trionApi.sendChatTurn(token, {
        conversation_id: conversationId,
        content: text,
        mode,
      });

      if (res.private_mode_triggered && res.private_target_character_id) {
        await startPrivateSessionWith(res.private_target_character_id);
        const privRes = await trionApi.startPrivate(
          token,
          res.private_target_character_id,
          false
        );
        setPrivateSessionId(privRes.private_conversation_id);
        const firstPriv = await trionApi.sendPrivateMessage(
          token,
          privRes.private_conversation_id,
          text
        );
        if (firstPriv.turn) {
          appendMessage(
            {
              id: firstPriv.turn!.message_id,
              sender_type: "character",
              character_id: firstPriv.turn!.character_id,
              speaker_name: firstPriv.turn!.speaker_name,
              content: firstPriv.turn!.content,
              emotion: firstPriv.turn!.emotion,
              animation_cue: firstPriv.turn!.animation_cue as AnimationCue,
              is_mock: firstPriv.turn!.is_mock,
            },
            true
          );
          await enqueueSpeechForTurn({
            character_id: firstPriv.turn.character_id,
            gender: firstPriv.turn.gender,
            content: firstPriv.turn.content,
            animation_cue: firstPriv.turn.animation_cue as AnimationCue,
            visemes: firstPriv.turn.visemes,
          });
        }
        return;
      }

      setConversationId(res.conversation_id);
      for (const turn of res.turns) {
        setAiIsMock(turn.is_mock);
        setAiProviderName(turn.ai_provider);
        setMessages((prev) => [
          ...prev,
          {
            id: turn.message_id,
            sender_type: "character",
            character_id: turn.character_id,
            speaker_name: turn.speaker_name,
            content: turn.content,
            emotion: turn.emotion,
            animation_cue: turn.animation_cue as AnimationCue,
            partner_reaction_cue: turn.partner_reaction_cue,
            is_mock: turn.is_mock,
            provider: turn.ai_provider,
          } as ChatMessageItem,
        ]);
        await enqueueSpeechForTurn({
          character_id: turn.character_id,
          gender: turn.gender,
          content: turn.content,
          emotion: turn.emotion,
          gaze_target: turn.gaze_target as GazeTarget,
          locomotion_goal: turn.locomotion_goal,
          animation_cue: turn.animation_cue as AnimationCue,
          partner_reaction_cue: turn.partner_reaction_cue as AnimationCue,
          visemes: turn.visemes,
        });
      }
      trionApi.listConversations(token).then(setConversations).catch(() => null);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          sender_type: "system",
          speaker_name: "TRION",
          content: err instanceof Error ? err.message : "Failed to send message",
          emotion: "neutral",
          animation_cue: "idle_listen",
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const toggleMicSpeechToText = () => {
    if (typeof window === "undefined") return;
    if (isListeningMic && recognitionRef.current) {
      (recognitionRef.current as { stop: () => void }).stop();
      setIsListeningMic(false);
      return;
    }
    const SpeechRec =
      (window as unknown as Record<string, unknown>).SpeechRecognition ||
      (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
    if (!SpeechRec) {
      alert("Browser SpeechRecognition is unavailable in this browser. Type your message instead.");
      return;
    }
    const startRec = (langTag: string, allowFallback: boolean) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const rec = new (SpeechRec as any)();
      rec.lang = langTag;
      rec.interimResults = false;
      rec.onresult = (evt: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => {
        const transcript = evt.results[0]?.[0]?.transcript || "";
        if (transcript) {
          setInputText((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
      };
      rec.onerror = (evt: { error?: string }) => {
        if (allowFallback && evt?.error === "language-not-supported") {
          startRec("tr-TR", false);
          return;
        }
        setIsListeningMic(false);
      };
      rec.onend = () => setIsListeningMic(false);
      recognitionRef.current = rec;
      setIsListeningMic(true);
      rec.start();
    };
    const initialLang = language === "ru" ? "ru-RU" : language === "en" ? "en-US" : "uz-UZ";
    startRec(initialLang, language === "uz");
  };

  const openAdminDrawer = async () => {
    setDrawerTab("admin");
    if (token && session?.is_admin) {
      const [ov, us] = await Promise.all([
        trionApi.adminOverview(token),
        trionApi.adminUsers(token),
      ]);
      setAdminOverview(ov);
      setAdminUsers(us);
    }
  };

  if (step === "splash") {
    return <SplashScreen onDone={() => setStep("language")} />;
  }

  if (step === "language") {
    return (
      <LanguageSelector
        selected={language}
        onSelect={(lang) => {
          setLanguage(lang);
          localStorage.setItem("trion_lang", lang);
        }}
        onContinue={() => setStep(token ? "stage" : "auth")}
      />
    );
  }

  if (step === "auth") {
    return (
      <AuthScreen
        language={language}
        onAuthenticated={handleAuthenticated}
        onEnterDemoMode={handleEnterDemoMode}
      />
    );
  }

  const isLight = theme === "light";

  return (
    <div
      className={`flex min-h-screen flex-col transition-colors ${
        isLight ? "bg-trion-pearl text-trion-midnight" : "bg-trion-midnight text-trion-pearl"
      }`}
    >
      {/* Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-trion-silver/15 px-4 py-3 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <TrionLogo size="sm" />
          <span
            className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] sm:inline-flex ${
              aiIsMock
                ? "border-amber-400/40 bg-amber-500/10 text-amber-300"
                : "border-emerald-400/40 bg-emerald-500/10 text-emerald-300"
            }`}
          >
            <Sparkles className="h-3 w-3" />
            <span>{aiIsMock ? t.mockBadge : `${t.liveBadge} (${aiProviderName})`}</span>
          </span>
        </div>

        <nav className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setDrawerTab("history")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-trion-silver/20 px-3 py-1.5 text-xs hover:border-trion-silver/50"
          >
            <Clock className="h-3.5 w-3.5" />
            <span className="hidden md:inline">{t.historyTitle}</span>
          </button>

          <button
            type="button"
            onClick={() => setDrawerTab("scenes")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-trion-silver/20 px-3 py-1.5 text-xs hover:border-trion-silver/50"
          >
            <SunMoon className="h-3.5 w-3.5" />
            <span className="hidden md:inline">{t.scenesTitle}</span>
          </button>

          <button
            type="button"
            onClick={() => setDrawerTab("appearance")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-trion-silver/20 px-3 py-1.5 text-xs hover:border-trion-silver/50"
          >
            <Palette className="h-3.5 w-3.5" />
            <span className="hidden md:inline">{t.appearanceTitle}</span>
          </button>

          <button
            type="button"
            onClick={() => setDrawerTab("memory")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-trion-silver/20 px-3 py-1.5 text-xs hover:border-trion-silver/50"
          >
            <Brain className="h-3.5 w-3.5" />
            <span className="hidden md:inline">{t.memoriesTitle}</span>
          </button>

          {session?.is_admin && (
            <button
              type="button"
              onClick={openAdminDrawer}
              className="inline-flex items-center gap-1.5 rounded-xl border border-trion-silver/30 bg-trion-deep/50 px-3 py-1.5 text-xs text-trion-pearl"
            >
              <Shield className="h-3.5 w-3.5" />
              <span className="hidden md:inline">{t.adminTitle}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setDrawerTab("settings")}
            aria-label={t.settingsTitle}
            className="inline-flex items-center gap-1.5 rounded-xl border border-trion-silver/20 px-3 py-1.5 text-xs hover:border-trion-silver/50"
          >
            <Settings className="h-3.5 w-3.5" />
          </button>
        </nav>
      </header>

      {/* Main Split Workspace: 3D Dual-Companion Stage + Live Conversation */}
      <main className="mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 gap-4 p-4 lg:grid-cols-12">
        {/* Left: 3D Stage */}
        <section className="flex flex-col gap-3 lg:col-span-7">
          <div className="relative h-[360px] w-full sm:h-[460px] lg:h-[560px]">
            <Stage3D
              characters={characters}
              scene={activeScene}
              runtimeByCharId={runtimeByCharId}
              posture={posture}
              stageViewMode={stageViewMode}
              lowPower3d={lowPower3d}
              statusLabels={{
                listening: t.listeningStatus,
                speaking: t.speakingStatus,
                earsCovered: t.earsCoveredStatus,
              }}
            />

            {/* Top-Right Stage View Switcher (3D Skeletal Rig vs Studio Portrait) */}
            <div className="absolute right-3 top-3 z-20 flex items-center gap-1 rounded-2xl border border-trion-silver/25 bg-trion-midnight/80 p-1 backdrop-blur-md">
              <button
                type="button"
                onClick={() => setStageViewMode("rig3d")}
                className={`rounded-xl px-2.5 py-1 text-[11px] font-medium ${
                  stageViewMode === "rig3d"
                    ? "bg-trion-pearl text-trion-midnight"
                    : "text-trion-silver hover:text-trion-pearl"
                }`}
              >
                3D Rig
              </button>
              <button
                type="button"
                onClick={() => setStageViewMode("portrait")}
                className={`rounded-xl px-2.5 py-1 text-[11px] font-medium ${
                  stageViewMode === "portrait"
                    ? "bg-trion-pearl text-trion-midnight"
                    : "text-trion-silver hover:text-trion-pearl"
                }`}
              >
                Studio Portrait
              </button>
            </div>

            {/* Floating Stage Controls */}
            <div className="absolute bottom-3 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 rounded-2xl border border-trion-silver/25 bg-trion-midnight/80 p-1 backdrop-blur-md">
                {(["stand", "sit", "walk"] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPosture(p)}
                    className={`rounded-xl px-2.5 py-1 text-[11px] font-medium capitalize ${
                      posture === p
                        ? "bg-trion-pearl text-trion-midnight"
                        : "text-trion-silver hover:text-trion-pearl"
                    }`}
                  >
                    {p}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setPosture("stand");
                    setRuntimeByCharId((prev) => {
                      const next = { ...prev };
                      for (const ch of characters) {
                        next[ch.id] = {
                          ...(next[ch.id] || {
                            isSpeaking: false,
                            isExcludedInPrivate: false,
                            isAllowedInPrivate: false,
                            visemes: [],
                            speechStartedAt: 0,
                          }),
                          cue: "jump_joy",
                          emotion: "happy",
                        };
                      }
                      return next;
                    });
                    setTimeout(() => {
                      setRuntimeByCharId((prev) => {
                        const next = { ...prev };
                        for (const ch of characters) {
                          if (next[ch.id]?.cue === "jump_joy") {
                            next[ch.id] = { ...next[ch.id], cue: "breathe_calm", emotion: "calm" };
                          }
                        }
                        return next;
                      });
                    }, 2200);
                  }}
                  className="rounded-xl px-2.5 py-1 text-[11px] font-medium text-trion-silver hover:text-trion-pearl"
                >
                  Jump
                </button>
              </div>

              <div className="flex items-center gap-2">
                {!privateSessionId ? (
                  characters.map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => startPrivateSessionWith(ch.id)}
                      className="inline-flex items-center gap-1.5 rounded-2xl border border-trion-silver/30 bg-trion-midnight/80 px-3 py-1.5 text-[11px] text-trion-pearl backdrop-blur-md hover:border-trion-pearl"
                    >
                      <Lock className="h-3 w-3 text-trion-silver" />
                      <span>
                        {t.enterPrivateBtn}:{" "}
                        {ch.custom_name || (ch.gender === "male" ? "1" : "2")}
                      </span>
                    </button>
                  ))
                ) : (
                  <button
                    type="button"
                    onClick={exitPrivateSession}
                    className="inline-flex items-center gap-1.5 rounded-2xl border border-amber-400/50 bg-amber-950/80 px-3 py-1.5 text-[11px] font-semibold text-amber-200 backdrop-blur-md"
                  >
                    <Unlock className="h-3 w-3" />
                    <span>{t.exitPrivateBtn}</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-2xl border border-trion-silver/15 bg-trion-deep/30 px-4 py-2 text-[11px] text-trion-silver">
            <span className="flex items-center gap-1.5">
              <UserCheck className="h-3.5 w-3.5" />
              {t.aiTransparencyNote}
            </span>
            <button
              type="button"
              onClick={() => {
                if (voiceAutoplay) voiceQueue.stopAll();
                setVoiceAutoplay((v) => !v);
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-trion-silver/20 px-2.5 py-1 text-trion-pearl"
            >
              {voiceAutoplay ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              <span>{voiceAutoplay ? "Audio ON" : "Audio Muted"}</span>
            </button>
          </div>
        </section>

        {/* Right: Chat Panel */}
        <section className="flex h-[520px] flex-col rounded-3xl border border-trion-silver/20 bg-trion-deep/35 p-4 backdrop-blur-xl lg:col-span-5 lg:h-[620px]">
          {/* Mode Selector Pills */}
          <div className="mb-3 flex flex-wrap gap-1.5">
            {(["friends", "learning", "fun", "deep_talk", "free"] as ConversationMode[]).map(
              (m) => (
                <button
                  key={m}
                  type="button"
                  disabled={Boolean(privateSessionId)}
                  onClick={() => setMode(m)}
                  className={`rounded-full px-3 py-1 text-[11px] font-medium transition ${
                    mode === m && !privateSessionId
                      ? "bg-trion-pearl text-trion-midnight"
                      : "border border-trion-silver/20 text-trion-silver hover:border-trion-silver/50"
                  } disabled:opacity-40`}
                >
                  {t.modes[m]}
                </button>
              )
            )}
          </div>

          {/* Private Mode Security Isolation Banner */}
          {privateSessionId && (
            <div className="mb-3 flex items-start justify-between gap-2 rounded-2xl border border-amber-400/40 bg-amber-950/40 p-3 text-xs text-amber-100">
              <div>
                <div className="flex items-center gap-1.5 font-semibold">
                  <Lock className="h-3.5 w-3.5 text-amber-300" />
                  <span>{t.privateBannerTitle}</span>
                </div>
                <p className="mt-0.5 text-[11px] text-amber-200/80">{t.privateBannerDesc}</p>
              </div>
              <button
                type="button"
                onClick={exitPrivateSession}
                className="shrink-0 rounded-xl bg-amber-300 px-2.5 py-1 text-[11px] font-semibold text-trion-midnight"
              >
                {t.exitPrivateBtn}
              </button>
            </div>
          )}

          {/* Message Feed (strictly isolated between Public and Private Mode) */}
          <div ref={chatScrollRef} className="flex-1 space-y-3 overflow-y-auto pr-1">
            {(privateSessionId ? privateMessages : messages).length === 0 && (
              <div className="flex h-full flex-col items-center justify-center text-center text-xs text-trion-silver/70">
                <p className="max-w-xs leading-relaxed">
                  {privateSessionId
                    ? `${
                        characters.find((c) => c.id === privateAllowedCharId)?.custom_name ||
                        "Companion"
                      } — ${t.privateBannerDesc}`
                    : `${characters[0]?.custom_name || "Amir"} & ${
                        characters[1]?.custom_name || "Aliya"
                      } are ready. Say hello or tap the mic!`}
                </p>
              </div>
            )}

            {(privateSessionId ? privateMessages : messages).map((msg) => {
              const isUser = msg.sender_type === "user";
              const isSystem = msg.sender_type === "system";
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    isUser ? "items-end" : isSystem ? "items-center" : "items-start"
                  }`}
                >
                  {!isSystem && (
                    <span className="mb-1 px-1 text-[10px] font-medium text-trion-silver/80">
                      {msg.speaker_name}
                    </span>
                  )}
                  <div
                    className={`max-w-[88%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                      isUser
                        ? "bg-trion-pearl text-trion-midnight"
                        : isSystem
                        ? "border border-rose-400/30 bg-rose-950/40 text-xs text-rose-200"
                        : "border border-trion-silver/20 bg-trion-midnight/75 text-trion-pearl"
                    }`}
                  >
                    {msg.content}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Input Controls */}
          <form
            onSubmit={handleSendMessage}
            className="mt-3 flex items-center gap-2 rounded-2xl border border-trion-silver/25 bg-trion-midnight/85 p-1.5"
          >
            <button
              type="button"
              onClick={toggleMicSpeechToText}
              aria-label={isListeningMic ? t.voiceStop : t.voiceStart}
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition ${
                isListeningMic
                  ? "bg-rose-500 text-white animate-pulse"
                  : "bg-trion-deep text-trion-silver hover:text-trion-pearl"
              }`}
            >
              {isListeningMic ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>

            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={privateSessionId ? t.privatePlaceholder : t.chatPlaceholder}
              className="flex-1 bg-transparent px-2 text-sm text-trion-pearl outline-none placeholder:text-trion-silver/50"
            />

            <button
              type="submit"
              disabled={sending || !inputText.trim()}
              aria-label={t.sendBtn}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-trion-pearl text-trion-midnight transition hover:bg-white disabled:opacity-40"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </section>
      </main>

      {showNamingModal && (
        <CharacterNamingModal
          language={language}
          initialMaleName={characters[0]?.custom_name || ""}
          initialFemaleName={characters[1]?.custom_name || ""}
          onSave={handleSaveNames}
        />
      )}

      <SideDrawers
        activeTab={drawerTab}
        onClose={() => setDrawerTab(null)}
        language={language}
        theme={theme}
        lowPower3d={lowPower3d}
        memoryEnabled={memoryEnabled}
        voiceAutoplay={voiceAutoplay}
        characters={characters}
        scenes={scenes}
        activeSceneCode={activeSceneCode}
        outfits={outfits}
        memories={memories}
        conversations={conversations}
        isAdmin={Boolean(session?.is_admin)}
        isDemoMode={isDemoMode}
        adminOverview={adminOverview}
        adminUsers={adminUsers}
        onSelectConversation={async (cid) => {
          if (!token) return;
          setConversationId(cid);
          const rows = await trionApi.getConversationMessages(token, cid);
          setMessages(
            rows.map((r) => ({
              id: r.id,
              sender_type: r.sender_type,
              character_id: r.character_id,
              speaker_name: r.speaker_name,
              content: r.content,
              emotion: r.emotion,
              animation_cue: r.animation_cue as AnimationCue,
            }))
          );
        }}
        onSelectScene={async (code) => {
          setActiveSceneCode(code);
          const matchedScene = scenes.find((s) => s.code === code);
          if (matchedScene) {
            const seasonOutfitByGender: Record<string, Record<"male" | "female", string>> = {
              spring: { male: "spring_casual_male", female: "spring_cardigan_female" },
              summer: { male: "summer_breeze_male", female: "summer_denim_female" },
              autumn: { male: "silver_knit_male", female: "autumn_taupe_female" },
              winter: { male: "winter_parka_male", female: "winter_trench_female" },
            };
            const map = seasonOutfitByGender[matchedScene.season];
            if (map) {
              setCharacters((prev) =>
                prev.map((c) => ({
                  ...c,
                  appearance: { ...c.appearance, outfit_code: map[c.gender] },
                }))
              );
            }
          }
          if (token && !isDemoMode) {
            await trionApi.updatePreferences(token, { active_scene_code: code }).catch(() => null);
          }
        }}
        onUpdateOutfit={async (charId, outfitCode) => {
          const match = outfits.find((o) => o.code === outfitCode);
          setCharacters((prev) =>
            prev.map((c) =>
              c.id === charId
                ? {
                    ...c,
                    appearance: {
                      ...c.appearance,
                      outfit_code: outfitCode,
                      primary_color: match?.primary_color || c.appearance.primary_color,
                      accent_color: match?.secondary_color || c.appearance.accent_color,
                    },
                  }
                : c
            )
          );
          if (token && !isDemoMode) {
            await trionApi
              .updateAppearance(token, charId, { outfit_code: outfitCode })
              .catch(() => null);
          }
        }}
        onUpdatePersonality={async (charId, patch) => {
          setCharacters((prev) =>
            prev.map((c) =>
              c.id === charId ? { ...c, personality: { ...c.personality, ...patch } } : c
            )
          );
          if (token && !isDemoMode) {
            await trionApi.updatePersonality(token, charId, patch).catch(() => null);
          }
        }}
        onOpenRename={() => {
          setDrawerTab(null);
          setShowNamingModal(true);
        }}
        onCreateMemory={async (category, content) => {
          if (token && !isDemoMode) {
            const m = await trionApi.createMemory(token, { category, content });
            setMemories((prev) => [m, ...prev]);
          } else {
            setMemories((prev) => [
              {
                id: `m-${Date.now()}`,
                category,
                content,
                source_scope: "shared",
                user_consented: true,
                is_active: true,
              },
              ...prev,
            ]);
          }
        }}
        onToggleMemory={async (id, is_active) => {
          setMemories((prev) => prev.map((m) => (m.id === id ? { ...m, is_active } : m)));
          if (token && !isDemoMode) {
            await trionApi.updateMemory(token, id, { is_active }).catch(() => null);
          }
        }}
        onDeleteMemory={async (id) => {
          setMemories((prev) => prev.filter((m) => m.id !== id));
          if (token && !isDemoMode) {
            await trionApi.deleteMemory(token, id).catch(() => null);
          }
        }}
        onChangeLanguage={async (lang) => {
          setLanguage(lang);
          localStorage.setItem("trion_lang", lang);
          if (token && !isDemoMode) {
            await trionApi.updatePreferences(token, { language: lang }).catch(() => null);
          }
        }}
        onToggleTheme={async () => {
          const next = theme === "dark" ? "light" : "dark";
          setTheme(next);
          if (token && !isDemoMode) {
            await trionApi.updatePreferences(token, { theme: next }).catch(() => null);
          }
        }}
        onToggleLowPower={async () => {
          const next = !lowPower3d;
          setLowPower3d(next);
          if (token && !isDemoMode) {
            await trionApi.updatePreferences(token, { low_power_3d: next }).catch(() => null);
          }
        }}
        onToggleMemoryGlobal={async () => {
          const next = !memoryEnabled;
          setMemoryEnabled(next);
          if (token && !isDemoMode) {
            await trionApi.updatePreferences(token, { memory_enabled: next }).catch(() => null);
          }
        }}
        onToggleVoiceAutoplay={async () => {
          const next = !voiceAutoplay;
          setVoiceAutoplay(next);
          if (!next) voiceQueue.stopAll();
          if (token && !isDemoMode) {
            await trionApi.updatePreferences(token, { voice_autoplay: next }).catch(() => null);
          }
        }}
        onAdminToggleUser={async (uid, active) => {
          if (!token) return;
          await trionApi.adminToggleUser(token, uid, active);
          setAdminUsers((prev) =>
            prev.map((u) => (u.id === uid ? { ...u, is_active: active } : u))
          );
        }}
        onDeleteAccount={async () => {
          if (!token) return;
          await trionApi.deleteAccount(token);
          localStorage.removeItem("trion_token");
          setToken(null);
          setStep("auth");
        }}
        onLogout={() => {
          voiceQueue.stopAll();
          localStorage.removeItem("trion_token");
          setToken(null);
          setIsDemoMode(false);
          setMessages([]);
          setPrivateMessages([]);
          setStep("auth");
        }}
        geminiKey={geminiKey}
        openaiKey={openaiKey}
        elevenLabsKey={elevenLabsKey}
        backendUrl={backendUrl}
        onSaveApiKeys={(gKey, oKey, elKey, bUrl) => {
          setGeminiKey(gKey);
          setOpenaiKey(oKey);
          setElevenLabsKey(elKey);
          setBackendUrl(bUrl);
          localStorage.setItem("trion_byok_gemini", gKey);
          localStorage.setItem("trion_byok_openai", oKey);
          localStorage.setItem("trion_byok_elevenlabs", elKey);
          if (bUrl) localStorage.setItem("trion_api_url", bUrl);
          else localStorage.removeItem("trion_api_url");
          if (gKey || oKey) {
            setAiIsMock(false);
            setAiProviderName(gKey ? "gemini-byok" : "openai-byok");
          } else {
            setAiIsMock(true);
            setAiProviderName("trion-local-brain");
          }
        }}
        onUpdateVoice={async (charId, patch) => {
          setCharacters((prev) =>
            prev.map((c) => (c.id === charId ? { ...c, voice: { ...c.voice, ...patch } } : c))
          );
          if (token && !isDemoMode) {
            await trionApi.updateVoice(token, charId, patch).catch(() => null);
          }
        }}
        onResetVoices={async () => {
          setCharacters((prev) =>
            prev.map((c) => {
              const defVoice =
                c.gender === "male"
                  ? {
                      provider: "edge_tts",
                      voice_id: "uz-UZ-SardorNeural",
                      speech_rate: 0.98,
                      pitch: 0.96,
                      pause_ms: 220,
                      volume: 1.0,
                      intonation: "warm" as const,
                      voice_language: "uz" as const,
                    }
                  : {
                      provider: "edge_tts",
                      voice_id: "uz-UZ-MadinaNeural",
                      speech_rate: 1.02,
                      pitch: 1.04,
                      pause_ms: 190,
                      volume: 1.0,
                      intonation: "warm" as const,
                      voice_language: "uz" as const,
                    };
              return { ...c, voice: defVoice };
            })
          );
        }}
        onPreviewVoice={async (char) => {
          const lang = char.voice.voice_language || language;
          const sampleText =
            lang === "ru"
              ? `Привет! Меня зовут ${char.custom_name || (char.gender === "male" ? "Дониёр" : "Лайло")}. Рад пообщаться с тобой!`
              : lang === "en"
              ? `Hello! I'm ${char.custom_name || (char.gender === "male" ? "Doniyor" : "Laylo")}. Ready to talk with you!`
              : `Assalomu alaykum! Mening ismim ${char.custom_name || (char.gender === "male" ? "Doniyor" : "Laylo")}. O‘zbek tilida ravon va tabiiy gaplashishga tayyorman!`;
          let audioBase64: string | null = null;
          let mimeType: string | null = null;
          if (token && !isDemoMode) {
            try {
              const res = await trionApi.previewVoice(token, {
                voice_id: char.voice.voice_id,
                gender: char.gender,
                language: lang,
                text: sampleText,
                speech_rate: char.voice.speech_rate,
                pitch: char.voice.pitch,
              });
              audioBase64 = res.audio_base64;
              mimeType = res.mime_type;
            } catch {
              // falls back cleanly
            }
          }
          await voiceQueue.speakSample({
            gender: char.gender,
            language: lang,
            voiceId: char.voice.voice_id,
            text: sampleText,
            rate: char.voice.speech_rate,
            pitch: char.voice.pitch,
            volume: char.voice.volume ?? 1.0,
            audioBase64,
            mimeType,
            openaiKey,
            elevenLabsKey,
          });
        }}
        onUpdateGlbModel={(charId, url) => {
          setCharacters((prev) =>
            prev.map((c) =>
              c.id === charId
                ? {
                    ...c,
                    model_asset_url:
                      url || (c.gender === "male" ? "/models/trion-male-rig" : "/models/trion-female-rig"),
                  }
                : c
            )
          );
        }}
      />
    </div>
  );
}

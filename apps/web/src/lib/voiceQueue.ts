import type { LanguageCode, VisemeFrame } from "./types";

export interface NeuralVoiceOption {
  id: string;
  label: string;
  gender: "male" | "female";
  language: LanguageCode;
  provider: "edge_tts" | "openai" | "elevenlabs";
  description: string;
}

export const NEURAL_VOICE_OPTIONS: NeuralVoiceOption[] = [
  {
    id: "uz-UZ-SardorNeural",
    label: "Sardor (O‘zbek — Erkak, Neural)",
    gender: "male",
    language: "uz",
    provider: "edge_tts",
    description: "Tabiiy o‘zbek talaffuzli, tiniq va vazmin erkak ovozi",
  },
  {
    id: "uz-UZ-MadinaNeural",
    label: "Madina (O‘zbek — Ayol, Neural)",
    gender: "female",
    language: "uz",
    provider: "edge_tts",
    description: "Mayin, samimiy va ravon o‘zbek ayol ovozi",
  },
  {
    id: "ru-RU-DmitryNeural",
    label: "Dmitry (Русский — Муж., Neural)",
    gender: "male",
    language: "ru",
    provider: "edge_tts",
    description: "Уверенный и естественный мужской голос",
  },
  {
    id: "ru-RU-SvetlanaNeural",
    label: "Svetlana (Русский — Жен., Neural)",
    gender: "female",
    language: "ru",
    provider: "edge_tts",
    description: "Мягкий и чистый женский голос",
  },
  {
    id: "en-US-AndrewNeural",
    label: "Andrew (English — Male, Neural)",
    gender: "male",
    language: "en",
    provider: "edge_tts",
    description: "Warm, natural adult male voice",
  },
  {
    id: "en-US-AvaNeural",
    label: "Ava (English — Female, Neural)",
    gender: "female",
    language: "en",
    provider: "edge_tts",
    description: "Expressive, clear adult female voice",
  },
];

export interface QueuedSpeechItem {
  characterId: string;
  gender: "male" | "female";
  text: string;
  language: LanguageCode;
  voiceId?: string;
  rate: number;
  pitch: number;
  volume?: number;
  audioBase64?: string | null;
  mimeType?: string | null;
  openaiKey?: string;
  elevenLabsKey?: string;
  visemes: VisemeFrame[];
  onStart: () => void;
  onEnd: () => void;
}

const MALE_VOICE_RE =
  /\b(male|sardor|pavel|dmitry|yuri|maxim|david|mark|daniel|guy|ryan|andrew|brian|george|alex|tolga|onyx|ash)\b/i;
const FEMALE_VOICE_RE =
  /\b(female|madina|irina|svetlana|elena|milena|katya|zira|aria|jenny|sara|hazel|samantha|victoria|ava|emel|nova|shimmer)\b/i;

function loadVoicesAsync(): Promise<SpeechSynthesisVoice[]> {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      resolve([]);
      return;
    }
    const existing = window.speechSynthesis.getVoices();
    if (existing.length > 0) {
      resolve(existing);
      return;
    }
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve(window.speechSynthesis.getVoices());
    };
    window.speechSynthesis.addEventListener("voiceschanged", finish, { once: true });
    setTimeout(finish, 400);
  });
}

function selectBrowserFallbackVoice(
  voices: SpeechSynthesisVoice[],
  language: LanguageCode,
  gender: "male" | "female"
): { voice: SpeechSynthesisVoice | null; utterLang: string } {
  if (voices.length === 0) {
    return {
      voice: null,
      utterLang: language === "ru" ? "ru-RU" : language === "en" ? "en-US" : "tr-TR",
    };
  }
  const preferredLangPrefixes =
    language === "uz" ? ["uz", "tr", "ru", "en"] : language === "ru" ? ["ru", "en"] : ["en", "ru"];

  for (const prefix of preferredLangPrefixes) {
    const pool = voices.filter((v) => v.lang.toLowerCase().startsWith(prefix));
    if (pool.length === 0) continue;
    if (gender === "male") {
      const m = pool.find((v) => MALE_VOICE_RE.test(v.name) && !FEMALE_VOICE_RE.test(v.name));
      if (m) return { voice: m, utterLang: m.lang };
      const nonF = pool.find((v) => !FEMALE_VOICE_RE.test(v.name));
      if (nonF) return { voice: nonF, utterLang: nonF.lang };
      return { voice: pool[0], utterLang: pool[0].lang };
    }
    const f = pool.find((v) => FEMALE_VOICE_RE.test(v.name) && !MALE_VOICE_RE.test(v.name));
    if (f) return { voice: f, utterLang: f.lang };
    const nonM = pool.find((v) => !MALE_VOICE_RE.test(v.name));
    if (nonM) return { voice: nonM, utterLang: nonM.lang };
    return { voice: pool[pool.length - 1], utterLang: pool[pool.length - 1].lang };
  }
  return { voice: voices[0], utterLang: voices[0].lang };
}

async function synthesizeBrowserDirectNeural(item: QueuedSpeechItem): Promise<string | null> {
  const cleanText = item.text.replace(/\[.*?\]/g, "").trim();
  if (!cleanText) return null;

  if (item.openaiKey) {
    try {
      const resp = await fetch("https://api.openai.com/v1/audio/speech", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${item.openaiKey}`,
        },
        body: JSON.stringify({
          model: "gpt-4o-mini-tts",
          voice: item.gender === "male" ? "onyx" : "nova",
          input: cleanText,
          speed: Math.max(0.8, Math.min(1.2, item.rate)),
        }),
      });
      if (resp.ok) {
        const blob = await resp.blob();
        return URL.createObjectURL(blob);
      }
    } catch {
      // ignore and try next
    }
  }

  if (item.elevenLabsKey) {
    try {
      // ElevenLabs standard multilingual voices (Adam / Rachel)
      const elVoice = item.gender === "male" ? "pNInz6obpgDQGcFmaJgB" : "21m00Tcm4TlvDq8ikWAM";
      const resp = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${elVoice}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "xi-api-key": item.elevenLabsKey,
        },
        body: JSON.stringify({
          text: cleanText,
          model_id: "eleven_multilingual_v2",
        }),
      });
      if (resp.ok) {
        const blob = await resp.blob();
        return URL.createObjectURL(blob);
      }
    } catch {
      // fallback below
    }
  }
  return null;
}

class SequentialVoiceQueue {
  private queue: QueuedSpeechItem[] = [];
  private isPlaying = false;
  private activeAudio: HTMLAudioElement | null = null;
  public lastProviderUsed: string = "edge_tts / browser";

  enqueue(item: QueuedSpeechItem) {
    this.queue.push(item);
    if (!this.isPlaying) {
      void this.drain();
    }
  }

  stopAll() {
    this.queue = [];
    this.isPlaying = false;
    if (this.activeAudio) {
      this.activeAudio.pause();
      this.activeAudio = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }

  async speakSample(opts: {
    gender: "male" | "female";
    language: LanguageCode;
    voiceId: string;
    text: string;
    rate: number;
    pitch: number;
    volume: number;
    audioBase64?: string | null;
    mimeType?: string | null;
    openaiKey?: string;
    elevenLabsKey?: string;
  }) {
    this.stopAll();
    await new Promise<void>((resolve) => {
      this.enqueue({
        characterId: `preview-${opts.gender}`,
        gender: opts.gender,
        text: opts.text,
        language: opts.language,
        voiceId: opts.voiceId,
        rate: opts.rate,
        pitch: opts.pitch,
        volume: opts.volume,
        audioBase64: opts.audioBase64,
        mimeType: opts.mimeType,
        openaiKey: opts.openaiKey,
        elevenLabsKey: opts.elevenLabsKey,
        visemes: [],
        onStart: () => {},
        onEnd: resolve,
      });
    });
  }

  private async drain() {
    this.isPlaying = true;
    while (this.queue.length > 0) {
      const next = this.queue.shift()!;
      next.onStart();
      try {
        if (next.audioBase64 && next.mimeType) {
          this.lastProviderUsed = "neural_backend";
          await this.playAudioUrl(`data:${next.mimeType};base64,${next.audioBase64}`, next.volume ?? 1);
        } else {
          const directUrl = await synthesizeBrowserDirectNeural(next);
          if (directUrl) {
            this.lastProviderUsed = next.openaiKey ? "openai_tts" : "elevenlabs_tts";
            await this.playAudioUrl(directUrl, next.volume ?? 1);
            URL.revokeObjectURL(directUrl);
          } else {
            this.lastProviderUsed = "browser_fallback";
            await this.playBrowserSpeech(next);
          }
        }
      } catch {
        const fallbackMs = Math.min(3500, Math.max(1200, next.text.length * 45));
        await new Promise((r) => setTimeout(r, fallbackMs));
      } finally {
        next.onEnd();
      }
      await new Promise((r) => setTimeout(r, 200));
    }
    this.isPlaying = false;
  }

  private playAudioUrl(url: string, volume: number): Promise<void> {
    return new Promise((resolve, reject) => {
      const audio = new Audio(url);
      audio.volume = Math.max(0, Math.min(1, volume));
      this.activeAudio = audio;
      audio.onended = () => {
        this.activeAudio = null;
        resolve();
      };
      audio.onerror = () => {
        this.activeAudio = null;
        reject(new Error("Audio playback failed"));
      };
      audio.play().catch(reject);
    });
  }

  private async playBrowserSpeech(item: QueuedSpeechItem): Promise<void> {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      await new Promise((r) => setTimeout(r, 1500));
      return;
    }
    const voices = await loadVoicesAsync();
    const { voice, utterLang } = selectBrowserFallbackVoice(voices, item.language, item.gender);
    const spokenText = item.text.replace(/\[.*?\]/g, "").trim();
    if (!spokenText) return;

    await new Promise<void>((resolve) => {
      const utter = new SpeechSynthesisUtterance(spokenText);
      utter.lang = utterLang;
      if (voice) utter.voice = voice;
      utter.volume = Math.max(0, Math.min(1, item.volume ?? 1));
      utter.rate = Math.max(0.8, Math.min(1.2, item.rate || 1.0));
      utter.pitch = Math.max(0.8, Math.min(1.2, item.pitch || (item.gender === "male" ? 0.92 : 1.08)));

      const guardMs = Math.min(11000, Math.max(2200, spokenText.length * 90));
      const guardTimer = setTimeout(resolve, guardMs);
      utter.onend = () => {
        clearTimeout(guardTimer);
        resolve();
      };
      utter.onerror = () => {
        clearTimeout(guardTimer);
        resolve();
      };
      window.speechSynthesis.speak(utter);
    });
  }
}

export const voiceQueue = new SequentialVoiceQueue();

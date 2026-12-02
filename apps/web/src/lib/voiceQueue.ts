import type { LanguageCode, VisemeFrame } from "./types";

export interface QueuedSpeechItem {
  characterId: string;
  gender: "male" | "female";
  text: string;
  language: LanguageCode;
  rate: number;
  pitch: number;
  audioBase64?: string | null;
  mimeType?: string | null;
  visemes: VisemeFrame[];
  onStart: () => void;
  onEnd: () => void;
}

const MALE_VOICE_RE =
  /\b(male|pavel|dmitry|yuri|maxim|david|mark|daniel|guy|ryan|andrew|brian|george|alex|richard|james|thomas|tolga|mehmet|onyx|ash)\b/i;
const FEMALE_VOICE_RE =
  /\b(female|irina|svetlana|elena|milena|katya|zira|aria|jenny|sara|hazel|samantha|victoria|natalia|emma|olivia|emel|yelda|nova|shimmer)\b/i;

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

function selectVoiceForCompanion(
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

  // Uzbek rarely exists natively in OS TTS; fall back to Turkic (tr) -> Russian (ru) -> English (en)
  const preferredLangPrefixes =
    language === "uz"
      ? ["uz", "tr", "ru", "en"]
      : language === "ru"
      ? ["ru", "en"]
      : ["en", "ru"];

  for (const prefix of preferredLangPrefixes) {
    const langPool = voices.filter((v) => v.lang.toLowerCase().startsWith(prefix));
    if (langPool.length === 0) continue;

    if (gender === "male") {
      const explicitMale = langPool.find(
        (v) => MALE_VOICE_RE.test(v.name) && !FEMALE_VOICE_RE.test(v.name)
      );
      if (explicitMale) return { voice: explicitMale, utterLang: explicitMale.lang };
      const nonFemale = langPool.find((v) => !FEMALE_VOICE_RE.test(v.name));
      if (nonFemale) return { voice: nonFemale, utterLang: nonFemale.lang };
      return { voice: langPool[0], utterLang: langPool[0].lang };
    } else {
      const explicitFemale = langPool.find(
        (v) => FEMALE_VOICE_RE.test(v.name) && !MALE_VOICE_RE.test(v.name)
      );
      if (explicitFemale) return { voice: explicitFemale, utterLang: explicitFemale.lang };
      const nonMale = langPool.find((v) => !MALE_VOICE_RE.test(v.name));
      if (nonMale) return { voice: nonMale, utterLang: nonMale.lang };
      return {
        voice: langPool[langPool.length - 1],
        utterLang: langPool[langPool.length - 1].lang,
      };
    }
  }

  return { voice: voices[0], utterLang: voices[0].lang };
}

/**
 * Guarantees strictly sequential companion speech playback —
 * 28yo Male warm baritone (pitch ~0.86) and 25yo Female natural bright tone (pitch ~1.15).
 * The two companions NEVER overlap.
 */
class SequentialVoiceQueue {
  private queue: QueuedSpeechItem[] = [];
  private isPlaying = false;
  private activeAudio: HTMLAudioElement | null = null;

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

  async speakSample(gender: "male" | "female", language: LanguageCode, text: string) {
    this.stopAll();
    await new Promise<void>((resolve) => {
      this.enqueue({
        characterId: `test-${gender}`,
        gender,
        text,
        language,
        rate: gender === "male" ? 0.96 : 1.03,
        pitch: gender === "male" ? 0.85 : 1.15,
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
          await this.playBase64Audio(next.audioBase64, next.mimeType);
        } else {
          await this.playBrowserSpeech(next);
        }
      } catch {
        const fallbackMs = Math.min(3500, Math.max(1200, next.text.length * 45));
        await new Promise((r) => setTimeout(r, fallbackMs));
      } finally {
        next.onEnd();
      }
      await new Promise((r) => setTimeout(r, 220));
    }
    this.isPlaying = false;
  }

  private playBase64Audio(b64: string, mimeType: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const audio = new Audio(`data:${mimeType};base64,${b64}`);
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
    const { voice, utterLang } = selectVoiceForCompanion(voices, item.language, item.gender);

    // Strip visual tags before speaking aloud
    const spokenText = item.text.replace(/\[.*?\]/g, "").trim();
    if (!spokenText) return;

    await new Promise<void>((resolve) => {
      const utter = new SpeechSynthesisUtterance(spokenText);
      utter.lang = utterLang;
      if (voice) utter.voice = voice;

      // Distinct 28yo Male vs 25yo Female tuning
      utter.rate = item.rate || (item.gender === "male" ? 0.96 : 1.03);
      utter.pitch = item.pitch || (item.gender === "male" ? 0.85 : 1.15);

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

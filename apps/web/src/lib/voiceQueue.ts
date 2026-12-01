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

/**
 * Guarantees strictly sequential companion speech playback —
 * the two companions NEVER speak simultaneously.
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
        // Fallback timing so lip-sync completes gracefully even if audio is muted/blocked
        const fallbackMs = Math.min(3500, Math.max(1200, next.text.length * 45));
        await new Promise((r) => setTimeout(r, fallbackMs));
      } finally {
        next.onEnd();
      }
      await new Promise((r) => setTimeout(r, 200));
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

  private playBrowserSpeech(item: QueuedSpeechItem): Promise<void> {
    return new Promise((resolve) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        setTimeout(resolve, 1600);
        return;
      }
      const utter = new SpeechSynthesisUtterance(item.text);
      utter.lang = item.language === "ru" ? "ru-RU" : item.language === "en" ? "en-US" : "uz-UZ";
      utter.rate = item.rate || 1.0;
      utter.pitch = item.pitch || (item.gender === "male" ? 0.88 : 1.12);

      const voices = window.speechSynthesis.getVoices();
      const langPrefix = utter.lang.slice(0, 2);
      const matching = voices.filter((v) => v.lang.toLowerCase().startsWith(langPrefix));
      if (matching.length > 1) {
        utter.voice = item.gender === "male" ? matching[0] : matching[matching.length - 1];
      } else if (matching.length === 1) {
        utter.voice = matching[0];
      }

      const guardTimer = setTimeout(resolve, Math.min(8000, Math.max(2000, item.text.length * 85)));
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

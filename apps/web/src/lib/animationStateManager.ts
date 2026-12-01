import type { AnimationCue, VisemeFrame } from "./types";

export interface CharacterAnimationState {
  cue: AnimationCue;
  posture: "stand" | "sit" | "walk";
  isSpeaking: boolean;
  isListening: boolean;
  isEarsCovered: boolean;
  lookAtPartner: boolean;
  mouthOpen: number;
  smile: number;
  blink: number;
  browLift: number;
  headYaw: number;
  headPitch: number;
  headRoll: number;
  lastChangedAt: number;
}

const IDLE_VARIATIONS: AnimationCue[] = [
  "idle_listen",
  "nod_listen",
  "curious_tilt",
  "look_at_partner",
];

/**
 * Dedicated Animation State Manager:
 * Prevents repetitive identical idle animations, drives viseme lip-sync,
 * and computes facial blend & skeletal target poses for 3D characters.
 */
export class AnimationStateManager {
  private lastCueByChar: Record<string, AnimationCue> = {};

  pickNonRepeatingCue(charId: string, requested: AnimationCue): AnimationCue {
    const prev = this.lastCueByChar[charId];
    if (requested === "idle_listen" && prev === "idle_listen") {
      const alt = IDLE_VARIATIONS.find((c) => c !== prev) || "nod_listen";
      this.lastCueByChar[charId] = alt;
      return alt;
    }
    this.lastCueByChar[charId] = requested;
    return requested;
  }

  sampleVisemeWeight(visemes: VisemeFrame[], elapsedMs: number): number {
    if (!visemes.length) return 0;
    let activeWeight = 0;
    for (let i = 0; i < visemes.length; i += 1) {
      if (visemes[i].t_ms <= elapsedMs) {
        activeWeight = visemes[i].weight;
      } else {
        break;
      }
    }
    return activeWeight;
  }

  computeTargets(
    cue: AnimationCue,
    timeSec: number,
    isSpeaking: boolean,
    mouthVisemeWeight: number,
    slot: number
  ): Omit<CharacterAnimationState, "cue" | "posture" | "isSpeaking" | "isListening" | "lastChangedAt"> {
    // Natural periodic blink every ~3.4s
    const blinkPhase = (timeSec + slot * 1.1) % 3.4;
    const blink = blinkPhase > 3.24 ? Math.sin(((blinkPhase - 3.24) / 0.16) * Math.PI) : 0;

    let smile = 0.22;
    let browLift = 0.0;
    let headYaw = slot === 1 ? 0.12 : -0.12;
    let headPitch = 0.0;
    let headRoll = 0.0;
    let lookAtPartner = false;
    let isEarsCovered = false;

    switch (cue) {
      case "laugh":
        smile = 0.92;
        browLift = 0.35;
        headPitch = Math.sin(timeSec * 10) * 0.08 - 0.05;
        break;
      case "curious_tilt":
        smile = 0.35;
        browLift = 0.55;
        headRoll = slot === 1 ? 0.16 : -0.16;
        break;
      case "surprise":
        smile = 0.2;
        browLift = 0.85;
        headPitch = -0.06;
        break;
      case "empathetic_sad":
        smile = 0.05;
        browLift = -0.25;
        headRoll = 0.1;
        headPitch = 0.08;
        break;
      case "think_serious":
        smile = 0.08;
        headYaw = slot === 1 ? 0.22 : -0.22;
        headPitch = 0.06;
        break;
      case "nod_listen":
        smile = 0.3;
        headPitch = Math.sin(timeSec * 4.5) * 0.1;
        break;
      case "look_at_partner":
        lookAtPartner = true;
        headYaw = slot === 1 ? 0.42 : -0.42;
        smile = 0.35;
        break;
      case "cover_ears":
        isEarsCovered = true;
        smile = 0.05;
        headYaw = slot === 1 ? -0.55 : 0.55;
        break;
      case "wave_goodbye":
        smile = 0.72;
        headRoll = 0.06;
        break;
      case "lean_listen":
        smile = 0.32;
        headPitch = 0.06;
        break;
      default:
        headYaw += Math.sin(timeSec * 0.7 + slot) * 0.05;
        headPitch += Math.sin(timeSec * 0.5 + slot) * 0.03;
        break;
    }

    const mouthOpen = isSpeaking
      ? Math.max(mouthVisemeWeight, Math.abs(Math.sin(timeSec * 14)) * 0.45)
      : cue === "laugh"
      ? 0.42
      : 0.04;

    return {
      isEarsCovered,
      lookAtPartner,
      mouthOpen,
      smile,
      blink,
      browLift,
      headYaw,
      headPitch,
      headRoll,
    };
  }
}

export const animationManager = new AnimationStateManager();

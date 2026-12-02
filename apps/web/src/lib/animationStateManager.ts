import type { AnimationCue, EmotionState, GazeTarget, VisemeFrame } from "./types";

export interface SkeletalPoseTargets {
  hipY: number;
  spinePitch: number;
  spineYaw: number;
  spineRoll: number;
  headYaw: number;
  headPitch: number;
  headRoll: number;
  eyeLookX: number;
  eyeLookY: number;
  blink: number;
  browLift: number;
  browFurrow: number;
  eyeWide: number;
  mouthOpen: number;
  mouthSmile: number;
  leftShoulderX: number;
  leftShoulderZ: number;
  leftElbowX: number;
  rightShoulderX: number;
  rightShoulderZ: number;
  rightElbowX: number;
  leftThighX: number;
  leftKneeX: number;
  rightThighX: number;
  rightKneeX: number;
}

const IDLE_VARIATIONS: AnimationCue[] = [
  "breathe_calm",
  "nod_listen",
  "curious_tilt",
  "look_at_partner",
];

/**
 * Full Skeletal + Facial Blendshape State Machine.
 * Computes smooth joint rotations, grounded foot stride phases,
 * facial expressions, and viseme-synced lip targets without repetition.
 */
export class AnimationStateManager {
  private lastCueByChar: Record<string, AnimationCue> = {};

  pickNonRepeatingCue(charId: string, requested: AnimationCue): AnimationCue {
    const prev = this.lastCueByChar[charId];
    if ((requested === "idle_listen" || requested === "breathe_calm") && prev === requested) {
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

  computeSkeletalPose(params: {
    cue: AnimationCue;
    emotion: EmotionState | string;
    gazeTarget: GazeTarget;
    timeSec: number;
    slot: number;
    isSpeaking: boolean;
    isPartnerSpeaking: boolean;
    isSeated: boolean;
    isWalking: boolean;
    walkSpeed: number;
    mouthVisemeWeight: number;
    pointerX: number;
    pointerY: number;
  }): SkeletalPoseTargets {
    const {
      cue,
      emotion,
      gazeTarget,
      timeSec,
      slot,
      isSpeaking,
      isPartnerSpeaking,
      isSeated,
      isWalking,
      walkSpeed,
      mouthVisemeWeight,
      pointerX,
      pointerY,
    } = params;

    const isMale = slot === 1;
    const t = timeSec + (isMale ? 0 : 1.35);

    // Natural asynchronous blinking (~3.3s interval)
    const blinkCycle = t % 3.35;
    const blink = blinkCycle > 3.19 ? Math.sin(((blinkCycle - 3.19) / 0.16) * Math.PI) : 0;

    // Default relaxed standing skeletal pose
    let hipY = 0;
    let spinePitch = Math.sin(t * 1.4) * 0.015;
    let spineYaw = (isMale ? 0.08 : -0.08) + pointerX * 0.09;
    let spineRoll = Math.sin(t * 0.7) * 0.015;

    let headYaw = pointerX * 0.14 + Math.sin(t * 0.65) * 0.04;
    let headPitch = pointerY * 0.08 + Math.sin(t * 1.2) * 0.02;
    let headRoll = 0;

    let eyeLookX = pointerX * 0.25;
    let eyeLookY = -pointerY * 0.18;

    let browLift = 0;
    let browFurrow = 0;
    let eyeWide = 0;
    let mouthSmile = 0.25;

    let leftShoulderX = Math.sin(t * 1.4) * 0.03;
    let leftShoulderZ = 0.12;
    let leftElbowX = -0.18;
    let rightShoulderX = -Math.sin(t * 1.4) * 0.03;
    let rightShoulderZ = -0.12;
    let rightElbowX = -0.18;

    let leftThighX = 0;
    let leftKneeX = 0;
    let rightThighX = 0;
    let rightKneeX = 0;

    // 1. Locomotion (grounded stride + seated hip/knee flexion)
    if (isWalking && !isSeated) {
      const stride = t * 5.2;
      const swing = Math.sin(stride) * Math.min(1, walkSpeed);
      hipY = Math.abs(Math.cos(stride)) * 0.045;
      spinePitch = 0.06;
      leftThighX = swing * 0.42;
      rightThighX = -swing * 0.42;
      leftKneeX = Math.max(0, -swing * 0.55);
      rightKneeX = Math.max(0, swing * 0.55);
      leftShoulderX = -swing * 0.34;
      rightShoulderX = swing * 0.34;
      leftElbowX = -0.35;
      rightElbowX = -0.35;
    } else if (isSeated) {
      hipY = -0.44;
      spinePitch = -0.05;
      leftThighX = -1.42;
      rightThighX = -1.42;
      leftKneeX = 1.42;
      rightKneeX = 1.42;
      leftShoulderX = -0.35;
      rightShoulderX = -0.35;
      leftElbowX = -0.75;
      rightElbowX = -0.75;
    }

    // 2. Partner gaze when listening
    if (!isSpeaking && isPartnerSpeaking && cue !== "cover_ears") {
      headYaw = isMale ? 0.42 : -0.42;
      spineYaw = isMale ? 0.18 : -0.18;
      headPitch = Math.sin(t * 3.4) * 0.07; // listening nod
      eyeLookX = isMale ? 0.35 : -0.35;
    }

    // 3. Emotion & Gesture Overlay
    switch (cue) {
      case "jump_joy": {
        if (!isSeated && !isWalking) {
          const jumpArc = Math.max(0, Math.sin(t * 5.2));
          hipY = jumpArc * 0.22;
          leftKneeX = jumpArc * 0.32;
          rightKneeX = jumpArc * 0.32;
        }
        mouthSmile = 0.78;
        browLift = 0.28;
        leftShoulderX = -0.85;
        leftShoulderZ = 0.42;
        leftElbowX = -0.9;
        rightShoulderX = -0.85;
        rightShoulderZ = -0.42;
        rightElbowX = -0.9;
        break;
      }
      case "laugh":
      case "laugh_shoulders": {
        mouthSmile = 0.95;
        browLift = 0.32;
        headPitch = -0.14 + Math.sin(t * 11) * 0.07;
        spinePitch = -0.06 + Math.sin(t * 11) * 0.03;
        leftShoulderZ = 0.18 + Math.sin(t * 11) * 0.05;
        rightShoulderZ = -0.18 - Math.sin(t * 11) * 0.05;
        rightShoulderX = -0.55;
        rightElbowX = -1.05;
        break;
      }
      case "hand_chin_think":
      case "think_serious": {
        // Hand raised to chin + thoughtful sideways gaze
        rightShoulderX = -1.15;
        rightShoulderZ = 0.18;
        rightElbowX = -1.85;
        headYaw = isMale ? -0.22 : 0.22;
        headPitch = 0.08;
        headRoll = isMale ? 0.08 : -0.08;
        eyeLookX = isMale ? -0.42 : 0.42;
        eyeLookY = 0.25;
        mouthSmile = 0.08;
        browLift = 0.18;
        break;
      }
      case "hands_up_surprise":
      case "surprise": {
        browLift = 0.85;
        eyeWide = 0.85;
        mouthSmile = 0.15;
        headPitch = -0.08;
        leftShoulderX = -0.95;
        leftShoulderZ = 0.38;
        leftElbowX = -0.85;
        rightShoulderX = -0.95;
        rightShoulderZ = -0.38;
        rightElbowX = -0.85;
        break;
      }
      case "bow_quiet":
      case "empathetic_sad": {
        browFurrow = 0.65;
        mouthSmile = -0.15;
        headPitch = 0.24;
        spinePitch = 0.1;
        leftShoulderZ = 0.06;
        rightShoulderZ = -0.06;
        break;
      }
      case "shy_glance": {
        mouthSmile = 0.48;
        headPitch = 0.16;
        headYaw = isMale ? -0.18 : 0.18;
        eyeLookY = -0.42;
        leftShoulderX = -0.28;
        rightShoulderX = -0.45;
        rightElbowX = -0.95;
        break;
      }
      case "expressive_gesture":
      case "speak_warm": {
        mouthSmile = 0.44;
        browLift = 0.22;
        leftShoulderX = -0.48 + Math.sin(t * 3.4) * 0.22;
        leftShoulderZ = 0.22;
        leftElbowX = -0.88 + Math.cos(t * 3.1) * 0.25;
        rightShoulderX = -0.52 + Math.cos(t * 3.6) * 0.24;
        rightShoulderZ = -0.22;
        rightElbowX = -0.92 + Math.sin(t * 3.3) * 0.25;
        break;
      }
      case "stand_upright": {
        mouthSmile = 0.12;
        spinePitch = -0.02;
        headPitch = 0.0;
        break;
      }
      case "curious_tilt": {
        headRoll = isMale ? 0.16 : -0.16;
        browLift = 0.48;
        mouthSmile = 0.35;
        break;
      }
      case "nod_listen": {
        headPitch = Math.sin(t * 4.2) * 0.11;
        mouthSmile = 0.32;
        break;
      }
      case "wave_goodbye": {
        mouthSmile = 0.72;
        rightShoulderX = -0.35;
        rightShoulderZ = -2.35 + Math.sin(t * 7.5) * 0.32;
        rightElbowX = -0.35;
        break;
      }
      case "cover_ears": {
        // Both hands cover ears in Private Mode
        mouthSmile = 0.04;
        headYaw = isMale ? -0.58 : 0.58;
        spineYaw = isMale ? -0.35 : 0.35;
        leftShoulderX = -0.65;
        leftShoulderZ = 1.65;
        leftElbowX = -1.95;
        rightShoulderX = -0.65;
        rightShoulderZ = -1.65;
        rightElbowX = -1.95;
        break;
      }
      default:
        break;
    }

    // Override eye gaze if choreography specifies away/down
    if (gazeTarget === "down") eyeLookY = -0.45;
    else if (gazeTarget === "away") eyeLookX = isMale ? -0.45 : 0.45;

    // 4. Lip-sync mouth opening ONLY for the speaking companion (listener keeps mouth closed)
    let mouthOpen = 0.02;
    if (isSpeaking) {
      mouthOpen = Math.max(mouthVisemeWeight, 0.18 + Math.abs(Math.sin(t * 15)) * 0.52);
    } else if (emotion === "laugh") {
      mouthOpen = 0.36;
    } else if (emotion === "surprised") {
      mouthOpen = 0.28;
    }

    return {
      hipY,
      spinePitch,
      spineYaw,
      spineRoll,
      headYaw,
      headPitch,
      headRoll,
      eyeLookX,
      eyeLookY,
      blink,
      browLift,
      browFurrow,
      eyeWide,
      mouthOpen,
      mouthSmile,
      leftShoulderX,
      leftShoulderZ,
      leftElbowX,
      rightShoulderX,
      rightShoulderZ,
      rightElbowX,
      leftThighX,
      leftKneeX,
      rightThighX,
      rightKneeX,
    };
  }
}

export const animationManager = new AnimationStateManager();

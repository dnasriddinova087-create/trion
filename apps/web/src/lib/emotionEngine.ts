import type {
  AnimationCue,
  ConversationMode,
  EmotionState,
  GazeTarget,
  LocomotionGoal,
} from "./types";

export interface FrontendChoreography {
  emotion: EmotionState;
  bodyAction: AnimationCue;
  partnerReaction: AnimationCue;
  gazeTarget: GazeTarget;
  durationMs: number;
  locomotionGoal: LocomotionGoal;
}

const EMOTION_SPECS: Record<
  EmotionState,
  {
    bodyAction: AnimationCue;
    partnerReaction: AnimationCue;
    gazeTarget: GazeTarget;
    durationMs: number;
  }
> = {
  happy: {
    bodyAction: "jump_joy",
    partnerReaction: "speak_warm",
    gazeTarget: "user",
    durationMs: 2200,
  },
  laugh: {
    bodyAction: "laugh_shoulders",
    partnerReaction: "laugh",
    gazeTarget: "partner",
    durationMs: 2400,
  },
  sad: {
    bodyAction: "bow_quiet",
    partnerReaction: "nod_listen",
    gazeTarget: "user",
    durationMs: 2700,
  },
  surprised: {
    bodyAction: "hands_up_surprise",
    partnerReaction: "curious_tilt",
    gazeTarget: "user",
    durationMs: 2000,
  },
  serious: {
    bodyAction: "stand_upright",
    partnerReaction: "nod_listen",
    gazeTarget: "user",
    durationMs: 2500,
  },
  thinking: {
    bodyAction: "hand_chin_think",
    partnerReaction: "look_at_partner",
    gazeTarget: "away",
    durationMs: 2500,
  },
  shy: {
    bodyAction: "shy_glance",
    partnerReaction: "speak_warm",
    gazeTarget: "down",
    durationMs: 2200,
  },
  excited: {
    bodyAction: "expressive_gesture",
    partnerReaction: "nod_listen",
    gazeTarget: "user",
    durationMs: 2300,
  },
  calm: {
    bodyAction: "breathe_calm",
    partnerReaction: "nod_listen",
    gazeTarget: "user",
    durationMs: 2400,
  },
};

export function planFrontendChoreography(params: {
  userText: string;
  replyText: string;
  mode: ConversationMode;
  gender: "male" | "female";
  isSecondTurn: boolean;
  lastAction?: AnimationCue;
}): FrontendChoreography {
  const combined = `${params.userText} ${params.replyText}`.toLowerCase();

  let emotion: EmotionState = params.gender === "male" ? "calm" : "happy";
  if (/(haha|xaxa|kul|hazil|latifa|joke|funny|смеш|шут)/i.test(combined)) {
    emotion = "laugh";
  } else if (/(voy|rostdanmi|nahotki|wow|amazing|ого|удив)/i.test(combined)) {
    emotion = "surprised";
  } else if (/(uyal|iltifot|maqtov|blush|shy|смущ|стесня)/i.test(combined)) {
    emotion = "shy";
  } else if (/(charch|xafa|qiyin|yolg'iz|tushkun|sad|tired|груст|устал)/i.test(combined)) {
    emotion = "sad";
  } else if (/(o'yla|o‘yla|fikr|mantiq|tahlil|why|think|подум)/i.test(combined) || params.replyText.includes("?")) {
    emotion = params.gender === "male" || !params.isSecondTurn ? "thinking" : "excited";
  } else if (/(zo'r|ajoyib|urrah|super|great|happy|отлич|ура)/i.test(combined)) {
    emotion = params.isSecondTurn ? "happy" : "excited";
  } else if (params.mode === "deep_talk") {
    emotion = "serious";
  } else if (params.mode === "fun") {
    emotion = "excited";
  }

  const spec = EMOTION_SPECS[emotion];
  let bodyAction = spec.bodyAction;
  if (params.lastAction && params.lastAction === bodyAction) {
    bodyAction = bodyAction === "breathe_calm" ? "expressive_gesture" : "speak_warm";
  }

  let locomotionGoal: LocomotionGoal = "keep";
  if (/(o'tir|o‘tir|sit|сядь|присядь)/i.test(combined)) locomotionGoal = "sit_bench";
  else if (/(o'rningdan tur|turib|stand up|встань)/i.test(combined)) locomotionGoal = "stand_default";
  else if (/(yaqin|yur|kel|walk|closer|подойди)/i.test(combined)) locomotionGoal = "near_partner";
  else if (/(sakr|jump|urrah|прыг)/i.test(combined)) locomotionGoal = "jump_center";

  return {
    emotion,
    bodyAction,
    partnerReaction: spec.partnerReaction,
    gazeTarget: spec.gazeTarget,
    durationMs: spec.durationMs,
    locomotionGoal,
  };
}

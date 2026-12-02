export type LanguageCode = "uz" | "ru" | "en";
export type ThemeMode = "dark" | "light";
export type ConversationMode = "friends" | "private" | "learning" | "fun" | "deep_talk" | "free";

export type EmotionState =
  | "happy"
  | "laugh"
  | "sad"
  | "surprised"
  | "serious"
  | "thinking"
  | "shy"
  | "excited"
  | "calm";

export type AnimationCue =
  | "idle_listen"
  | "nod_listen"
  | "speak_warm"
  | "laugh"
  | "laugh_shoulders"
  | "curious_tilt"
  | "think_serious"
  | "hand_chin_think"
  | "surprise"
  | "hands_up_surprise"
  | "empathetic_sad"
  | "bow_quiet"
  | "shy_glance"
  | "jump_joy"
  | "expressive_gesture"
  | "breathe_calm"
  | "stand_upright"
  | "wave_goodbye"
  | "look_at_partner"
  | "cover_ears"
  | "sit_relax"
  | "stand_ready"
  | "walk_step"
  | "lean_listen";

export type GazeTarget = "user" | "partner" | "away" | "down";
export type LocomotionGoal = "keep" | "sit_bench" | "stand_default" | "near_partner" | "jump_center";
export type StageViewMode = "rig3d" | "portrait";

export interface VisemeFrame {
  t_ms: number;
  viseme: string;
  weight: number;
}

export interface CharacterProfile {
  id: string;
  slot: number;
  gender: "male" | "female";
  custom_name: string | null;
  is_named: boolean;
  model_asset_url: string;
  personality: {
    archetype: string;
    warmth: number;
    humor: number;
    logic: number;
    curiosity: number;
    assertiveness: number;
    traits: string[];
  };
  voice: {
    provider: string;
    voice_id: string;
    speech_rate: number;
    pitch: number;
    pause_ms: number;
    volume?: number;
    intonation?: "calm" | "warm" | "expressive" | "serious";
    voice_language?: LanguageCode;
  };
  appearance: {
    outfit_code: string;
    primary_color: string;
    accent_color: string;
    hairstyle: string;
    accessory: string | null;
  };
}

export interface EnvironmentScene {
  id: string;
  code: string;
  season: "spring" | "summer" | "autumn" | "winter";
  time_of_day: "morning" | "night";
  title_uz: string;
  title_ru: string;
  title_en: string;
  sky_top_hex: string;
  sky_bottom_hex: string;
  ambient_light_hex: string;
  particle_type: string;
  ambience_audio_key: string;
  is_premium: boolean;
}

export interface OutfitOption {
  code: string;
  name: string;
  gender_target: "male" | "female" | "unisex";
  season_tag: string;
  primary_color: string;
  secondary_color: string;
  accessory_tag: string | null;
  is_premium: boolean;
}

export interface ChatMessageItem {
  id: string;
  sender_type: "user" | "character" | "system";
  character_id?: string | null;
  speaker_name: string;
  content: string;
  emotion: string;
  animation_cue: AnimationCue;
  is_mock?: boolean;
  provider?: string;
  created_at?: string;
}

export interface MemoryItem {
  id: string;
  category: "name" | "interest" | "hobby" | "fact" | "preference" | "summary";
  content: string;
  source_scope: string;
  user_consented: boolean;
  is_active: boolean;
}

export interface UserSessionData {
  id: string;
  email: string;
  is_email_verified: boolean;
  is_admin: boolean;
  profile: {
    display_name: string;
    bio: string | null;
    timezone: string;
  };
  preferences: {
    language: LanguageCode;
    theme: ThemeMode;
    memory_enabled: boolean;
    auto_save_memory: boolean;
    low_power_3d: boolean;
    voice_autoplay: boolean;
    active_scene_code: string;
    auto_season_time: boolean;
  };
  subscription: {
    plan: string;
    status: string;
    monthly_message_limit: number;
    monthly_voice_seconds_limit: number;
  };
}

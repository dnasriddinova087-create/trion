import type {
  CharacterProfile,
  ConversationMode,
  EnvironmentScene,
  LanguageCode,
  MemoryItem,
  OutfitOption,
  UserSessionData,
} from "./types";

const API_BASE =
  (typeof process !== "undefined" && process.env.NEXT_PUBLIC_API_URL) ||
  "http://localhost:8000";

export function getApiBaseUrl(): string {
  if (typeof window !== "undefined") {
    const custom = localStorage.getItem("trion_api_url");
    if (custom && custom.trim()) return custom.trim().replace(/\/$/, "");
  }
  return API_BASE.replace(/\/$/, "");
}

export function getWsBaseUrl(): string {
  const configured =
    typeof process !== "undefined" && process.env.NEXT_PUBLIC_WS_URL
      ? process.env.NEXT_PUBLIC_WS_URL
      : "";
  if (configured) return configured.replace(/\/$/, "");
  return getApiBaseUrl().replace(/^http/, "ws");
}

async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`${getApiBaseUrl()}${path}`, {
    ...options,
    headers,
  });
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const errBody = await res.json();
      detail = errBody.detail || detail;
    } catch {
      // ignore non-json error
    }
    throw new Error(detail);
  }
  return (await res.json()) as T;
}

export const trionApi = {
  health: () =>
    apiFetch<{
      status: string;
      ai_provider: string;
      ai_is_mock: boolean;
      voice_provider: string;
      voice_is_mock: boolean;
    }>("/health"),

  register: (payload: {
    email: string;
    password: string;
    display_name: string;
    language: LanguageCode;
  }) =>
    apiFetch<{ access_token: string; refresh_token: string; is_admin: boolean }>(
      "/api/v1/auth/register",
      { method: "POST", body: JSON.stringify(payload) }
    ),

  login: (payload: { email: string; password: string }) =>
    apiFetch<{ access_token: string; refresh_token: string; is_admin: boolean }>(
      "/api/v1/auth/login",
      { method: "POST", body: JSON.stringify(payload) }
    ),

  me: (token: string) => apiFetch<UserSessionData>("/api/v1/users/me", {}, token),

  updatePreferences: (token: string, payload: Partial<UserSessionData["preferences"]>) =>
    apiFetch<UserSessionData["preferences"]>(
      "/api/v1/users/me/preferences",
      { method: "PATCH", body: JSON.stringify(payload) },
      token
    ),

  deleteAccount: (token: string) =>
    apiFetch<{ deleted: boolean }>("/api/v1/users/me", { method: "DELETE" }, token),

  listCharacters: (token: string) =>
    apiFetch<CharacterProfile[]>("/api/v1/characters", {}, token),

  nameCharacters: (token: string, male_name: string, female_name: string) =>
    apiFetch<CharacterProfile[]>(
      "/api/v1/characters/name",
      { method: "POST", body: JSON.stringify({ male_name, female_name }) },
      token
    ),

  updateAppearance: (
    token: string,
    characterId: string,
    payload: Partial<CharacterProfile["appearance"]>
  ) =>
    apiFetch<CharacterProfile>(
      `/api/v1/characters/${characterId}/appearance`,
      { method: "PATCH", body: JSON.stringify(payload) },
      token
    ),

  updatePersonality: (
    token: string,
    characterId: string,
    payload: Partial<CharacterProfile["personality"]>
  ) =>
    apiFetch<CharacterProfile>(
      `/api/v1/characters/${characterId}/personality`,
      { method: "PATCH", body: JSON.stringify(payload) },
      token
    ),

  updateVoice: (
    token: string,
    characterId: string,
    payload: Partial<CharacterProfile["voice"]>
  ) =>
    apiFetch<CharacterProfile>(
      `/api/v1/characters/${characterId}/voice`,
      { method: "PATCH", body: JSON.stringify(payload) },
      token
    ),

  listOutfits: (token: string) =>
    apiFetch<OutfitOption[]>("/api/v1/characters/catalog/outfits", {}, token),

  listScenes: (token: string) =>
    apiFetch<EnvironmentScene[]>("/api/v1/scenes", {}, token),

  listConversations: (token: string) =>
    apiFetch<
      Array<{
        id: string;
        title: string;
        mode: ConversationMode;
        language: LanguageCode;
        updated_at: string;
      }>
    >("/api/v1/chat/conversations", {}, token),

  getConversationMessages: (token: string, conversationId: string) =>
    apiFetch<
      Array<{
        id: string;
        sender_type: "user" | "character" | "system";
        character_id: string | null;
        speaker_name: string;
        content: string;
        emotion: string;
        animation_cue: string;
        created_at: string;
      }>
    >(`/api/v1/chat/conversations/${conversationId}/messages`, {}, token),

  sendChatTurn: (
    token: string,
    payload: {
      conversation_id?: string | null;
      content: string;
      mode: ConversationMode;
      target_character_id?: string | null;
    }
  ) =>
    apiFetch<{
      conversation_id: string;
      mode: ConversationMode;
      private_mode_triggered: boolean;
      private_target_character_id: string | null;
      private_mode_ended: boolean;
      turns: Array<{
        message_id: string;
        character_id: string;
        speaker_name: string;
        gender: "male" | "female";
        content: string;
        emotion: string;
        facial_expression?: string;
        body_action?: string;
        gaze_target?: string;
        duration_ms?: number;
        locomotion_goal?: string;
        animation_cue: string;
        partner_reaction_cue: string;
        delay_ms: number;
        visemes: Array<{ t_ms: number; viseme: string; weight: number }>;
        ai_provider: string;
        is_mock: boolean;
      }>;
    }>("/api/v1/chat/turn", { method: "POST", body: JSON.stringify(payload) }, token),

  startPrivate: (token: string, allowed_character_id: string, save_history = false) =>
    apiFetch<{
      private_conversation_id: string;
      allowed_character_id: string;
      excluded_character_id: string;
      isolation_verified: boolean;
    }>(
      "/api/v1/private/start",
      { method: "POST", body: JSON.stringify({ allowed_character_id, save_history }) },
      token
    ),

  sendPrivateMessage: (
    token: string,
    private_conversation_id: string,
    content: string
  ) =>
    apiFetch<{
      private_mode_ended: boolean;
      excluded_character_id: string;
      turn: {
        message_id: string;
        character_id: string;
        speaker_name: string;
        gender: "male" | "female";
        content: string;
        emotion: string;
        animation_cue: string;
        visemes: Array<{ t_ms: number; viseme: string; weight: number }>;
        ai_provider: string;
        is_mock: boolean;
      } | null;
    }>(
      "/api/v1/private/message",
      { method: "POST", body: JSON.stringify({ private_conversation_id, content }) },
      token
    ),

  endPrivate: (
    token: string,
    private_conversation_id: string,
    delete_history = true
  ) =>
    apiFetch<{ ended: boolean; history_deleted: boolean }>(
      "/api/v1/private/end",
      {
        method: "POST",
        body: JSON.stringify({ private_conversation_id, delete_history }),
      },
      token
    ),

  listMemories: (token: string) =>
    apiFetch<MemoryItem[]>("/api/v1/memories", {}, token),

  createMemory: (
    token: string,
    payload: { category: MemoryItem["category"]; content: string }
  ) =>
    apiFetch<MemoryItem>(
      "/api/v1/memories",
      { method: "POST", body: JSON.stringify({ ...payload, user_consented: true }) },
      token
    ),

  updateMemory: (
    token: string,
    memoryId: string,
    payload: Partial<Pick<MemoryItem, "category" | "content" | "is_active">>
  ) =>
    apiFetch<MemoryItem>(
      `/api/v1/memories/${memoryId}`,
      { method: "PATCH", body: JSON.stringify(payload) },
      token
    ),

  deleteMemory: (token: string, memoryId: string) =>
    apiFetch<{ deleted: boolean }>(`/api/v1/memories/${memoryId}`, { method: "DELETE" }, token),

  synthesizeTTS: (
    token: string,
    payload: { character_id: string; text: string; language: LanguageCode }
  ) =>
    apiFetch<{
      provider: string;
      voice_id?: string;
      is_mock: boolean;
      speech_rate: number;
      pitch: number;
      audio_base64: string | null;
      mime_type: string | null;
      visemes: Array<{ t_ms: number; viseme: string; weight: number }>;
    }>("/api/v1/voice/tts", { method: "POST", body: JSON.stringify(payload) }, token),

  previewVoice: (
    token: string,
    payload: {
      voice_id: string;
      gender: "male" | "female";
      language: LanguageCode;
      text: string;
      speech_rate: number;
      pitch: number;
    }
  ) =>
    apiFetch<{
      provider: string;
      voice_id: string;
      is_mock: boolean;
      audio_base64: string | null;
      mime_type: string | null;
    }>("/api/v1/voice/preview", { method: "POST", body: JSON.stringify(payload) }, token),

  adminOverview: (token: string) =>
    apiFetch<{
      system: {
        api_status: string;
        ai_provider: string;
        ai_is_mock: boolean;
        voice_provider: string;
        voice_is_mock: boolean;
        supported_languages: string[];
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
    }>("/api/v1/admin/overview", {}, token),

  adminUsers: (token: string) =>
    apiFetch<
      Array<{
        id: string;
        email: string;
        display_name: string;
        language: string;
        is_active: boolean;
        is_email_verified: boolean;
      }>
    >("/api/v1/admin/users", {}, token),

  adminToggleUser: (token: string, userId: string, is_active: boolean) =>
    apiFetch<{ user_id: string; is_active: boolean }>(
      `/api/v1/admin/users/${userId}/status`,
      { method: "PATCH", body: JSON.stringify({ is_active }) },
      token
    ),

  adminAuditLogs: (token: string) =>
    apiFetch<
      Array<{
        id: string;
        event_type: string;
        severity: string;
        created_at: string;
      }>
    >("/api/v1/admin/audit-logs", {}, token),
};

export const FALLBACK_SCENES: EnvironmentScene[] = [
  {
    id: "sc-1",
    code: "spring_morning",
    season: "spring",
    time_of_day: "morning",
    title_uz: "Bahor — Tong",
    title_ru: "Весна — Утро",
    title_en: "Spring — Morning",
    sky_top_hex: "#253459",
    sky_bottom_hex: "#A9C4E4",
    ambient_light_hex: "#FFE7D4",
    particle_type: "blossom_petals",
    ambience_audio_key: "spring_birds_breeze",
    is_premium: false,
  },
  {
    id: "sc-2",
    code: "spring_night",
    season: "spring",
    time_of_day: "night",
    title_uz: "Bahor — Tun",
    title_ru: "Весна — Ночь",
    title_en: "Spring — Night",
    sky_top_hex: "#0B0F1D",
    sky_bottom_hex: "#1F2947",
    ambient_light_hex: "#B9C0CE",
    particle_type: "fireflies",
    ambience_audio_key: "spring_night_crickets",
    is_premium: false,
  },
  {
    id: "sc-3",
    code: "summer_morning",
    season: "summer",
    time_of_day: "morning",
    title_uz: "Yoz — Tong",
    title_ru: "Лето — Утро",
    title_en: "Summer — Morning",
    sky_top_hex: "#1E3A5F",
    sky_bottom_hex: "#7FC8F8",
    ambient_light_hex: "#FFF2CC",
    particle_type: "sun_motes",
    ambience_audio_key: "summer_warm_meadow",
    is_premium: false,
  },
  {
    id: "sc-4",
    code: "summer_night",
    season: "summer",
    time_of_day: "night",
    title_uz: "Yoz — Tun",
    title_ru: "Лето — Ночь",
    title_en: "Summer — Night",
    sky_top_hex: "#090D18",
    sky_bottom_hex: "#1B243E",
    ambient_light_hex: "#9CB4E0",
    particle_type: "starlight",
    ambience_audio_key: "summer_night_breeze",
    is_premium: false,
  },
  {
    id: "sc-5",
    code: "autumn_morning",
    season: "autumn",
    time_of_day: "morning",
    title_uz: "Kuz — Tong",
    title_ru: "Осень — Утро",
    title_en: "Autumn — Morning",
    sky_top_hex: "#2A2B45",
    sky_bottom_hex: "#D29B74",
    ambient_light_hex: "#FFD2A6",
    particle_type: "autumn_leaves",
    ambience_audio_key: "autumn_crisp_wind",
    is_premium: false,
  },
  {
    id: "sc-6",
    code: "autumn_night",
    season: "autumn",
    time_of_day: "night",
    title_uz: "Kuz — Tun",
    title_ru: "Осень — Ночь",
    title_en: "Autumn — Night",
    sky_top_hex: "#0F111E",
    sky_bottom_hex: "#2D2740",
    ambient_light_hex: "#B7A3C9",
    particle_type: "mist_embers",
    ambience_audio_key: "autumn_night_rain",
    is_premium: false,
  },
  {
    id: "sc-7",
    code: "winter_morning",
    season: "winter",
    time_of_day: "morning",
    title_uz: "Qish — Tong",
    title_ru: "Зима — Утро",
    title_en: "Winter — Morning",
    sky_top_hex: "#1C2742",
    sky_bottom_hex: "#C8D6E8",
    ambient_light_hex: "#E3EEFF",
    particle_type: "snowfall",
    ambience_audio_key: "winter_soft_wind",
    is_premium: false,
  },
  {
    id: "sc-8",
    code: "winter_night",
    season: "winter",
    time_of_day: "night",
    title_uz: "Qish — Tun",
    title_ru: "Зима — Ночь",
    title_en: "Winter — Night",
    sky_top_hex: "#070B14",
    sky_bottom_hex: "#1A2642",
    ambient_light_hex: "#9CC4FF",
    particle_type: "aurora_snow",
    ambience_audio_key: "winter_silent_night",
    is_premium: true,
  },
];

export const FALLBACK_OUTFITS: OutfitOption[] = [
  {
    code: "navy_tailored",
    name: "TRION Studio Blazer",
    gender_target: "male",
    season_tag: "all",
    primary_color: "#252C40",
    secondary_color: "#B9C0CE",
    accessory_tag: "silver_watch",
    is_premium: false,
  },
  {
    code: "spring_casual_male",
    name: "Bahor — Beige Overshirt & Denim",
    gender_target: "male",
    season_tag: "spring",
    primary_color: "#D2C4AE",
    secondary_color: "#F4F5F7",
    accessory_tag: "minimal_watch",
    is_premium: false,
  },
  {
    code: "summer_breeze_male",
    name: "Yoz — Crisp White Shirt",
    gender_target: "male",
    season_tag: "summer",
    primary_color: "#F4F5F7",
    secondary_color: "#D6C7B2",
    accessory_tag: "sunglasses",
    is_premium: false,
  },
  {
    code: "silver_knit_male",
    name: "Kuz — Espresso Jacket & Knit",
    gender_target: "male",
    season_tag: "autumn",
    primary_color: "#3B312B",
    secondary_color: "#B9C0CE",
    accessory_tag: "minimal_glasses",
    is_premium: false,
  },
  {
    code: "winter_parka_male",
    name: "Qish — Obsidian Winter Puffer",
    gender_target: "male",
    season_tag: "winter",
    primary_color: "#1A2236",
    secondary_color: "#D4DCE8",
    accessory_tag: "wool_scarf",
    is_premium: false,
  },
  {
    code: "pearl_jacket_female",
    name: "TRION Pearl Studio Jacket",
    gender_target: "female",
    season_tag: "all",
    primary_color: "#2E3752",
    secondary_color: "#F4F5F7",
    accessory_tag: "silver_earrings",
    is_premium: false,
  },
  {
    code: "spring_cardigan_female",
    name: "Bahor — Ivory Silk & Pleated Skirt",
    gender_target: "female",
    season_tag: "spring",
    primary_color: "#EDE8DF",
    secondary_color: "#F4F5F7",
    accessory_tag: "pearl_pendant",
    is_premium: false,
  },
  {
    code: "summer_denim_female",
    name: "Yoz — White Ribbed Top & Denim",
    gender_target: "female",
    season_tag: "summer",
    primary_color: "#F4F5F7",
    secondary_color: "#89A7C7",
    accessory_tag: "silver_earrings",
    is_premium: false,
  },
  {
    code: "autumn_taupe_female",
    name: "Kuz — Warm Taupe Knit & Skirt",
    gender_target: "female",
    season_tag: "autumn",
    primary_color: "#7B6658",
    secondary_color: "#1F2433",
    accessory_tag: "gold_hoops",
    is_premium: false,
  },
  {
    code: "winter_trench_female",
    name: "Qish — Ivory Winter Puffer",
    gender_target: "female",
    season_tag: "winter",
    primary_color: "#F2EFE9",
    secondary_color: "#232B42",
    accessory_tag: "cashmere_scarf",
    is_premium: false,
  },
];

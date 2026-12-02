from datetime import datetime
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator

LanguageCode = Literal["uz", "ru", "en"]
ThemeMode = Literal["dark", "light"]
ConversationMode = Literal["friends", "private", "learning", "fun", "deep_talk", "free"]
MemoryCategory = Literal["name", "interest", "hobby", "fact", "preference", "summary"]


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    display_name: str = Field(min_length=2, max_length=80)
    language: LanguageCode = "uz"


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    is_admin: bool = False


class RefreshRequest(BaseModel):
    refresh_token: str


class VerifyEmailRequest(BaseModel):
    token: str = Field(min_length=8, max_length=128)


class PasswordResetRequest(BaseModel):
    email: EmailStr


class PasswordResetConfirmRequest(BaseModel):
    token: str = Field(min_length=8, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class UserProfileUpdate(BaseModel):
    display_name: Optional[str] = Field(default=None, min_length=2, max_length=80)
    bio: Optional[str] = Field(default=None, max_length=300)
    timezone: Optional[str] = Field(default=None, max_length=64)


class UserPreferenceUpdate(BaseModel):
    language: Optional[LanguageCode] = None
    theme: Optional[ThemeMode] = None
    memory_enabled: Optional[bool] = None
    auto_save_memory: Optional[bool] = None
    low_power_3d: Optional[bool] = None
    voice_autoplay: Optional[bool] = None
    active_scene_code: Optional[str] = Field(default=None, max_length=64)
    auto_season_time: Optional[bool] = None


class CharacterNamingRequest(BaseModel):
    male_name: str = Field(min_length=2, max_length=32)
    female_name: str = Field(min_length=2, max_length=32)

    @field_validator("male_name", "female_name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        cleaned = " ".join(v.strip().split())
        if len(cleaned) < 2:
            raise ValueError("Name must be at least 2 non-space characters")
        return cleaned

    @model_validator(mode="after")
    def ensure_distinct_names(self) -> "CharacterNamingRequest":
        if self.male_name.casefold() == self.female_name.casefold():
            raise ValueError("The two companions must have distinct names")
        return self


class CharacterPersonalityUpdate(BaseModel):
    warmth: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    humor: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    logic: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    curiosity: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    assertiveness: Optional[float] = Field(default=None, ge=0.0, le=1.0)


class CharacterVoiceUpdate(BaseModel):
    provider: Optional[str] = Field(default=None, max_length=32)
    voice_id: Optional[str] = Field(default=None, min_length=2, max_length=64)
    speech_rate: Optional[float] = Field(default=None, ge=0.8, le=1.2)
    pitch: Optional[float] = Field(default=None, ge=0.8, le=1.2)
    pause_ms: Optional[int] = Field(default=None, ge=0, le=1000)


class CharacterAppearanceUpdate(BaseModel):
    outfit_code: Optional[str] = Field(default=None, max_length=64)
    primary_color: Optional[str] = Field(default=None, pattern=r"^#[0-9A-Fa-f]{6}$")
    accent_color: Optional[str] = Field(default=None, pattern=r"^#[0-9A-Fa-f]{6}$")
    hairstyle: Optional[str] = Field(default=None, max_length=64)
    accessory: Optional[str] = Field(default=None, max_length=64)


class ChatMessageRequest(BaseModel):
    conversation_id: Optional[str] = None
    content: str = Field(min_length=1, max_length=2000)
    mode: ConversationMode = "friends"
    target_character_id: Optional[str] = None


class PrivateStartRequest(BaseModel):
    allowed_character_id: str
    save_history: bool = False


class PrivateMessageRequest(BaseModel):
    private_conversation_id: str
    content: str = Field(min_length=1, max_length=2000)


class PrivateEndRequest(BaseModel):
    private_conversation_id: str
    delete_history: bool = False


class MemoryCreateRequest(BaseModel):
    category: MemoryCategory = "preference"
    content: str = Field(min_length=2, max_length=500)
    source_scope: Literal["shared", "private_consented"] = "shared"
    user_consented: bool = True


class MemoryUpdateRequest(BaseModel):
    category: Optional[MemoryCategory] = None
    content: Optional[str] = Field(default=None, min_length=2, max_length=500)
    is_active: Optional[bool] = None


class TTSRequest(BaseModel):
    character_id: str
    text: str = Field(min_length=1, max_length=1500)
    language: LanguageCode = "uz"


class TTSPreviewRequest(BaseModel):
    voice_id: str = Field(min_length=2, max_length=64)
    gender: Literal["male", "female"] = "male"
    language: LanguageCode = "uz"
    text: str = Field(min_length=1, max_length=300)
    speech_rate: float = Field(default=1.0, ge=0.8, le=1.2)
    pitch: float = Field(default=1.0, ge=0.8, le=1.2)


class AdminUserStatusUpdate(BaseModel):
    is_active: bool


class AdminSceneToggle(BaseModel):
    is_enabled: bool


class AdminAnimationToggle(BaseModel):
    is_enabled: bool


class CharacterOut(BaseModel):
    id: str
    slot: int
    gender: str
    custom_name: Optional[str]
    is_named: bool
    model_asset_url: str
    personality: Dict[str, Any]
    voice: Dict[str, Any]
    appearance: Dict[str, Any]


class CompanionTurnOut(BaseModel):
    message_id: str
    character_id: str
    speaker_name: str
    gender: str
    content: str
    emotion: str
    facial_expression: str = "soft_smile"
    body_action: str = "breathe_calm"
    gaze_target: str = "user"
    duration_ms: int = 2200
    locomotion_goal: str = "keep"
    animation_cue: str
    partner_reaction_cue: str
    delay_ms: int
    visemes: List[Dict[str, Any]]
    ai_provider: str
    is_mock: bool


class ChatTurnResponse(BaseModel):
    conversation_id: str
    mode: str
    private_mode_triggered: bool = False
    private_target_character_id: Optional[str] = None
    private_mode_ended: bool = False
    turns: List[CompanionTurnOut]
    detected_language: Optional[str] = None
    created_at: datetime

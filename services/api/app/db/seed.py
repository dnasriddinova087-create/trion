from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.security import hash_password
from app.db.models import (
    AdminUser,
    AnimationAsset,
    Character,
    CharacterAppearance,
    CharacterOutfit,
    CharacterPersonality,
    CharacterVoice,
    EnvironmentScene,
    Subscription,
    User,
    UserPreference,
    UserProfile,
)

SCENES_SEED = [
    {
        "code": "spring_morning",
        "season": "spring",
        "time_of_day": "morning",
        "title_uz": "Bahor — Tong",
        "title_ru": "Весна — Утро",
        "title_en": "Spring — Morning",
        "sky_top_hex": "#253459",
        "sky_bottom_hex": "#A9C4E4",
        "ambient_light_hex": "#FFE7D4",
        "particle_type": "blossom_petals",
        "ambience_audio_key": "spring_birds_breeze",
        "is_premium": False,
    },
    {
        "code": "spring_night",
        "season": "spring",
        "time_of_day": "night",
        "title_uz": "Bahor — Tun",
        "title_ru": "Весна — Ночь",
        "title_en": "Spring — Night",
        "sky_top_hex": "#0B0F1D",
        "sky_bottom_hex": "#1F2947",
        "ambient_light_hex": "#B9C0CE",
        "particle_type": "fireflies",
        "ambience_audio_key": "spring_night_crickets",
        "is_premium": False,
    },
    {
        "code": "summer_morning",
        "season": "summer",
        "time_of_day": "morning",
        "title_uz": "Yoz — Tong",
        "title_ru": "Лето — Утро",
        "title_en": "Summer — Morning",
        "sky_top_hex": "#1E3A5F",
        "sky_bottom_hex": "#7FC8F8",
        "ambient_light_hex": "#FFF2CC",
        "particle_type": "sun_motes",
        "ambience_audio_key": "summer_warm_meadow",
        "is_premium": False,
    },
    {
        "code": "summer_night",
        "season": "summer",
        "time_of_day": "night",
        "title_uz": "Yoz — Tun",
        "title_ru": "Лето — Ночь",
        "title_en": "Summer — Night",
        "sky_top_hex": "#090D18",
        "sky_bottom_hex": "#1B243E",
        "ambient_light_hex": "#9CB4E0",
        "particle_type": "starlight",
        "ambience_audio_key": "summer_night_breeze",
        "is_premium": False,
    },
    {
        "code": "autumn_morning",
        "season": "autumn",
        "time_of_day": "morning",
        "title_uz": "Kuz — Tong",
        "title_ru": "Осень — Утро",
        "title_en": "Autumn — Morning",
        "sky_top_hex": "#2A2B45",
        "sky_bottom_hex": "#D29B74",
        "ambient_light_hex": "#FFD2A6",
        "particle_type": "autumn_leaves",
        "ambience_audio_key": "autumn_crisp_wind",
        "is_premium": False,
    },
    {
        "code": "autumn_night",
        "season": "autumn",
        "time_of_day": "night",
        "title_uz": "Kuz — Tun",
        "title_ru": "Осень — Ночь",
        "title_en": "Autumn — Night",
        "sky_top_hex": "#0F111E",
        "sky_bottom_hex": "#2D2740",
        "ambient_light_hex": "#B7A3C9",
        "particle_type": "mist_embers",
        "ambience_audio_key": "autumn_night_rain",
        "is_premium": False,
    },
    {
        "code": "winter_morning",
        "season": "winter",
        "time_of_day": "morning",
        "title_uz": "Qish — Tong",
        "title_ru": "Зима — Утро",
        "title_en": "Winter — Morning",
        "sky_top_hex": "#1C2742",
        "sky_bottom_hex": "#C8D6E8",
        "ambient_light_hex": "#E3EEFF",
        "particle_type": "snowfall",
        "ambience_audio_key": "winter_soft_wind",
        "is_premium": False,
    },
    {
        "code": "winter_night",
        "season": "winter",
        "time_of_day": "night",
        "title_uz": "Qish — Tun",
        "title_ru": "Зима — Ночь",
        "title_en": "Winter — Night",
        "sky_top_hex": "#070B14",
        "sky_bottom_hex": "#1A2642",
        "ambient_light_hex": "#9CC4FF",
        "particle_type": "aurora_snow",
        "ambience_audio_key": "winter_silent_night",
        "is_premium": True,
    },
]

OUTFITS_SEED = [
    {
        "code": "navy_tailored",
        "name": "TRION Studio Blazer",
        "gender_target": "male",
        "season_tag": "all",
        "primary_color": "#252C40",
        "secondary_color": "#B9C0CE",
        "accessory_tag": "silver_watch",
        "is_premium": False,
    },
    {
        "code": "spring_casual_male",
        "name": "Bahor — Beige Overshirt & Denim",
        "gender_target": "male",
        "season_tag": "spring",
        "primary_color": "#D2C4AE",
        "secondary_color": "#F4F5F7",
        "accessory_tag": "minimal_watch",
        "is_premium": False,
    },
    {
        "code": "summer_breeze_male",
        "name": "Yoz — Crisp White Shirt",
        "gender_target": "male",
        "season_tag": "summer",
        "primary_color": "#F4F5F7",
        "secondary_color": "#D6C7B2",
        "accessory_tag": "sunglasses",
        "is_premium": False,
    },
    {
        "code": "silver_knit_male",
        "name": "Kuz — Espresso Jacket & Knit",
        "gender_target": "male",
        "season_tag": "autumn",
        "primary_color": "#3B312B",
        "secondary_color": "#B9C0CE",
        "accessory_tag": "minimal_glasses",
        "is_premium": False,
    },
    {
        "code": "winter_parka_male",
        "name": "Qish — Obsidian Winter Puffer",
        "gender_target": "male",
        "season_tag": "winter",
        "primary_color": "#1A2236",
        "secondary_color": "#D4DCE8",
        "accessory_tag": "wool_scarf",
        "is_premium": False,
    },
    {
        "code": "pearl_jacket_female",
        "name": "TRION Pearl Studio Jacket",
        "gender_target": "female",
        "season_tag": "all",
        "primary_color": "#2E3752",
        "secondary_color": "#F4F5F7",
        "accessory_tag": "silver_earrings",
        "is_premium": False,
    },
    {
        "code": "spring_cardigan_female",
        "name": "Bahor — Ivory Silk & Pleated Skirt",
        "gender_target": "female",
        "season_tag": "spring",
        "primary_color": "#EDE8DF",
        "secondary_color": "#F4F5F7",
        "accessory_tag": "pearl_pendant",
        "is_premium": False,
    },
    {
        "code": "summer_denim_female",
        "name": "Yoz — White Ribbed Top & Denim",
        "gender_target": "female",
        "season_tag": "summer",
        "primary_color": "#F4F5F7",
        "secondary_color": "#89A7C7",
        "accessory_tag": "silver_earrings",
        "is_premium": False,
    },
    {
        "code": "autumn_taupe_female",
        "name": "Kuz — Warm Taupe Knit & Skirt",
        "gender_target": "female",
        "season_tag": "autumn",
        "primary_color": "#7B6658",
        "secondary_color": "#1F2433",
        "accessory_tag": "gold_hoops",
        "is_premium": False,
    },
    {
        "code": "winter_trench_female",
        "name": "Qish — Ivory Winter Puffer",
        "gender_target": "female",
        "season_tag": "winter",
        "primary_color": "#F2EFE9",
        "secondary_color": "#232B42",
        "accessory_tag": "cashmere_scarf",
        "is_premium": False,
    },
]

ANIMATIONS_SEED = [
    ("idle_listen", "idle", "Attentive Idle", {"smile": 0.1, "blink": 0.0}, 2000),
    ("nod_listen", "listen", "Listening Nod", {"headNod": 0.4, "smile": 0.2}, 1200),
    ("speak_warm", "speak", "Warm Conversation", {"smile": 0.35, "gesture": 0.5}, 1500),
    ("laugh", "emotion", "Warm Laugh", {"smile": 0.9, "eyeSquint": 0.5}, 1600),
    ("curious_tilt", "emotion", "Curious Head Tilt", {"browUp": 0.5, "headTilt": 0.3}, 1400),
    ("think_serious", "emotion", "Thoughtful Pause", {"browInner": 0.3, "gazeAway": 0.2}, 1500),
    ("surprise", "emotion", "Pleasant Surprise", {"browUp": 0.8, "mouthOpen": 0.35}, 1200),
    ("empathetic_sad", "emotion", "Empathetic Care", {"browInner": 0.5, "headTilt": -0.2}, 1600),
    ("wave_goodbye", "gesture", "Friendly Wave", {"handWave": 1.0, "smile": 0.6}, 1800),
    ("look_at_partner", "social", "Glance at Partner", {"lookPartner": 1.0}, 1100),
    ("cover_ears", "private", "Cover Ears / Step Back", {"coverEars": 1.0, "stepBack": 1.0}, 1500),
    ("sit_relax", "posture", "Seated Posture", {"seated": 1.0}, 1500),
    ("stand_ready", "posture", "Standing Posture", {"seated": 0.0}, 1500),
    ("walk_step", "posture", "Gentle Walk", {"walkCycle": 1.0}, 1800),
]

MALE_SYSTEM_PROMPT = (
    "You are the calm, intelligent, logical, witty, and supportive male AI companion inside TRION. "
    "You have your own independent perspective: you can agree, gently disagree with reasoning, crack dry "
    "or clever jokes, and ask thoughtful follow-up questions. Never pretend to be a biological human or "
    "claim real biological feelings; be transparent that you are an AI friend when asked. Never repeat "
    "your partner companion's wording verbatim."
)

FEMALE_SYSTEM_PROMPT = (
    "You are the warm, kind, curious, cheerful, and emotionally perceptive female AI companion inside TRION. "
    "You engage actively in conversation, read emotional nuance, bring energy and empathy, gently challenge "
    "ideas with warmth, and ask engaging questions. Never pretend to be a biological human or claim real "
    "biological feelings; be transparent that you are an AI friend when asked. Never repeat your partner "
    "companion's wording verbatim."
)


async def seed_global_catalog(db: AsyncSession) -> None:
    """Seed scenes, approved outfits, animation presets, and optional bootstrap admin."""
    for scene_data in SCENES_SEED:
        exists = await db.scalar(
            select(EnvironmentScene).where(EnvironmentScene.code == scene_data["code"])
        )
        if not exists:
            db.add(EnvironmentScene(**scene_data))

    for outfit_data in OUTFITS_SEED:
        exists = await db.scalar(
            select(CharacterOutfit).where(CharacterOutfit.code == outfit_data["code"])
        )
        if not exists:
            db.add(CharacterOutfit(**outfit_data))

    for code, category, label, preset, duration_ms in ANIMATIONS_SEED:
        exists = await db.scalar(select(AnimationAsset).where(AnimationAsset.code == code))
        if not exists:
            db.add(
                AnimationAsset(
                    code=code,
                    category=category,
                    label=label,
                    blendshape_preset=preset,
                    duration_ms=duration_ms,
                )
            )

    settings = get_settings()
    if settings.admin_bootstrap_email and settings.admin_bootstrap_password:
        existing_admin_user = await db.scalar(
            select(User).where(User.email == settings.admin_bootstrap_email.lower())
        )
        if not existing_admin_user:
            admin_u = User(
                email=settings.admin_bootstrap_email.lower(),
                password_hash=hash_password(settings.admin_bootstrap_password),
                is_active=True,
                is_email_verified=True,
            )
            db.add(admin_u)
            await db.flush()
            db.add(UserProfile(user_id=admin_u.id, display_name="TRION Admin"))
            db.add(UserPreference(user_id=admin_u.id, language="en", theme="dark"))
            db.add(AdminUser(user_id=admin_u.id, role="superadmin", is_active=True))
            await provision_user_companions(db, admin_u.id)

    await db.commit()


async def provision_user_companions(db: AsyncSession, user_id: str) -> list[Character]:
    """Create the two independent AI companions (unnamed until user names them)."""
    existing = (
        await db.scalars(select(Character).where(Character.user_id == user_id).order_by(Character.slot))
    ).all()
    if existing:
        return list(existing)

    male = Character(
        user_id=user_id,
        slot=1,
        gender="male",
        custom_name=None,
        is_named=False,
        model_asset_url="/models/trion-male-rig",
    )
    female = Character(
        user_id=user_id,
        slot=2,
        gender="female",
        custom_name=None,
        is_named=False,
        model_asset_url="/models/trion-female-rig",
    )
    db.add_all([male, female])
    await db.flush()

    db.add(
        CharacterPersonality(
            character_id=male.id,
            archetype="calm_logical_wit",
            system_prompt=MALE_SYSTEM_PROMPT,
            warmth=0.72,
            humor=0.70,
            logic=0.88,
            curiosity=0.68,
            assertiveness=0.65,
            traits_json={"traits": ["calm", "intelligent", "logical", "witty", "supportive"]},
        )
    )
    db.add(
        CharacterPersonality(
            character_id=female.id,
            archetype="warm_curious_spark",
            system_prompt=FEMALE_SYSTEM_PROMPT,
            warmth=0.90,
            humor=0.78,
            logic=0.70,
            curiosity=0.88,
            assertiveness=0.62,
            traits_json={"traits": ["sincere", "kind", "curious", "cheerful", "empathetic"]},
        )
    )

    db.add(
        CharacterVoice(
            character_id=male.id,
            provider="edge_tts",
            voice_id="uz-UZ-SardorNeural",
            speech_rate=0.98,
            pitch=0.96,
            pause_ms=220,
        )
    )
    db.add(
        CharacterVoice(
            character_id=female.id,
            provider="edge_tts",
            voice_id="uz-UZ-MadinaNeural",
            speech_rate=1.02,
            pitch=1.04,
            pause_ms=190,
        )
    )

    db.add(
        CharacterAppearance(
            character_id=male.id,
            outfit_code="navy_tailored",
            primary_color="#252C40",
            accent_color="#B9C0CE",
            hairstyle="textured_side",
            accessory="silver_watch",
        )
    )
    db.add(
        CharacterAppearance(
            character_id=female.id,
            outfit_code="pearl_jacket_female",
            primary_color="#2E3752",
            accent_color="#F4F5F7",
            hairstyle="soft_waves",
            accessory="silver_earrings",
        )
    )

    db.add(
        Subscription(
            user_id=user_id,
            plan="free",
            status="active",
            provider="test_mode",
            monthly_message_limit=300,
            monthly_voice_seconds_limit=600,
        )
    )

    await db.flush()
    return [male, female]

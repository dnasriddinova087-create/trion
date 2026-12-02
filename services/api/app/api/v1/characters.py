from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_current_user
from app.db.models import (
    AnimationAsset,
    Character,
    CharacterOutfit,
    User,
    UserMemory,
)
from app.db.seed import provision_user_companions
from app.db.session import get_db
from app.schemas.all import (
    CharacterAppearanceUpdate,
    CharacterNamingRequest,
    CharacterOut,
    CharacterPersonalityUpdate,
    CharacterVoiceUpdate,
)

router = APIRouter(prefix="/characters", tags=["characters"])


def _serialize_character(c: Character) -> CharacterOut:
    return CharacterOut(
        id=c.id,
        slot=c.slot,
        gender=c.gender,
        custom_name=c.custom_name,
        is_named=c.is_named,
        model_asset_url=c.model_asset_url,
        personality={
            "archetype": c.personality.archetype if c.personality else "companion",
            "warmth": c.personality.warmth if c.personality else 0.75,
            "humor": c.personality.humor if c.personality else 0.70,
            "logic": c.personality.logic if c.personality else 0.75,
            "curiosity": c.personality.curiosity if c.personality else 0.75,
            "assertiveness": c.personality.assertiveness if c.personality else 0.60,
            "traits": (c.personality.traits_json or {}).get("traits", []) if c.personality else [],
        },
        voice={
            "provider": c.voice.provider if c.voice else "mock",
            "voice_id": c.voice.voice_id if c.voice else ("onyx" if c.gender == "male" else "nova"),
            "speech_rate": c.voice.speech_rate if c.voice else 1.0,
            "pitch": c.voice.pitch if c.voice else 1.0,
            "pause_ms": c.voice.pause_ms if c.voice else 220,
        },
        appearance={
            "outfit_code": c.appearance.outfit_code if c.appearance else "navy_tailored",
            "primary_color": c.appearance.primary_color if c.appearance else "#252C40",
            "accent_color": c.appearance.accent_color if c.appearance else "#B9C0CE",
            "hairstyle": c.appearance.hairstyle if c.appearance else "classic",
            "accessory": c.appearance.accessory if c.appearance else None,
        },
    )


async def _load_user_characters(db: AsyncSession, user_id: str) -> List[Character]:
    stmt = (
        select(Character)
        .where(Character.user_id == user_id)
        .options(
            selectinload(Character.personality),
            selectinload(Character.voice),
            selectinload(Character.appearance),
        )
        .order_by(Character.slot)
    )
    chars = (await db.scalars(stmt)).all()
    if not chars:
        await provision_user_companions(db, user_id)
        await db.commit()
        chars = (await db.scalars(stmt)).all()
    return list(chars)


@router.get("", response_model=List[CharacterOut])
async def list_characters(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> List[CharacterOut]:
    chars = await _load_user_characters(db, user.id)
    return [_serialize_character(c) for c in chars]


@router.post("/name", response_model=List[CharacterOut])
async def name_characters(
    payload: CharacterNamingRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> List[CharacterOut]:
    chars = await _load_user_characters(db, user.id)
    male = next((c for c in chars if c.gender == "male"), None)
    female = next((c for c in chars if c.gender == "female"), None)
    if not male or not female:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Companions missing")

    male.custom_name = payload.male_name
    male.is_named = True
    female.custom_name = payload.female_name
    female.is_named = True

    # Sync companion names into user memory if not already present
    existing_mem = await db.scalar(
        select(UserMemory).where(UserMemory.user_id == user.id, UserMemory.category == "name")
    )
    mem_text = f"Companion names: {payload.male_name} (male) & {payload.female_name} (female)"
    if existing_mem:
        existing_mem.content = mem_text
    else:
        db.add(UserMemory(user_id=user.id, category="name", content=mem_text, source_scope="shared"))

    await db.commit()
    chars = await _load_user_characters(db, user.id)
    return [_serialize_character(c) for c in chars]


@router.patch("/{character_id}/personality", response_model=CharacterOut)
async def update_personality(
    character_id: str,
    payload: CharacterPersonalityUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CharacterOut:
    chars = await _load_user_characters(db, user.id)
    char = next((c for c in chars if c.id == character_id), None)
    if not char or not char.personality:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Character not found")
    for field in ["warmth", "humor", "logic", "curiosity", "assertiveness"]:
        val = getattr(payload, field)
        if val is not None:
            setattr(char.personality, field, val)
    await db.commit()
    return _serialize_character(char)


@router.patch("/{character_id}/voice", response_model=CharacterOut)
async def update_voice(
    character_id: str,
    payload: CharacterVoiceUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CharacterOut:
    chars = await _load_user_characters(db, user.id)
    char = next((c for c in chars if c.id == character_id), None)
    if not char or not char.voice:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Character not found")
    for field in ["provider", "voice_id", "speech_rate", "pitch", "pause_ms"]:
        val = getattr(payload, field)
        if val is not None:
            setattr(char.voice, field, val)
    await db.commit()
    return _serialize_character(char)


@router.patch("/{character_id}/appearance", response_model=CharacterOut)
async def update_appearance(
    character_id: str,
    payload: CharacterAppearanceUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CharacterOut:
    chars = await _load_user_characters(db, user.id)
    char = next((c for c in chars if c.id == character_id), None)
    if not char or not char.appearance:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Character not found")

    if payload.outfit_code is not None:
        outfit = await db.scalar(
            select(CharacterOutfit).where(
                CharacterOutfit.code == payload.outfit_code,
                CharacterOutfit.is_approved.is_(True),
            )
        )
        if not outfit:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Only approved outfits from the TRION catalog are permitted",
            )
        if outfit.gender_target not in {char.gender, "unisex"}:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Outfit does not match companion rig",
            )
        char.appearance.outfit_code = outfit.code
        if payload.primary_color is None:
            char.appearance.primary_color = outfit.primary_color
        if payload.accent_color is None:
            char.appearance.accent_color = outfit.secondary_color

    for field in ["primary_color", "accent_color", "hairstyle", "accessory"]:
        val = getattr(payload, field)
        if val is not None:
            setattr(char.appearance, field, val)

    await db.commit()
    return _serialize_character(char)


@router.get("/catalog/outfits")
async def list_approved_outfits(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    rows = (
        await db.scalars(
            select(CharacterOutfit).where(CharacterOutfit.is_approved.is_(True))
        )
    ).all()
    return [
        {
            "code": o.code,
            "name": o.name,
            "gender_target": o.gender_target,
            "season_tag": o.season_tag,
            "primary_color": o.primary_color,
            "secondary_color": o.secondary_color,
            "accessory_tag": o.accessory_tag,
            "is_premium": o.is_premium,
        }
        for o in rows
    ]


@router.get("/catalog/animations")
async def list_animations(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    rows = (
        await db.scalars(select(AnimationAsset).where(AnimationAsset.is_enabled.is_(True)))
    ).all()
    return [
        {
            "code": a.code,
            "category": a.category,
            "label": a.label,
            "blendshape_preset": a.blendshape_preset,
            "duration_ms": a.duration_ms,
        }
        for a in rows
    ]

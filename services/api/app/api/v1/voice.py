import base64

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_current_user
from app.ai.providers import build_viseme_timeline
from app.core.config import get_settings
from app.db.models import Character, UsageRecord, User
from app.db.session import get_db
from app.schemas.all import TTSRequest

router = APIRouter(prefix="/voice", tags=["voice"])


@router.get("/status")
async def voice_status(user: User = Depends(get_current_user)) -> dict:
    settings = get_settings()
    mode = settings.effective_voice_mode
    return {
        "voice_provider": mode,
        "is_mock": mode == "mock",
        "supports_browser_speech_fallback": True,
        "note": (
            "Browser Web Speech API + Viseme lip-sync active; configure OPENAI_API_KEY or ELEVENLABS_API_KEY for cloud neural audio."
            if mode == "mock"
            else f"Live cloud voice active via {mode}"
        ),
    }


@router.post("/tts")
async def synthesize_speech(
    payload: TTSRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    char = await db.scalar(
        select(Character)
        .where(Character.id == payload.character_id, Character.user_id == user.id)
        .options(selectinload(Character.voice))
    )
    if not char:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Character not found")

    settings = get_settings()
    mode = settings.effective_voice_mode
    speech_rate = char.voice.speech_rate if char.voice else 1.0
    pitch = char.voice.pitch if char.voice else (0.92 if char.gender == "male" else 1.08)
    visemes = build_viseme_timeline(payload.text, speech_rate=speech_rate)

    audio_b64 = None
    mime_type = None
    actual_provider = "mock"

    if mode == "openai" and settings.openai_api_key:
        try:
            voice_name = char.voice.voice_id if char.voice else ("onyx" if char.gender == "male" else "nova")
            async with httpx.AsyncClient(timeout=25.0) as client:
                resp = await client.post(
                    "https://api.openai.com/v1/audio/speech",
                    headers={"Authorization": f"Bearer {settings.openai_api_key}"},
                    json={
                        "model": "gpt-4o-mini-tts",
                        "voice": voice_name,
                        "input": payload.text,
                        "speed": speech_rate,
                    },
                )
                resp.raise_for_status()
                audio_b64 = base64.b64encode(resp.content).decode("ascii")
                mime_type = "audio/mpeg"
                actual_provider = "openai"
        except Exception:
            actual_provider = "mock"

    db.add(
        UsageRecord(
            user_id=user.id,
            resource_type="tts_chars",
            units=len(payload.text),
            estimated_cost_usd=0.0 if actual_provider == "mock" else round(len(payload.text) * 0.000015, 6),
            provider=actual_provider,
        )
    )
    await db.commit()

    return {
        "character_id": char.id,
        "gender": char.gender,
        "provider": actual_provider,
        "is_mock": actual_provider == "mock",
        "speech_rate": speech_rate,
        "pitch": pitch,
        "audio_base64": audio_b64,
        "mime_type": mime_type,
        "visemes": visemes,
    }


@router.post("/stt")
async def transcribe_audio(
    file: UploadFile = File(...),
    language: str = "uz",
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    if not file.content_type or not file.content_type.startswith("audio/"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only audio files are permitted",
        )
    audio_bytes = await file.read()
    if len(audio_bytes) > 12 * 1024 * 1024:
        raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="Audio exceeds 12MB")

    settings = get_settings()
    if settings.effective_ai_mode == "openai" and settings.openai_api_key:
        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                resp = await client.post(
                    "https://api.openai.com/v1/audio/transcriptions",
                    headers={"Authorization": f"Bearer {settings.openai_api_key}"},
                    files={"file": (file.filename or "audio.webm", audio_bytes, file.content_type)},
                    data={"model": "whisper-1", "language": language},
                )
                resp.raise_for_status()
                text = resp.json().get("text", "")
            db.add(
                UsageRecord(
                    user_id=user.id,
                    resource_type="stt_seconds",
                    units=max(1, len(audio_bytes) // 8000),
                    estimated_cost_usd=0.002,
                    provider="openai",
                )
            )
            await db.commit()
            return {"text": text, "provider": "openai", "is_mock": False}
        except Exception:
            pass

    return {
        "text": "",
        "provider": "mock",
        "is_mock": True,
        "detail": "Server STT requires OPENAI_API_KEY; browser Web Speech API microphone is active on client.",
    }

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_current_user
from app.ai.tts_engine import NEURAL_VOICE_CATALOG, synthesize_neural_speech
from app.core.config import get_settings
from app.db.models import Character, UsageRecord, User
from app.db.session import get_db
from app.schemas.all import TTSPreviewRequest, TTSRequest

router = APIRouter(prefix="/voice", tags=["voice"])


@router.get("/catalog")
async def voice_catalog(user: User = Depends(get_current_user)) -> list[dict]:
    return [
        {
            "id": v.id,
            "label": v.label,
            "gender": v.gender,
            "language": v.language,
            "provider": v.provider,
            "description": v.description,
        }
        for v in NEURAL_VOICE_CATALOG
    ]


@router.get("/status")
async def voice_status(user: User = Depends(get_current_user)) -> dict:
    settings = get_settings()
    mode = settings.effective_voice_mode
    return {
        "voice_provider": "edge_tts" if mode == "mock" else mode,
        "is_mock": False,
        "supports_neural_uzbek": True,
        "note": (
            "Native neural Uzbek TTS (uz-UZ-SardorNeural & uz-UZ-MadinaNeural) active via Edge Neural TTS."
            if mode == "mock"
            else f"Live neural voice active via {mode}"
        ),
    }


@router.post("/preview")
async def preview_voice(
    payload: TTSPreviewRequest,
    user: User = Depends(get_current_user),
) -> dict:
    res = await synthesize_neural_speech(
        text=payload.text,
        gender=payload.gender,
        language=payload.language,
        requested_voice_id=payload.voice_id,
        speech_rate=payload.speech_rate,
        pitch=payload.pitch,
    )
    return {
        "provider": res.provider,
        "voice_id": res.voice_id,
        "is_mock": res.is_mock,
        "audio_base64": res.audio_base64,
        "mime_type": res.mime_type,
        "visemes": res.visemes,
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

    speech_rate = char.voice.speech_rate if char.voice else 1.0
    pitch = char.voice.pitch if char.voice else 1.0
    voice_id = char.voice.voice_id if char.voice else None

    res = await synthesize_neural_speech(
        text=payload.text,
        gender=char.gender,
        language=payload.language,
        requested_voice_id=voice_id,
        speech_rate=speech_rate,
        pitch=pitch,
    )

    db.add(
        UsageRecord(
            user_id=user.id,
            resource_type="tts_chars",
            units=len(payload.text),
            estimated_cost_usd=0.0 if res.provider in {"mock", "edge_tts"} else round(len(payload.text) * 0.000015, 6),
            provider=res.provider,
        )
    )
    await db.commit()

    return {
        "character_id": char.id,
        "gender": char.gender,
        "provider": res.provider,
        "voice_id": res.voice_id,
        "is_mock": res.is_mock,
        "speech_rate": speech_rate,
        "pitch": pitch,
        "audio_base64": res.audio_base64,
        "mime_type": res.mime_type,
        "visemes": res.visemes,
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

import base64
from dataclasses import dataclass
import re
from typing import Dict, List, Optional

import edge_tts
import httpx

from app.core.config import get_settings


@dataclass
class VoiceCatalogItem:
    id: str
    label: str
    gender: str
    language: str
    provider: str
    description: str


NEURAL_VOICE_CATALOG: List[VoiceCatalogItem] = [
    VoiceCatalogItem(
        id="uz-UZ-SardorNeural",
        label="Sardor (O‘zbek — Erkak, Neural)",
        gender="male",
        language="uz",
        provider="edge_tts",
        description="Tabiiy o‘zbek talaffuzli, vazmin va tiniq erkak ovozi",
    ),
    VoiceCatalogItem(
        id="uz-UZ-MadinaNeural",
        label="Madina (O‘zbek — Ayol, Neural)",
        gender="female",
        language="uz",
        provider="edge_tts",
        description="Mayin, samimiy va ravon o‘zbek ayol ovozi",
    ),
    VoiceCatalogItem(
        id="ru-RU-DmitryNeural",
        label="Dmitry (Русский — Муж., Neural)",
        gender="male",
        language="ru",
        provider="edge_tts",
        description="Чистый уверенный мужской голос",
    ),
    VoiceCatalogItem(
        id="ru-RU-SvetlanaNeural",
        label="Svetlana (Русский — Жен., Neural)",
        gender="female",
        language="ru",
        provider="edge_tts",
        description="Мягкий естественный женский голос",
    ),
    VoiceCatalogItem(
        id="en-US-AndrewNeural",
        label="Andrew (English — Male, Neural)",
        gender="male",
        language="en",
        provider="edge_tts",
        description="Warm natural adult male voice",
    ),
    VoiceCatalogItem(
        id="en-US-AvaNeural",
        label="Ava (English — Female, Neural)",
        gender="female",
        language="en",
        provider="edge_tts",
        description="Expressive natural adult female voice",
    ),
]


def default_neural_voice_for(gender: str, language: str) -> str:
    if language == "ru":
        return "ru-RU-DmitryNeural" if gender == "male" else "ru-RU-SvetlanaNeural"
    if language == "en":
        return "en-US-AndrewNeural" if gender == "male" else "en-US-AvaNeural"
    return "uz-UZ-SardorNeural" if gender == "male" else "uz-UZ-MadinaNeural"


def text_to_visemes(text: str, duration_offset_ms: int = 0, speech_rate: float = 1.0) -> List[Dict]:
    words = re.findall(r"\S+", text)
    if not words:
        return []
    timeline: List[Dict] = []
    t_ms = duration_offset_ms
    step = max(65, int(105 / max(0.75, speech_rate)))
    vowel_map = {
        "a": "aa",
        "o": "oh",
        "u": "ou",
        "e": "ee",
        "i": "ih",
        "а": "aa",
        "о": "oh",
        "у": "ou",
        "е": "ee",
        "и": "ih",
    }
    for word in words[:110]:
        for ch in word.lower()[:6]:
            viseme = vowel_map.get(ch, "mm" if ch in "mbp" else "ff" if ch in "fv" else "dd")
            weight = 0.88 if viseme in {"aa", "oh", "ou"} else 0.52
            timeline.append({"t_ms": t_ms, "viseme": viseme, "weight": weight})
            t_ms += step
        timeline.append({"t_ms": t_ms, "viseme": "sil", "weight": 0.04})
        t_ms += int(step * 0.4)
    return timeline


def normalize_uzbek_for_tts(text: str) -> str:
    """Clean punctuation and Uzbek apostrophe variants so neural TTS pronounces O‘, G‘, Q, X, H cleanly."""
    cleaned = re.sub(r"\[.*?\]", "", text).strip()
    cleaned = cleaned.replace("`", "‘").replace("'", "’")
    return cleaned


@dataclass
class SynthesizedVoiceResult:
    provider: str
    voice_id: str
    is_mock: bool
    audio_base64: Optional[str]
    mime_type: Optional[str]
    visemes: List[Dict]


async def synthesize_neural_speech(
    *,
    text: str,
    gender: str,
    language: str,
    requested_voice_id: Optional[str] = None,
    speech_rate: float = 1.0,
    pitch: float = 1.0,
) -> SynthesizedVoiceResult:
    settings = get_settings()
    clean_text = normalize_uzbek_for_tts(text)
    if not clean_text:
        return SynthesizedVoiceResult("mock", "none", True, None, None, [])

    # Resolve language-appropriate neural voice ID
    valid_ids = {v.id for v in NEURAL_VOICE_CATALOG}
    voice_id = (
        requested_voice_id
        if requested_voice_id in valid_ids
        else default_neural_voice_for(gender, language)
    )

    # 1. OpenAI TTS if explicitly configured
    if settings.voice_provider.lower() == "openai" and settings.openai_api_key:
        try:
            oai_voice = "onyx" if gender == "male" else "nova"
            async with httpx.AsyncClient(timeout=25.0) as client:
                resp = await client.post(
                    "https://api.openai.com/v1/audio/speech",
                    headers={"Authorization": f"Bearer {settings.openai_api_key}"},
                    json={
                        "model": "gpt-4o-mini-tts",
                        "voice": oai_voice,
                        "input": clean_text,
                        "speed": max(0.8, min(1.2, speech_rate)),
                    },
                )
                resp.raise_for_status()
                b64 = base64.b64encode(resp.content).decode("ascii")
                return SynthesizedVoiceResult(
                    provider="openai",
                    voice_id=oai_voice,
                    is_mock=False,
                    audio_base64=b64,
                    mime_type="audio/mpeg",
                    visemes=text_to_visemes(clean_text, speech_rate=speech_rate),
                )
        except Exception:
            pass

    # 2. ElevenLabs if explicitly configured
    if settings.voice_provider.lower() == "elevenlabs" and settings.elevenlabs_api_key:
        el_voice = settings.elevenlabs_voice_male if gender == "male" else settings.elevenlabs_voice_female
        if el_voice:
            try:
                async with httpx.AsyncClient(timeout=25.0) as client:
                    resp = await client.post(
                        f"https://api.elevenlabs.io/v1/text-to-speech/{el_voice}",
                        headers={"xi-api-key": settings.elevenlabs_api_key},
                        json={
                            "text": clean_text,
                            "model_id": "eleven_multilingual_v2",
                        },
                    )
                    resp.raise_for_status()
                    b64 = base64.b64encode(resp.content).decode("ascii")
                    return SynthesizedVoiceResult(
                        provider="elevenlabs",
                        voice_id=el_voice,
                        is_mock=False,
                        audio_base64=b64,
                        mime_type="audio/mpeg",
                        visemes=text_to_visemes(clean_text, speech_rate=speech_rate),
                    )
            except Exception:
                pass

    # 3. Native Neural Edge TTS (uz-UZ-SardorNeural / uz-UZ-MadinaNeural, etc.)
    try:
        rate_pct = int(round((max(0.8, min(1.2, speech_rate)) - 1.0) * 100))
        rate_str = f"{rate_pct:+d}%"
        pitch_hz = int(round((max(0.8, min(1.2, pitch)) - 1.0) * 24))
        pitch_str = f"{pitch_hz:+d}Hz"
        comm = edge_tts.Communicate(
            clean_text,
            voice_id,
            rate=rate_str,
            pitch=pitch_str,
            boundary="WordBoundary",
        )
        audio_chunks = bytearray()
        visemes: List[Dict] = []
        async for chunk in comm.stream():
            if chunk["type"] == "audio":
                audio_chunks.extend(chunk["data"])
            elif chunk["type"] == "WordBoundary":
                offset_ms = int(chunk["offset"] // 10_000)
                word = str(chunk.get("text", ""))
                visemes.extend(text_to_visemes(word, duration_offset_ms=offset_ms, speech_rate=speech_rate))

        if audio_chunks:
            b64 = base64.b64encode(bytes(audio_chunks)).decode("ascii")
            return SynthesizedVoiceResult(
                provider="edge_tts",
                voice_id=voice_id,
                is_mock=False,
                audio_base64=b64,
                mime_type="audio/mpeg",
                visemes=visemes or text_to_visemes(clean_text, speech_rate=speech_rate),
            )
    except Exception:
        pass

    return SynthesizedVoiceResult(
        provider="mock",
        voice_id=voice_id,
        is_mock=True,
        audio_base64=None,
        mime_type=None,
        visemes=text_to_visemes(clean_text, speech_rate=speech_rate),
    )

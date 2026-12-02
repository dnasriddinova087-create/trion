import re
from typing import Dict, List, Optional, Tuple

from app.ai.providers import ai_client, build_viseme_timeline
from app.db.models import Character
from app.orchestrator.emotion_engine import emotion_engine


MODE_INSTRUCTIONS: Dict[str, str] = {
    "friends": "Friends Mode: Casual, warm, three-way hangout between the user and both AI friends.",
    "private": "Private Mode: Intimate 1-on-1 confidential support. Excluded partner is absent.",
    "learning": "Learning Mode: Clear, structured explanations, curiosity, and encouraging examples.",
    "fun": "Fun Mode: Playful humor, light banter, riddles, and creative energy.",
    "deep_talk": "Deep Talk Mode: Thoughtful, reflective, empathetic, unhurried dialogue.",
    "free": "Free Mode: Open-ended adaptive conversation following the user's lead.",
}


def detect_language_hint(text: str) -> Optional[str]:
    """Best-effort language hint from message script/keywords without mutating user settings."""
    if re.search(r"[а-яА-ЯёЁ]", text):
        return "ru"
    uz_markers = ["salom", "yaxshi", "charchad", "bugun", "qanday", "menga", "bilan", "o‘", "o'", "g‘", "g'", "sh", "ch"]
    lower = text.lower()
    if any(m in lower for m in uz_markers):
        return "uz"
    if re.search(r"[a-zA-Z]{3,}", text):
        return "en"
    return None


def detect_private_mode_intent(
    text: str,
    characters: List[Character],
    explicit_target_id: Optional[str] = None,
) -> Tuple[Optional[str], Optional[str]]:
    """
    Returns (action, target_character_id) where action is 'enter', 'exit', or None.
    """
    lower = text.lower()
    exit_phrases = [
        "suhbat tugadi",
        "sherigingni chaqir",
        "endi hammamiz gaplashamiz",
        "hammamiz gaplash",
        "разговор окончен",
        "позови напарника",
        "теперь все вместе",
        "talk is over",
        "call your partner",
        "bring them back",
        "everyone can talk",
    ]
    if any(p in lower for p in exit_phrases):
        return ("exit", None)

    enter_phrases = [
        "qulog'ingni yop",
        "qulog‘ingni yop",
        "qulogingni yop",
        "aytdigan sirim",
        "aytadigan sirim",
        "faqat senga",
        "maxfiy suhbat",
        "закрой уши",
        "по секрету",
        "только тебе",
        "приватный разговор",
        "cover your ears",
        "i have a secret",
        "just between us",
        "private talk",
    ]
    if any(p in lower for p in enter_phrases):
        chosen = explicit_target_id
        is_cover_command = any(
            k in lower for k in ["qulog'ingni yop", "qulog‘ingni yop", "qulogingni yop", "закрой уши", "cover your ears"]
        )
        if not chosen and len(characters) >= 2:
            mentioned = next(
                (ch for ch in characters if ch.custom_name and ch.custom_name.lower() in lower),
                None,
            )
            if mentioned:
                # If user says "<Name>, cover your ears", the OTHER companion is the private listener!
                if is_cover_command and not any(s in lower for s in ["senga", "tebe", "to you", "bilan"]):
                    other = next((c for c in characters if c.id != mentioned.id), mentioned)
                    chosen = other.id
                else:
                    chosen = mentioned.id
        if not chosen and characters:
            for ch in characters:
                if ch.gender == "female" and any(k in lower for k in ["dugona", "qiz", "ayol", "she", "она"]):
                    chosen = ch.id
                    break
                if ch.gender == "male" and any(k in lower for k in ["aka", "yigit", "erkak", "he", "он"]):
                    chosen = ch.id
                    break
        if not chosen and characters:
            # Default to female companion if user didn't specify (both genders supported equally)
            chosen = characters[-1].id
        return ("enter", chosen)

    return (None, None)


class ConversationOrchestrator:
    """Coordinates turn-taking between the two independent AI companions."""

    def select_speakers(
        self,
        *,
        user_message: str,
        mode: str,
        characters: List[Character],
        target_character_id: Optional[str],
        last_speaker_id: Optional[str],
    ) -> List[Character]:
        if len(characters) < 2:
            return characters

        male = next((c for c in characters if c.gender == "male"), characters[0])
        female = next((c for c in characters if c.gender == "female"), characters[-1])
        lower = user_message.lower()

        if target_character_id:
            primary = next((c for c in characters if c.id == target_character_id), male)
            secondary = female if primary.id == male.id else male
        elif male.custom_name and male.custom_name.lower() in lower:
            primary, secondary = male, female
        elif female.custom_name and female.custom_name.lower() in lower:
            primary, secondary = female, male
        elif any(k in lower for k in ["mantiq", "tahlil", "kod", "dastur", "logic", "explain", "логик"]):
            primary, secondary = male, female
        elif any(k in lower for k in ["his", "kayfiyat", "charchad", "xafa", "feel", "mood", "настроен"]):
            primary, secondary = female, male
        elif last_speaker_id == male.id:
            primary, secondary = female, male
        else:
            primary, secondary = male, female

        if mode == "private":
            return [primary]

        # Natural turn decision: don't force both AI agents on every tiny message
        word_count = len(user_message.split())
        direct_single_ping = bool(
            (primary.custom_name and primary.custom_name.lower() in lower)
            and not (secondary.custom_name and secondary.custom_name.lower() in lower)
            and word_count < 6
        )
        should_partner_join = (
            not direct_single_ping
            and (
                mode in {"friends", "fun", "deep_talk"}
                or word_count >= 4
                or "?" in user_message
            )
        )
        return [primary, secondary] if should_partner_join else [primary]

    async def orchestrate_turn(
        self,
        *,
        user_message: str,
        mode: str,
        language: str,
        characters: List[Character],
        target_character_id: Optional[str],
        last_speaker_id: Optional[str],
        recent_history: List[Dict[str, str]],
        memories: List[str],
    ) -> List[Dict]:
        speakers = self.select_speakers(
            user_message=user_message,
            mode=mode,
            characters=characters,
            target_character_id=target_character_id,
            last_speaker_id=last_speaker_id,
        )
        mode_hint = MODE_INSTRUCTIONS.get(mode, MODE_INSTRUCTIONS["friends"])
        turns: List[Dict] = []
        partner_just_said: Optional[str] = None

        for idx, speaker in enumerate(speakers):
            partner = next((c for c in characters if c.id != speaker.id), speaker)
            speaker_name = speaker.custom_name or ("Alex" if speaker.gender == "male" else "Luna")
            partner_name = partner.custom_name or ("Alex" if partner.gender == "male" else "Luna")
            base_prompt = speaker.personality.system_prompt if speaker.personality else ""
            speech_rate = speaker.voice.speech_rate if speaker.voice else 1.0

            reply = await ai_client.generate_companion_reply(
                system_prompt=f"{base_prompt}\n{mode_hint}",
                character_name=speaker_name,
                partner_name=partner_name,
                gender=speaker.gender,
                language=language,
                mode=mode,
                user_message=user_message,
                recent_history=recent_history,
                memories=memories,
                partner_just_said=partner_just_said,
            )

            # Safeguard: ensure second companion never echoes the first verbatim
            if partner_just_said and reply.text.strip().lower() == partner_just_said.strip().lower():
                reply.text = f"({partner_name} bilan hamfikrman) — lekin sening fikringni ham eshitaylik!"

            partner_just_said = reply.text
            choreography = emotion_engine.plan_choreography(
                character_id=speaker.id,
                user_text=user_message,
                reply_text=reply.text,
                mode=mode,
                gender=speaker.gender,
                is_second_turn=idx > 0,
            )
            turns.append(
                {
                    "character": speaker,
                    "speaker_name": speaker_name,
                    "reply": reply,
                    "choreography": choreography,
                    "delay_ms": 0 if idx == 0 else 950,
                    "visemes": build_viseme_timeline(reply.text, speech_rate=speech_rate),
                }
            )

        return turns


orchestrator = ConversationOrchestrator()

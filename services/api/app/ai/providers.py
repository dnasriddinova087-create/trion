from dataclasses import dataclass
import hashlib
import re
from typing import Dict, List, Optional

import httpx

from app.core.config import get_settings


@dataclass
class GeneratedReply:
    text: str
    emotion: str
    animation_cue: str
    partner_reaction_cue: str
    provider: str
    is_mock: bool
    estimated_tokens: int


def build_viseme_timeline(text: str, speech_rate: float = 1.0) -> List[Dict[str, float | str | int]]:
    """Generate deterministic phoneme/viseme keyframes for real-time 3D lip-sync."""
    words = re.findall(r"\S+", text)
    if not words:
        return []
    timeline: List[Dict[str, float | str | int]] = []
    t_ms = 0
    step = max(75, int(115 / max(0.6, speech_rate)))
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
    for word in words[:90]:
        for ch in word.lower()[:5]:
            viseme = vowel_map.get(ch, "mm" if ch in "mbp" else "ff" if ch in "fv" else "dd")
            weight = 0.85 if viseme in {"aa", "oh", "ou"} else 0.55
            timeline.append({"t_ms": t_ms, "viseme": viseme, "weight": weight})
            t_ms += step
        timeline.append({"t_ms": t_ms, "viseme": "sil", "weight": 0.05})
        t_ms += int(step * 0.45)
    return timeline


def infer_emotion_and_cue(text: str, gender: str, is_second_turn: bool = False) -> tuple[str, str, str]:
    lower = text.lower()
    if any(k in lower for k in ["haha", "xaxa", "kul", "hazil", "qahva", "kuyib", "joke", "funny", "смеш"]):
        return ("amused", "laugh", "smile")
    if "?" in text:
        return ("curious", "curious_tilt", "nod_listen")
    if any(k in lower for k in ["charchad", "xafa", "qiyin", "sorry", "tired", "sad", "устал", "груст"]):
        return ("empathetic", "empathetic_sad", "nod_listen")
    if any(k in lower for k in ["xayr", "bye", "ko'rishguncha", "пока"]):
        return ("warm", "wave_goodbye", "wave_goodbye")
    if is_second_turn:
        return ("engaged", "speak_warm", "look_at_partner")
    return ("calm" if gender == "male" else "warm", "speak_warm", "nod_listen")


class AIProviderClient:
    """Unified LLM adapter supporting OpenAI, Gemini, and clearly-labeled Demo/Mock mode."""

    async def generate_companion_reply(
        self,
        *,
        system_prompt: str,
        character_name: str,
        partner_name: str,
        gender: str,
        language: str,
        mode: str,
        user_message: str,
        recent_history: List[Dict[str, str]],
        memories: List[str],
        partner_just_said: Optional[str] = None,
    ) -> GeneratedReply:
        settings = get_settings()
        effective = settings.effective_ai_mode

        memory_block = "\n".join(f"- {m}" for m in memories[:8]) if memories else "None yet."
        lang_instruction = {
            "uz": "Respond strictly in natural, warm Uzbek (Latin script).",
            "ru": "Respond strictly in natural, warm Russian.",
            "en": "Respond strictly in natural, warm English.",
        }.get(language, "Respond in Uzbek.")

        full_system = (
            f"{system_prompt}\n"
            f"Your name: {character_name}. Your AI partner's name: {partner_name}.\n"
            f"Conversation mode: {mode}.\n"
            f"{lang_instruction}\n"
            f"Known user memories (use naturally only when relevant):\n{memory_block}\n"
            "Keep your reply concise (1-3 natural sentences), conversational, never repeat your partner's exact words, "
            "and always keep the user included."
        )

        if effective == "openai":
            try:
                return await self._call_openai(
                    settings.openai_api_key,
                    settings.openai_model,
                    full_system,
                    user_message,
                    recent_history,
                    partner_just_said,
                    gender,
                )
            except Exception:
                pass
        elif effective == "gemini":
            try:
                return await self._call_gemini(
                    settings.gemini_api_key,
                    settings.gemini_model,
                    full_system,
                    user_message,
                    recent_history,
                    partner_just_said,
                    gender,
                )
            except Exception:
                pass

        return self._mock_reply(
            character_name=character_name,
            partner_name=partner_name,
            gender=gender,
            language=language,
            mode=mode,
            user_message=user_message,
            partner_just_said=partner_just_said,
        )

    async def _call_openai(
        self,
        api_key: str,
        model: str,
        system_prompt: str,
        user_message: str,
        recent_history: List[Dict[str, str]],
        partner_just_said: Optional[str],
        gender: str,
    ) -> GeneratedReply:
        messages = [{"role": "system", "content": system_prompt}]
        for item in recent_history[-8:]:
            messages.append({"role": item["role"], "content": item["content"]})
        prompt = user_message
        if partner_just_said:
            prompt = (
                f"User said: {user_message}\n"
                f"Your companion just replied: {partner_just_said}\n"
                "Now add your own distinct, complementary reaction or follow-up without repeating them."
            )
        messages.append({"role": "user", "content": prompt})

        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(
                "https://api.openai.com/v1/chat/completions",
                headers={"Authorization": f"Bearer {api_key}"},
                json={"model": model, "messages": messages, "temperature": 0.85, "max_tokens": 220},
            )
            resp.raise_for_status()
            data = resp.json()
        text = data["choices"][0]["message"]["content"].strip()
        tokens = int(data.get("usage", {}).get("total_tokens", len(text.split()) * 2))
        emotion, cue, partner_cue = infer_emotion_and_cue(text, gender, bool(partner_just_said))
        return GeneratedReply(
            text=text,
            emotion=emotion,
            animation_cue=cue,
            partner_reaction_cue=partner_cue,
            provider="openai",
            is_mock=False,
            estimated_tokens=tokens,
        )

    async def _call_gemini(
        self,
        api_key: str,
        model: str,
        system_prompt: str,
        user_message: str,
        recent_history: List[Dict[str, str]],
        partner_just_said: Optional[str],
        gender: str,
    ) -> GeneratedReply:
        history_text = "\n".join(f"{h['role']}: {h['content']}" for h in recent_history[-6:])
        prompt = (
            f"Recent context:\n{history_text}\n\n"
            f"User: {user_message}\n"
            + (f"Partner just said: {partner_just_said}\nAdd a fresh reaction." if partner_just_said else "")
        )
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
        payload = {
            "system_instruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": {"temperature": 0.85, "maxOutputTokens": 220},
        }
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(url, json=payload)
            resp.raise_for_status()
            data = resp.json()
        text = data["candidates"][0]["content"]["parts"][0]["text"].strip()
        tokens = int(data.get("usageMetadata", {}).get("totalTokenCount", len(text.split()) * 2))
        emotion, cue, partner_cue = infer_emotion_and_cue(text, gender, bool(partner_just_said))
        return GeneratedReply(
            text=text,
            emotion=emotion,
            animation_cue=cue,
            partner_reaction_cue=partner_cue,
            provider="gemini",
            is_mock=False,
            estimated_tokens=tokens,
        )

    def _mock_reply(
        self,
        *,
        character_name: str,
        partner_name: str,
        gender: str,
        language: str,
        mode: str,
        user_message: str,
        partner_just_said: Optional[str],
    ) -> GeneratedReply:
        """Deterministic, context-aware Demo/Mock generator when no live LLM key is set."""
        lower = user_message.lower()
        seed = int(hashlib.sha256(f"{character_name}:{user_message}:{partner_just_said}".encode()).hexdigest()[:8], 16)

        is_greeting = any(
            w in lower for w in ["salom", "assalom", "privet", "привет", "hello", "hey", "shunchaki salom"]
        )
        is_tired = any(w in lower for w in ["charchad", "tired", "устал", "ish ko'p", "og'ir"])
        is_sad = any(w in lower for w in ["xafa", "sad", "груст", "yolg'iz", "tushkun"])
        is_joke_or_fun = mode == "fun" or any(w in lower for w in ["hazil", "joke", "шут", "kul", "o'yin"])
        is_learning = mode == "learning" or "?" in user_message
        is_private = mode == "private"

        if language == "ru":
            if is_private:
                text = (
                    f"Я здесь и внимательно слушаю только тебя. Рассказывай спокойно — {partner_name} сейчас ничего не слышит и не видит."
                    if gender == "male"
                    else f"Я рядом, можешь говорить открыто. Наш приватный разговор остаётся только между нами и не передаётся {partner_name}."
                )
            elif is_greeting:
                opts_g_m = [
                    f"Salom! Xush kelibsan — bugun ishlaring va kayfiyating qanday ketyapti?",
                    f"Assalomu alaykum! Biz {partner_name} bilan shu yerda edik, qaysi mavzuda suhbatlashamiz?",
                ]
                opts_g_f = [
                    f"Salom! Kelganingdan juda xursandman — bugun kun qalay boshlandi?",
                    f"Salom-salom! Shunchaki hol-ahvol so‘rash uchun kirgan bo‘lsang ham zo‘r, gapirib ber-chi!",
                ]
                text = (opts_g_m if gender == "male" else opts_g_f)[seed % 2]
            elif partner_just_said:
                text = (
                    f"Согласен с {partner_name}, но добавлю от себя: давай разберём это шаг за шагом, без спешки. Что для тебя сейчас важнее всего?"
                    if gender == "male"
                    else f"{partner_name} верно подметил! А ещё мне интересно, какое настроение у тебя сейчас после всего этого?"
                )
            elif is_tired:
                text = (
                    "Похоже, день выдался насыщенным. Сделай паузу на пару минут — я помогу разгрузить мысли."
                    if gender == "male"
                    else "Ох, слышу, как ты выложился сегодня! Давай просто немного отдохнём и поболтаем о чём-то приятном."
                )
            elif is_joke_or_fun:
                text = (
                    "Как ИИ-друг я бы сварил тебе кофе, но боюсь, он получится слишком цифровым!"
                    if gender == "male"
                    else "Ха-ха, отличная идея! Давай устроим мини-викторину или придумаем весёлую историю!"
                )
            else:
                opts_m = [
                    f"Интересная мысль! Как твой ИИ-напарник, я вижу здесь два подхода — хочешь обсудить логику или просто поболтать?",
                    f"Я слушаю внимательно. Расскажи чуть подробнее, с чего всё началось?",
                ]
                opts_f = [
                    f"Как здорово, что ты этим поделился! Мне правда интересно узнать продолжение.",
                    f"О, это звучит любопытно! Как ты сам к этому относишься?",
                ]
                text = (opts_m if gender == "male" else opts_f)[seed % 2]
        elif language == "en":
            if is_private:
                text = (
                    f"I'm tuned in strictly to you right now. Share freely — {partner_name} has zero access to this private scope."
                    if gender == "male"
                    else f"I'm right here with you. Everything in this private space stays strictly between us, completely isolated from {partner_name}."
                )
            elif is_greeting:
                opts_g_m = [
                    f"Salom! Xush kelibsan — bugun ishlaring va kayfiyating qanday ketyapti?",
                    f"Assalomu alaykum! Biz {partner_name} bilan shu yerda edik, qaysi mavzuda suhbatlashamiz?",
                ]
                opts_g_f = [
                    f"Salom! Kelganingdan juda xursandman — bugun kun qalay boshlandi?",
                    f"Salom-salom! Shunchaki hol-ahvol so‘rash uchun kirgan bo‘lsang ham zo‘r, gapirib ber-chi!",
                ]
                text = (opts_g_m if gender == "male" else opts_g_f)[seed % 2]
            elif partner_just_said:
                text = (
                    f"Fair point from {partner_name}, though I'd also ask: what's the one detail we shouldn't overlook here?"
                    if gender == "male"
                    else f"I love what {partner_name} just said! Tell us honestly though, how did that moment make you feel?"
                )
            elif is_tired:
                text = (
                    "Sounds like you carried a heavy load today. Take a breath — no rush at all."
                    if gender == "male"
                    else "You've earned a real break! Want us to keep things light or talk it through?"
                )
            elif is_joke_or_fun:
                text = (
                    "I'd offer to make coffee, though as an AI I'd probably optimize the temperature to 93.4°C and forget the mug."
                    if gender == "male"
                    else "Okay, that made me smile! Should we play a quick riddle or trade funny stories?"
                )
            else:
                opts_m = [
                    "Interesting angle. Want my logical breakdown, or are we just brainstorming together?",
                    "I'm with you. What sparked that thought today?",
                ]
                opts_f = [
                    "Ooh, I'm curious already! Tell me the part you're most excited or unsure about.",
                    "That's such a real topic. How has your energy been around it lately?",
                ]
                text = (opts_m if gender == "male" else opts_f)[seed % 2]
        else:  # uz
            if is_private:
                text = (
                    f"Men faqat seni tinglayapman. Bemalol aytaver — {partner_name} bu maxfiy suhbatni ko‘rmaydi ham, eshitmaydi ham."
                    if gender == "male"
                    else f"Xavotir olma, men shu yerdaman. Bu maxfiy suhbat faqat ikkimiz o‘rtamizda qoladi, {partner_name}ga umuman uzatilmaydi."
                )
            elif is_greeting:
                opts_g_m = [
                    f"Salom! Xush kelibsan — bugun ishlaring va kayfiyating qanday ketyapti?",
                    f"Assalomu alaykum! Biz {partner_name} bilan shu yerda edik, qaysi mavzuda suhbatlashamiz?",
                ]
                opts_g_f = [
                    f"Salom! Kelganingdan juda xursandman — bugun kun qalay boshlandi?",
                    f"Salom-salom! Shunchaki hol-ahvol so‘rash uchun kirgan bo‘lsang ham zo‘r, gapirib ber-chi!",
                ]
                text = (opts_g_m if gender == "male" else opts_g_f)[seed % 2]
            elif partner_just_said:
                text = (
                    f"{partner_name} to‘g‘ri aytdi, lekin men boshqa tomondan ham qarayman: eng muhimi o‘zingni qiynamaslik. Hozir senga nima eng ko‘p yordam beradi?"
                    if gender == "male"
                    else f"{partner_name} juda zo‘r fikr aytdi! Menga ham qiziq — o‘zing hozir qanday kayfiyatdasan?"
                )
            elif is_tired:
                text = (
                    "Bugun ancha mehnat qilganga o‘xshaysan. Biroz nafas rostla, shoshilmasdan gaplashamiz."
                    if gender == "male"
                    else "Voy, bugun charchaganing sezilib turibdi! Kel, bir piyola choy yoki qahva xayolan ichib, yengil suhbat quramiz."
                )
            elif is_sad:
                text = (
                    "Qiyin paytda ham fikrlarni tartibga solishga yordam beraman. Men sun'iy intellekt bo‘lsam-da, doim yoningdaman."
                    if gender == "male"
                    else "Ko‘ngling biroz xira bo‘lsa, ichingda saqlama. Biz sening fikringni diqqat bilan tinglashga tayyormiz."
                )
            elif is_joke_or_fun:
                text = (
                    "Qahvani men tayyorlamaganim ma'qul — aks holda sun'iy intellekt sifatida retseptni hisoblab chiqqunimcha sovib qoladi!"
                    if gender == "male"
                    else "Haha, kayfiyat zo‘r-ku! Xohlasang tez-tez savol-javob o‘yini yoki kulgili topshiriq o‘ynaymiz!"
                )
            elif is_learning:
                text = (
                    "Yaxshi savol! Buni mantiqiy qismlarga bo‘lib, sodda misol bilan tushuntirib berishim mumkin."
                    if gender == "male"
                    else "Juda qiziq mavzu tanlabsan! Keling, buni birga oson va esda qolarli qilib ko‘rib chiqamiz."
                )
            else:
                opts_m = [
                    "Qiziq fikr. Bu haqda mantiqiy tahlil qilaylikmi yoki shunchaki erkin suhbatlashamizmi?",
                    "Diqqat bilan eshityapman. Bu fikrga nima turtki bo‘ldi?",
                ]
                opts_f = [
                    "Judayam qiziq! Davomini ham aytib ber-chi, qanday taassurot qoldirdi?",
                    "Ajoyib mavzu! O‘zing bu borada qanday qarorga kelmoqchisan?",
                ]
                text = (opts_m if gender == "male" else opts_f)[seed % 2]

        emotion, cue, partner_cue = infer_emotion_and_cue(text, gender, bool(partner_just_said))
        return GeneratedReply(
            text=text,
            emotion=emotion,
            animation_cue=cue,
            partner_reaction_cue=partner_cue,
            provider="mock",
            is_mock=True,
            estimated_tokens=max(16, len(text.split()) * 2),
        )


ai_client = AIProviderClient()

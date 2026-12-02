from dataclasses import dataclass
from typing import Dict, List, Optional


EMOTION_TABLE: Dict[str, Dict[str, str | int]] = {
    "happy": {
        "facial_expression": "smile_warm",
        "body_action": "jump_joy",
        "partner_reaction": "smile_listen",
        "gaze_target": "user",
        "duration_ms": 2200,
    },
    "laugh": {
        "facial_expression": "laugh_wide",
        "body_action": "laugh_shoulders",
        "partner_reaction": "laugh_along",
        "gaze_target": "partner",
        "duration_ms": 2400,
    },
    "sad": {
        "facial_expression": "brow_sad",
        "body_action": "bow_quiet",
        "partner_reaction": "empathetic_nod",
        "gaze_target": "user",
        "duration_ms": 2800,
    },
    "surprised": {
        "facial_expression": "eyes_wide",
        "body_action": "hands_up_surprise",
        "partner_reaction": "look_curious",
        "gaze_target": "user",
        "duration_ms": 2000,
    },
    "serious": {
        "facial_expression": "focus_steady",
        "body_action": "stand_upright",
        "partner_reaction": "nod_listen",
        "gaze_target": "user",
        "duration_ms": 2600,
    },
    "thinking": {
        "facial_expression": "gaze_away",
        "body_action": "hand_chin_think",
        "partner_reaction": "look_curious",
        "gaze_target": "away",
        "duration_ms": 2500,
    },
    "shy": {
        "facial_expression": "blush_down",
        "body_action": "shy_glance",
        "partner_reaction": "smile_listen",
        "gaze_target": "down",
        "duration_ms": 2200,
    },
    "excited": {
        "facial_expression": "bright_expressive",
        "body_action": "expressive_gesture",
        "partner_reaction": "nod_listen",
        "gaze_target": "user",
        "duration_ms": 2300,
    },
    "calm": {
        "facial_expression": "soft_smile",
        "body_action": "breathe_calm",
        "partner_reaction": "nod_listen",
        "gaze_target": "user",
        "duration_ms": 2400,
    },
}


@dataclass
class ChoreographyPlan:
    emotion: str
    facial_expression: str
    body_action: str
    partner_reaction: str
    gaze_target: str
    duration_ms: int
    locomotion_goal: str


class EmotionEngine:
    """Analyzes user + companion dialogue to choose non-repetitive facial & skeletal actions."""

    def __init__(self) -> None:
        self._last_action_by_char: Dict[str, str] = {}

    def classify_emotion(
        self,
        *,
        user_text: str,
        reply_text: str,
        mode: str,
        gender: str,
        is_second_turn: bool,
    ) -> str:
        combined = f"{user_text} {reply_text}".lower()
        if any(k in combined for k in ["haha", "xaxa", "kul", "hazil", "latifa", "joke", "funny", "смеш", "шут"]):
            return "laugh"
        if any(k in combined for k in ["voy", "rostdanmi", "nahotki", "wow", "amazing", "neujeli", "удивит", "ого"]):
            return "surprised"
        if any(k in combined for k in ["uyal", "raxmat", "iltifot", "blush", "shy", "смущ", "комплимент"]):
            return "shy"
        if any(k in combined for k in ["charchad", "xafa", "qiyin", "og'ir", "yolg'iz", "sad", "tired", "груст", "устал"]):
            return "sad"
        if any(k in combined for k in ["o'yla", "fikr", "mantiq", "sabab", "tahlil", "think", "why", "подум", "почему"]) or "?" in reply_text:
            return "thinking" if gender == "male" or not is_second_turn else "excited"
        if any(k in combined for k in ["zo'r", "ajoyib", "urrah", "super", "happy", "great", "отлично", "ура"]):
            return "happy" if is_second_turn else "excited"
        if mode == "deep_talk":
            return "serious"
        if mode == "fun":
            return "excited"
        return "calm" if gender == "male" else "happy"

    def detect_locomotion_goal(self, user_text: str, reply_text: str, emotion: str) -> str:
        lower = f"{user_text} {reply_text}".lower()
        if any(k in lower for k in ["o'tir", "o‘tir", "sit", "сядь", "присядь"]):
            return "sit_bench"
        if any(k in lower for k in ["tur ", "o'rningdan tur", "stand", "встань"]):
            return "stand_default"
        if any(k in lower for k in ["yaqin", "kel", "yur", "walk", "closer", "подойди"]):
            return "near_partner"
        if emotion == "happy" and any(k in lower for k in ["sakr", "jump", "urrah", "прыг"]):
            return "jump_center"
        return "keep"

    def plan_choreography(
        self,
        *,
        character_id: str,
        user_text: str,
        reply_text: str,
        mode: str,
        gender: str,
        is_second_turn: bool,
    ) -> ChoreographyPlan:
        emotion = self.classify_emotion(
            user_text=user_text,
            reply_text=reply_text,
            mode=mode,
            gender=gender,
            is_second_turn=is_second_turn,
        )
        spec = EMOTION_TABLE.get(emotion, EMOTION_TABLE["calm"])
        body_action = str(spec["body_action"])

        # Avoid repeating the exact same body animation consecutively
        prev = self._last_action_by_char.get(character_id)
        if prev == body_action:
            alt_map = {
                "breathe_calm": "expressive_gesture",
                "expressive_gesture": "stand_upright",
                "hand_chin_think": "look_curious",
                "jump_joy": "expressive_gesture",
                "laugh_shoulders": "jump_joy",
                "stand_upright": "breathe_calm",
            }
            body_action = alt_map.get(body_action, "expressive_gesture")
        self._last_action_by_char[character_id] = body_action

        locomotion_goal = self.detect_locomotion_goal(user_text, reply_text, emotion)
        return ChoreographyPlan(
            emotion=emotion,
            facial_expression=str(spec["facial_expression"]),
            body_action=body_action,
            partner_reaction=str(spec["partner_reaction"]),
            gaze_target=str(spec["gaze_target"]),
            duration_ms=int(spec["duration_ms"]),
            locomotion_goal=locomotion_goal,
        )


emotion_engine = EmotionEngine()

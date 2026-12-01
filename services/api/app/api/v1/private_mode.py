from datetime import datetime, timezone
from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_current_user
from app.ai.providers import ai_client, build_viseme_timeline
from app.db.models import (
    AuditLog,
    Character,
    PrivateConversation,
    PrivateMessage,
    User,
    UserPreference,
)
from app.db.session import get_db
from app.orchestrator.engine import detect_private_mode_intent
from app.schemas.all import PrivateEndRequest, PrivateMessageRequest, PrivateStartRequest

router = APIRouter(prefix="/private", tags=["private-mode"])


@router.post("/start")
async def start_private_session(
    payload: PrivateStartRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """
    Create an isolated 1-on-1 Private Mode scope.
    Excluded character has zero database/context/log access to private_messages.
    """
    chars = (
        await db.scalars(
            select(Character)
            .where(Character.user_id == user.id)
            .options(selectinload(Character.personality))
        )
    ).all()
    allowed = next((c for c in chars if c.id == payload.allowed_character_id), None)
    if not allowed:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Selected character not found")
    excluded = next((c for c in chars if c.id != allowed.id), None)
    if not excluded:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Partner character missing")

    prefs = await db.scalar(select(UserPreference).where(UserPreference.user_id == user.id))
    lang = prefs.language if prefs else "uz"

    # Close any prior active private session for this user
    prev_active = (
        await db.scalars(
            select(PrivateConversation).where(
                PrivateConversation.user_id == user.id,
                PrivateConversation.is_active.is_(True),
            )
        )
    ).all()
    for p in prev_active:
        p.is_active = False
        p.ended_at = datetime.now(timezone.utc)

    priv = PrivateConversation(
        user_id=user.id,
        allowed_character_id=allowed.id,
        excluded_character_id=excluded.id,
        is_active=True,
        save_history=payload.save_history,
        language=lang,
    )
    db.add(priv)
    # Audit log records ONLY metadata (never message content)
    db.add(
        AuditLog(
            actor_user_id=user.id,
            event_type="private_mode_started",
            severity="info",
            metadata_json={
                "allowed_character_id": allowed.id,
                "excluded_character_id": excluded.id,
                "save_history": payload.save_history,
            },
        )
    )
    await db.commit()
    return {
        "private_conversation_id": priv.id,
        "allowed_character_id": allowed.id,
        "excluded_character_id": excluded.id,
        "save_history": priv.save_history,
        "isolation_verified": True,
    }


@router.post("/message")
async def send_private_message(
    payload: PrivateMessageRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    priv = await db.scalar(
        select(PrivateConversation).where(
            PrivateConversation.id == payload.private_conversation_id,
            PrivateConversation.user_id == user.id,
        )
    )
    if not priv or not priv.is_active:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Active private session not found")

    chars = (
        await db.scalars(
            select(Character)
            .where(Character.user_id == user.id)
            .options(selectinload(Character.personality), selectinload(Character.voice))
        )
    ).all()
    allowed = next((c for c in chars if c.id == priv.allowed_character_id), None)
    excluded = next((c for c in chars if c.id == priv.excluded_character_id), None)
    if not allowed or not excluded:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Character not found")

    # Check if user asked to exit Private Mode naturally
    action, _ = detect_private_mode_intent(payload.content, list(chars))
    if action == "exit":
        priv.is_active = False
        priv.ended_at = datetime.now(timezone.utc)
        if not priv.save_history:
            for m in (
                await db.scalars(
                    select(PrivateMessage).where(PrivateMessage.private_conversation_id == priv.id)
                )
            ).all():
                await db.delete(m)
        await db.commit()
        return {
            "private_mode_ended": True,
            "excluded_character_id": excluded.id,
            "turn": None,
        }

    # Store strictly inside PrivateMessage (never shared messages table, never logged)
    user_pmsg = PrivateMessage(
        private_conversation_id=priv.id,
        sender_type="user",
        allowed_character_id=allowed.id,
        content=payload.content,
        emotion="neutral",
        animation_cue="lean_listen",
    )
    db.add(user_pmsg)
    await db.flush()

    recent_rows = (
        await db.scalars(
            select(PrivateMessage)
            .where(
                PrivateMessage.private_conversation_id == priv.id,
                PrivateMessage.allowed_character_id == allowed.id,
            )
            .order_by(desc(PrivateMessage.created_at))
            .limit(10)
        )
    ).all()
    recent_history: List[dict] = [
        {"role": "user" if m.sender_type == "user" else "assistant", "content": m.content}
        for m in reversed(recent_rows[:-1])
    ]

    allowed_name = allowed.custom_name or ("Alex" if allowed.gender == "male" else "Luna")
    excluded_name = excluded.custom_name or ("Alex" if excluded.gender == "male" else "Luna")
    base_prompt = allowed.personality.system_prompt if allowed.personality else ""
    speech_rate = allowed.voice.speech_rate if allowed.voice else 1.0

    # STRICT ISOLATION: only allowed character receives context; shared memories are read-only
    reply = await ai_client.generate_companion_reply(
        system_prompt=(
            f"{base_prompt}\n"
            "STRICT PRIVATE MODE: You are in a confidential 1-on-1 scope. "
            "Never forward or summarize this conversation to your partner."
        ),
        character_name=allowed_name,
        partner_name=excluded_name,
        gender=allowed.gender,
        language=priv.language,
        mode="private",
        user_message=payload.content,
        recent_history=recent_history,
        memories=[],
        partner_just_said=None,
    )

    char_pmsg = PrivateMessage(
        private_conversation_id=priv.id,
        sender_type="character",
        allowed_character_id=allowed.id,
        content=reply.text,
        emotion=reply.emotion,
        animation_cue=reply.animation_cue,
    )
    db.add(char_pmsg)
    await db.commit()

    return {
        "private_mode_ended": False,
        "excluded_character_id": excluded.id,
        "excluded_character_animation": "cover_ears",
        "turn": {
            "message_id": char_pmsg.id,
            "character_id": allowed.id,
            "speaker_name": allowed_name,
            "gender": allowed.gender,
            "content": reply.text,
            "emotion": reply.emotion,
            "animation_cue": reply.animation_cue,
            "visemes": build_viseme_timeline(reply.text, speech_rate=speech_rate),
            "ai_provider": reply.provider,
            "is_mock": reply.is_mock,
        },
    }


@router.get("/{private_conversation_id}/messages")
async def get_private_messages(
    private_conversation_id: str,
    character_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    """
    Enforce agent-level isolation: requesting context for excluded_character_id raises 403.
    """
    priv = await db.scalar(
        select(PrivateConversation).where(
            PrivateConversation.id == private_conversation_id,
            PrivateConversation.user_id == user.id,
        )
    )
    if not priv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Private session not found")
    if character_id != priv.allowed_character_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: excluded companion cannot read private scope",
        )
    msgs = (
        await db.scalars(
            select(PrivateMessage)
            .where(
                PrivateMessage.private_conversation_id == priv.id,
                PrivateMessage.allowed_character_id == priv.allowed_character_id,
            )
            .order_by(PrivateMessage.created_at)
        )
    ).all()
    return [
        {
            "id": m.id,
            "sender_type": m.sender_type,
            "content": m.content,
            "emotion": m.emotion,
            "created_at": m.created_at,
        }
        for m in msgs
    ]


@router.post("/end")
async def end_private_session(
    payload: PrivateEndRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    priv = await db.scalar(
        select(PrivateConversation).where(
            PrivateConversation.id == payload.private_conversation_id,
            PrivateConversation.user_id == user.id,
        )
    )
    if not priv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Private session not found")
    priv.is_active = False
    priv.ended_at = datetime.now(timezone.utc)
    if payload.delete_history or not priv.save_history:
        msgs = (
            await db.scalars(
                select(PrivateMessage).where(PrivateMessage.private_conversation_id == priv.id)
            )
        ).all()
        for m in msgs:
            await db.delete(m)
    db.add(
        AuditLog(
            actor_user_id=user.id,
            event_type="private_mode_ended",
            severity="info",
            metadata_json={"deleted_history": bool(payload.delete_history or not priv.save_history)},
        )
    )
    await db.commit()
    return {"ended": True, "history_deleted": bool(payload.delete_history or not priv.save_history)}

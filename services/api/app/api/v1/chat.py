from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect, status
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_current_user
from app.core.security import decode_token
from app.db.models import (
    Character,
    Conversation,
    ConversationParticipant,
    Message,
    PrivateConversation,
    UsageRecord,
    User,
    UserMemory,
    UserPreference,
)
from app.db.seed import provision_user_companions
from app.db.session import AsyncSessionLocal, get_db
from app.orchestrator.engine import (
    detect_language_hint,
    detect_private_mode_intent,
    orchestrator,
)
from app.schemas.all import ChatMessageRequest, ChatTurnResponse, CompanionTurnOut

router = APIRouter(prefix="/chat", tags=["chat"])


async def _get_user_characters(db: AsyncSession, user_id: str) -> List[Character]:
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


@router.get("/conversations")
async def list_conversations(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    convs = (
        await db.scalars(
            select(Conversation)
            .where(Conversation.user_id == user.id, Conversation.is_archived.is_(False))
            .order_by(desc(Conversation.updated_at))
        )
    ).all()
    return [
        {
            "id": c.id,
            "title": c.title,
            "mode": c.mode,
            "language": c.language,
            "created_at": c.created_at,
            "updated_at": c.updated_at,
        }
        for c in convs
    ]


@router.get("/conversations/{conversation_id}/messages")
async def get_conversation_messages(
    conversation_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    conv = await db.scalar(
        select(Conversation).where(Conversation.id == conversation_id, Conversation.user_id == user.id)
    )
    if not conv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found")
    msgs = (
        await db.scalars(
            select(Message)
            .where(Message.conversation_id == conv.id)
            .order_by(Message.created_at)
        )
    ).all()
    return [
        {
            "id": m.id,
            "sender_type": m.sender_type,
            "character_id": m.character_id,
            "speaker_name": m.speaker_name,
            "content": m.content,
            "emotion": m.emotion,
            "animation_cue": m.animation_cue,
            "created_at": m.created_at,
        }
        for m in msgs
    ]


@router.delete("/conversations/{conversation_id}")
async def archive_conversation(
    conversation_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    conv = await db.scalar(
        select(Conversation).where(Conversation.id == conversation_id, Conversation.user_id == user.id)
    )
    if not conv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found")
    conv.is_archived = True
    await db.commit()
    return {"archived": True}


@router.post("/turn", response_model=ChatTurnResponse)
async def send_chat_turn(
    payload: ChatMessageRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ChatTurnResponse:
    chars = await _get_user_characters(db, user.id)
    prefs = await db.scalar(select(UserPreference).where(UserPreference.user_id == user.id))
    language = prefs.language if prefs else "uz"
    detected_lang = detect_language_hint(payload.content)

    # Natural-language Private Mode detection
    priv_action, priv_target = detect_private_mode_intent(
        payload.content, chars, payload.target_character_id
    )
    if priv_action == "enter" and priv_target:
        return ChatTurnResponse(
            conversation_id=payload.conversation_id or "",
            mode="private",
            private_mode_triggered=True,
            private_target_character_id=priv_target,
            private_mode_ended=False,
            turns=[],
            detected_language=detected_lang,
            created_at=datetime.now(timezone.utc),
        )

    # Load or create shared conversation
    conv: Optional[Conversation] = None
    if payload.conversation_id:
        conv = await db.scalar(
            select(Conversation).where(
                Conversation.id == payload.conversation_id,
                Conversation.user_id == user.id,
            )
        )
    if not conv:
        conv = Conversation(
            user_id=user.id,
            title=payload.content[:48].strip() or "TRION Session",
            mode=payload.mode,
            language=language,
        )
        db.add(conv)
        await db.flush()
        db.add(ConversationParticipant(conversation_id=conv.id, participant_role="user"))
        for ch in chars:
            db.add(
                ConversationParticipant(
                    conversation_id=conv.id,
                    participant_role="character",
                    character_id=ch.id,
                )
            )
    else:
        conv.mode = payload.mode
        conv.updated_at = datetime.now(timezone.utc)

    # Save user message
    user_msg = Message(
        conversation_id=conv.id,
        sender_type="user",
        speaker_name="You",
        content=payload.content,
        emotion="neutral",
        animation_cue="idle_listen",
    )
    db.add(user_msg)
    await db.flush()

    # Load recent shared history (strictly shared scope; NEVER includes private_messages)
    recent_rows = (
        await db.scalars(
            select(Message)
            .where(Message.conversation_id == conv.id)
            .order_by(desc(Message.created_at))
            .limit(12)
        )
    ).all()
    recent_rows = list(reversed(recent_rows))
    last_char_msg = next((m for m in reversed(recent_rows) if m.sender_type == "character"), None)

    recent_history = [
        {
            "role": "user" if m.sender_type == "user" else "assistant",
            "content": f"{m.speaker_name}: {m.content}" if m.sender_type == "character" else m.content,
        }
        for m in recent_rows[:-1]
    ]

    # Load active shared memories only (never private_consented unless explicitly consented)
    memories: List[str] = []
    if prefs is None or prefs.memory_enabled:
        mem_rows = (
            await db.scalars(
                select(UserMemory)
                .where(
                    UserMemory.user_id == user.id,
                    UserMemory.is_active.is_(True),
                    UserMemory.user_consented.is_(True),
                )
                .order_by(desc(UserMemory.updated_at))
                .limit(10)
            )
        ).all()
        memories = [f"[{m.category}] {m.content}" for m in mem_rows]

    orchestrated = await orchestrator.orchestrate_turn(
        user_message=payload.content,
        mode=payload.mode,
        language=language,
        characters=chars,
        target_character_id=payload.target_character_id,
        last_speaker_id=last_char_msg.character_id if last_char_msg else None,
        recent_history=recent_history,
        memories=memories,
    )

    turn_outs: List[CompanionTurnOut] = []
    for item in orchestrated:
        char: Character = item["character"]
        reply = item["reply"]
        choreo = item["choreography"]
        msg = Message(
            conversation_id=conv.id,
            sender_type="character",
            character_id=char.id,
            speaker_name=item["speaker_name"],
            content=reply.text,
            emotion=choreo.emotion,
            animation_cue=choreo.body_action,
            reply_to_id=user_msg.id,
        )
        db.add(msg)
        await db.flush()

        db.add(
            UsageRecord(
                user_id=user.id,
                resource_type="chat_tokens",
                units=reply.estimated_tokens,
                estimated_cost_usd=0.0 if reply.is_mock else round(reply.estimated_tokens * 0.0000015, 6),
                provider=reply.provider,
            )
        )
        turn_outs.append(
            CompanionTurnOut(
                message_id=msg.id,
                character_id=char.id,
                speaker_name=item["speaker_name"],
                gender=char.gender,
                content=reply.text,
                emotion=choreo.emotion,
                facial_expression=choreo.facial_expression,
                body_action=choreo.body_action,
                gaze_target=choreo.gaze_target,
                duration_ms=choreo.duration_ms,
                locomotion_goal=choreo.locomotion_goal,
                animation_cue=choreo.body_action,
                partner_reaction_cue=choreo.partner_reaction,
                delay_ms=item["delay_ms"],
                visemes=item["visemes"],
                ai_provider=reply.provider,
                is_mock=reply.is_mock,
            )
        )

    await db.commit()
    return ChatTurnResponse(
        conversation_id=conv.id,
        mode=conv.mode,
        private_mode_triggered=False,
        private_mode_ended=(priv_action == "exit"),
        turns=turn_outs,
        detected_language=detected_lang,
        created_at=datetime.now(timezone.utc),
    )


@router.websocket("/ws/chat")
async def websocket_chat(websocket: WebSocket) -> None:
    """Real-time WebSocket stream for dual-companion chat turns."""
    token = websocket.query_params.get("token", "")
    payload = decode_token(token)
    if not payload or payload.get("type") != "access":
        await websocket.close(code=4401)
        return

    user_id = payload.get("sub")
    await websocket.accept()

    try:
        while True:
            raw = await websocket.receive_json()
            content = str(raw.get("content", "")).strip()
            mode = str(raw.get("mode", "friends"))
            conversation_id = raw.get("conversation_id")
            target_character_id = raw.get("target_character_id")
            if not content:
                await websocket.send_json({"type": "error", "detail": "Empty message"})
                continue

            async with AsyncSessionLocal() as db:
                user = await db.scalar(select(User).where(User.id == user_id, User.is_active.is_(True)))
                if not user:
                    await websocket.close(code=4401)
                    return

                req = ChatMessageRequest(
                    conversation_id=conversation_id,
                    content=content,
                    mode=mode if mode in {"friends", "private", "learning", "fun", "deep_talk", "free"} else "friends",
                    target_character_id=target_character_id,
                )
                result = await send_chat_turn(req, user=user, db=db)
                await websocket.send_json(
                    {
                        "type": "turn_meta",
                        "conversation_id": result.conversation_id,
                        "mode": result.mode,
                        "private_mode_triggered": result.private_mode_triggered,
                        "private_target_character_id": result.private_target_character_id,
                    }
                )
                for t in result.turns:
                    await websocket.send_json({"type": "companion_turn", "turn": t.model_dump()})
                await websocket.send_json({"type": "turn_complete"})
    except WebSocketDisconnect:
        return

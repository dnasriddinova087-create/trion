from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_admin
from app.core.config import get_settings
from app.db.models import (
    AdminUser,
    AnimationAsset,
    AuditLog,
    CharacterOutfit,
    Conversation,
    EnvironmentScene,
    Message,
    PrivateConversation,
    UsageRecord,
    User,
    UserPreference,
    UserProfile,
)
from app.db.session import get_db
from app.schemas.all import AdminAnimationToggle, AdminSceneToggle, AdminUserStatusUpdate

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/overview")
async def admin_overview(
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """System health, user activity, and token cost telemetry. Never exposes private user transcripts."""
    settings = get_settings()
    total_users = await db.scalar(select(func.count(User.id))) or 0
    active_users = await db.scalar(select(func.count(User.id)).where(User.is_active.is_(True))) or 0
    total_conversations = await db.scalar(select(func.count(Conversation.id))) or 0
    total_messages = await db.scalar(select(func.count(Message.id))) or 0
    private_sessions = await db.scalar(select(func.count(PrivateConversation.id))) or 0
    total_tokens = (
        await db.scalar(
            select(func.coalesce(func.sum(UsageRecord.units), 0)).where(
                UsageRecord.resource_type == "chat_tokens"
            )
        )
        or 0
    )
    total_cost_usd = (
        await db.scalar(select(func.coalesce(func.sum(UsageRecord.estimated_cost_usd), 0.0))) or 0.0
    )

    return {
        "system": {
            "api_status": "healthy",
            "ai_provider": settings.effective_ai_mode,
            "ai_is_mock": settings.effective_ai_mode == "mock",
            "voice_provider": settings.effective_voice_mode,
            "voice_is_mock": settings.effective_voice_mode == "mock",
            "supported_languages": ["uz", "ru", "en"],
        },
        "stats": {
            "total_users": int(total_users),
            "active_users": int(active_users),
            "total_conversations": int(total_conversations),
            "total_messages": int(total_messages),
            "private_sessions_count": int(private_sessions),
            "total_chat_tokens": int(total_tokens),
            "estimated_cost_usd": round(float(total_cost_usd), 6),
        },
        "privacy_policy_enforced": True,
    }


@router.get("/users")
async def admin_list_users(
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    users = (await db.scalars(select(User).order_by(desc(User.created_at)).limit(100))).all()
    out = []
    for u in users:
        profile = await db.scalar(select(UserProfile).where(UserProfile.user_id == u.id))
        pref = await db.scalar(select(UserPreference).where(UserPreference.user_id == u.id))
        out.append(
            {
                "id": u.id,
                "email": u.email,
                "display_name": profile.display_name if profile else "Friend",
                "language": pref.language if pref else "uz",
                "is_active": u.is_active,
                "is_email_verified": u.is_email_verified,
                "created_at": u.created_at,
            }
        )
    return out


@router.patch("/users/{user_id}/status")
async def admin_toggle_user_status(
    user_id: str,
    payload: AdminUserStatusUpdate,
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    user = await db.scalar(select(User).where(User.id == user_id))
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    user.is_active = payload.is_active
    db.add(
        AuditLog(
            actor_user_id=admin.user_id,
            event_type="admin_user_status_changed",
            severity="warning",
            metadata_json={"target_user_id": user_id, "is_active": payload.is_active},
        )
    )
    await db.commit()
    return {"user_id": user.id, "is_active": user.is_active}


@router.get("/assets")
async def admin_list_assets(
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    scenes = (await db.scalars(select(EnvironmentScene))).all()
    animations = (await db.scalars(select(AnimationAsset))).all()
    outfits = (await db.scalars(select(CharacterOutfit))).all()
    return {
        "scenes": [
            {"id": s.id, "code": s.code, "title_en": s.title_en, "is_enabled": s.is_enabled, "is_premium": s.is_premium}
            for s in scenes
        ],
        "animations": [
            {"id": a.id, "code": a.code, "category": a.category, "label": a.label, "is_enabled": a.is_enabled}
            for a in animations
        ],
        "outfits": [
            {"id": o.id, "code": o.code, "name": o.name, "gender_target": o.gender_target, "is_approved": o.is_approved}
            for o in outfits
        ],
    }


@router.patch("/scenes/{scene_id}")
async def admin_toggle_scene(
    scene_id: str,
    payload: AdminSceneToggle,
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    scene = await db.scalar(select(EnvironmentScene).where(EnvironmentScene.id == scene_id))
    if not scene:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Scene not found")
    scene.is_enabled = payload.is_enabled
    await db.commit()
    return {"id": scene.id, "code": scene.code, "is_enabled": scene.is_enabled}


@router.patch("/animations/{animation_id}")
async def admin_toggle_animation(
    animation_id: str,
    payload: AdminAnimationToggle,
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    anim = await db.scalar(select(AnimationAsset).where(AnimationAsset.id == animation_id))
    if not anim:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Animation not found")
    anim.is_enabled = payload.is_enabled
    await db.commit()
    return {"id": anim.id, "code": anim.code, "is_enabled": anim.is_enabled}


@router.get("/audit-logs")
async def admin_audit_logs(
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    logs = (await db.scalars(select(AuditLog).order_by(desc(AuditLog.created_at)).limit(80))).all()
    return [
        {
            "id": l.id,
            "actor_user_id": l.actor_user_id,
            "event_type": l.event_type,
            "severity": l.severity,
            "metadata": l.metadata_json,
            "created_at": l.created_at,
        }
        for l in logs
    ]

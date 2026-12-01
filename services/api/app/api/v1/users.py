from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.db.models import AdminUser, AuditLog, EnvironmentScene, Subscription, User, UserPreference, UserProfile
from app.db.session import get_db
from app.schemas.all import UserPreferenceUpdate, UserProfileUpdate

router = APIRouter(prefix="/users", tags=["users"])


@router.get("/me")
async def get_me(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    profile = await db.scalar(select(UserProfile).where(UserProfile.user_id == user.id))
    prefs = await db.scalar(select(UserPreference).where(UserPreference.user_id == user.id))
    sub = await db.scalar(select(Subscription).where(Subscription.user_id == user.id))
    admin = await db.scalar(
        select(AdminUser).where(AdminUser.user_id == user.id, AdminUser.is_active.is_(True))
    )
    return {
        "id": user.id,
        "email": user.email,
        "is_email_verified": user.is_email_verified,
        "is_admin": bool(admin),
        "profile": {
            "display_name": profile.display_name if profile else "Friend",
            "bio": profile.bio if profile else None,
            "timezone": profile.timezone if profile else "UTC",
        },
        "preferences": {
            "language": prefs.language if prefs else "uz",
            "theme": prefs.theme if prefs else "dark",
            "memory_enabled": prefs.memory_enabled if prefs else True,
            "auto_save_memory": prefs.auto_save_memory if prefs else True,
            "low_power_3d": prefs.low_power_3d if prefs else False,
            "voice_autoplay": prefs.voice_autoplay if prefs else True,
            "active_scene_code": prefs.active_scene_code if prefs else "spring_morning",
            "auto_season_time": prefs.auto_season_time if prefs else False,
        },
        "subscription": {
            "plan": sub.plan if sub else "free",
            "status": sub.status if sub else "active",
            "monthly_message_limit": sub.monthly_message_limit if sub else 300,
            "monthly_voice_seconds_limit": sub.monthly_voice_seconds_limit if sub else 600,
        },
    }


@router.patch("/me/profile")
async def update_profile(
    payload: UserProfileUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    profile = await db.scalar(select(UserProfile).where(UserProfile.user_id == user.id))
    if not profile:
        profile = UserProfile(user_id=user.id, display_name="Friend")
        db.add(profile)
    if payload.display_name is not None:
        profile.display_name = payload.display_name.strip()
    if payload.bio is not None:
        profile.bio = payload.bio.strip()
    if payload.timezone is not None:
        profile.timezone = payload.timezone.strip()
    await db.commit()
    return {
        "display_name": profile.display_name,
        "bio": profile.bio,
        "timezone": profile.timezone,
    }


@router.patch("/me/preferences")
async def update_preferences(
    payload: UserPreferenceUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    prefs = await db.scalar(select(UserPreference).where(UserPreference.user_id == user.id))
    if not prefs:
        prefs = UserPreference(user_id=user.id)
        db.add(prefs)

    if payload.active_scene_code is not None:
        scene = await db.scalar(
            select(EnvironmentScene).where(
                EnvironmentScene.code == payload.active_scene_code,
                EnvironmentScene.is_enabled.is_(True),
            )
        )
        if not scene:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Selected environment scene does not exist or is disabled",
            )
        prefs.active_scene_code = payload.active_scene_code

    for field in [
        "language",
        "theme",
        "memory_enabled",
        "auto_save_memory",
        "low_power_3d",
        "voice_autoplay",
        "auto_season_time",
    ]:
        val = getattr(payload, field)
        if val is not None:
            setattr(prefs, field, val)

    await db.commit()
    return {
        "language": prefs.language,
        "theme": prefs.theme,
        "memory_enabled": prefs.memory_enabled,
        "auto_save_memory": prefs.auto_save_memory,
        "low_power_3d": prefs.low_power_3d,
        "voice_autoplay": prefs.voice_autoplay,
        "active_scene_code": prefs.active_scene_code,
        "auto_season_time": prefs.auto_season_time,
    }


@router.delete("/me")
async def delete_account(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    db.add(
        AuditLog(
            actor_user_id=None,
            event_type="account_deleted",
            severity="info",
            metadata_json={"deleted_user_id": user.id},
        )
    )
    await db.delete(user)
    await db.commit()
    return {"deleted": True}

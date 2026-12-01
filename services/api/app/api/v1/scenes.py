from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.db.models import EnvironmentScene, User
from app.db.session import get_db

router = APIRouter(prefix="/scenes", tags=["scenes"])


@router.get("")
async def list_scenes(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    rows = (
        await db.scalars(
            select(EnvironmentScene)
            .where(EnvironmentScene.is_enabled.is_(True))
            .order_by(EnvironmentScene.season, EnvironmentScene.time_of_day)
        )
    ).all()
    return [
        {
            "id": s.id,
            "code": s.code,
            "season": s.season,
            "time_of_day": s.time_of_day,
            "title_uz": s.title_uz,
            "title_ru": s.title_ru,
            "title_en": s.title_en,
            "sky_top_hex": s.sky_top_hex,
            "sky_bottom_hex": s.sky_bottom_hex,
            "ambient_light_hex": s.ambient_light_hex,
            "particle_type": s.particle_type,
            "ambience_audio_key": s.ambience_audio_key,
            "is_premium": s.is_premium,
        }
        for s in rows
    ]

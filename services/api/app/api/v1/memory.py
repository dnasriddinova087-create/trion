from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.db.models import User, UserMemory
from app.db.session import get_db
from app.schemas.all import MemoryCreateRequest, MemoryUpdateRequest

router = APIRouter(prefix="/memories", tags=["memory"])


@router.get("")
async def list_memories(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    rows = (
        await db.scalars(
            select(UserMemory)
            .where(UserMemory.user_id == user.id)
            .order_by(desc(UserMemory.updated_at))
        )
    ).all()
    return [
        {
            "id": m.id,
            "category": m.category,
            "content": m.content,
            "source_scope": m.source_scope,
            "user_consented": m.user_consented,
            "is_active": m.is_active,
            "created_at": m.created_at,
            "updated_at": m.updated_at,
        }
        for m in rows
    ]


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_memory(
    payload: MemoryCreateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    mem = UserMemory(
        user_id=user.id,
        category=payload.category,
        content=payload.content.strip(),
        source_scope=payload.source_scope,
        user_consented=payload.user_consented,
        is_active=True,
    )
    db.add(mem)
    await db.commit()
    await db.refresh(mem)
    return {
        "id": mem.id,
        "category": mem.category,
        "content": mem.content,
        "source_scope": mem.source_scope,
        "user_consented": mem.user_consented,
        "is_active": mem.is_active,
    }


@router.patch("/{memory_id}")
async def update_memory(
    memory_id: str,
    payload: MemoryUpdateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    mem = await db.scalar(
        select(UserMemory).where(UserMemory.id == memory_id, UserMemory.user_id == user.id)
    )
    if not mem:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Memory not found")
    if payload.category is not None:
        mem.category = payload.category
    if payload.content is not None:
        mem.content = payload.content.strip()
    if payload.is_active is not None:
        mem.is_active = payload.is_active
    await db.commit()
    return {
        "id": mem.id,
        "category": mem.category,
        "content": mem.content,
        "is_active": mem.is_active,
    }


@router.delete("/{memory_id}")
async def delete_memory(
    memory_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    mem = await db.scalar(
        select(UserMemory).where(UserMemory.id == memory_id, UserMemory.user_id == user.id)
    )
    if not mem:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Memory not found")
    await db.delete(mem)
    await db.commit()
    return {"deleted": True}

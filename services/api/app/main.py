from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.api.v1 import admin, auth, characters, chat, memory, private_mode, scenes, users, voice
from app.core.config import get_settings
from app.core.middleware import SecurityHeadersMiddleware
from app.core.rate_limit import rate_limit_dependency
from app.db.base import Base
from app.db.seed import seed_global_catalog
from app.db.session import AsyncSessionLocal, engine


@asynccontextmanager
async def lifespan(app: FastAPI):
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    async with AsyncSessionLocal() as db:
        await seed_global_catalog(db)
    yield
    await engine.dispose()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.trion_app_name,
        version="1.0.0",
        description="TRION — Two Friends. One You. Dual-Companion AI Platform API.",
        lifespan=lifespan,
    )

    app.add_middleware(SecurityHeadersMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )

    @app.get("/health", tags=["health"])
    async def health_check() -> dict:
        db_ok = True
        try:
            async with AsyncSessionLocal() as db:
                await db.execute(text("SELECT 1"))
        except Exception:
            db_ok = False
        return {
            "status": "ok" if db_ok else "degraded",
            "database": "connected" if db_ok else "error",
            "ai_provider": settings.effective_ai_mode,
            "ai_is_mock": settings.effective_ai_mode == "mock",
            "voice_provider": settings.effective_voice_mode,
            "voice_is_mock": settings.effective_voice_mode == "mock",
        }

    api_deps = [Depends(rate_limit_dependency)]
    app.include_router(auth.router, prefix="/api/v1", dependencies=api_deps)
    app.include_router(users.router, prefix="/api/v1", dependencies=api_deps)
    app.include_router(characters.router, prefix="/api/v1", dependencies=api_deps)
    app.include_router(chat.router, prefix="/api/v1", dependencies=api_deps)
    app.include_router(private_mode.router, prefix="/api/v1", dependencies=api_deps)
    app.include_router(memory.router, prefix="/api/v1", dependencies=api_deps)
    app.include_router(voice.router, prefix="/api/v1", dependencies=api_deps)
    app.include_router(scenes.router, prefix="/api/v1", dependencies=api_deps)
    app.include_router(admin.router, prefix="/api/v1", dependencies=api_deps)

    return app


app = create_app()

import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.rate_limit import auth_rate_limit_dependency
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    verify_password,
)
from app.db.models import AdminUser, AuditLog, User, UserPreference, UserProfile
from app.db.seed import provision_user_companions
from app.db.session import get_db
from app.schemas.all import (
    LoginRequest,
    PasswordResetConfirmRequest,
    PasswordResetRequest,
    RefreshRequest,
    RegisterRequest,
    TokenResponse,
    VerifyEmailRequest,
)

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/register", response_model=TokenResponse, dependencies=[Depends(auth_rate_limit_dependency)])
async def register(payload: RegisterRequest, db: AsyncSession = Depends(get_db)) -> TokenResponse:
    email_norm = payload.email.lower().strip()
    existing = await db.scalar(select(User).where(User.email == email_norm))
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists",
        )

    verify_token = secrets.token_urlsafe(24)
    user = User(
        email=email_norm,
        password_hash=hash_password(payload.password),
        is_active=True,
        is_email_verified=False,
        email_verify_token=verify_token,
    )
    db.add(user)
    await db.flush()

    db.add(UserProfile(user_id=user.id, display_name=payload.display_name.strip()))
    db.add(UserPreference(user_id=user.id, language=payload.language, theme="dark"))
    await provision_user_companions(db, user.id)
    db.add(
        AuditLog(
            actor_user_id=user.id,
            event_type="user_registered",
            severity="info",
            metadata_json={"language": payload.language},
        )
    )
    await db.commit()

    return TokenResponse(
        access_token=create_access_token(user.id, role="user"),
        refresh_token=create_refresh_token(user.id, role="user"),
        is_admin=False,
    )


@router.post("/login", response_model=TokenResponse, dependencies=[Depends(auth_rate_limit_dependency)])
async def login(payload: LoginRequest, db: AsyncSession = Depends(get_db)) -> TokenResponse:
    email_norm = payload.email.lower().strip()
    user = await db.scalar(select(User).where(User.email == email_norm))
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is deactivated",
        )

    admin = await db.scalar(
        select(AdminUser).where(AdminUser.user_id == user.id, AdminUser.is_active.is_(True))
    )
    role = admin.role if admin else "user"
    db.add(AuditLog(actor_user_id=user.id, event_type="user_login", severity="info", metadata_json={}))
    await db.commit()

    return TokenResponse(
        access_token=create_access_token(user.id, role=role),
        refresh_token=create_refresh_token(user.id, role=role),
        is_admin=bool(admin),
    )


@router.post("/refresh", response_model=TokenResponse)
async def refresh_token(payload: RefreshRequest, db: AsyncSession = Depends(get_db)) -> TokenResponse:
    decoded = decode_token(payload.refresh_token)
    if not decoded or decoded.get("type") != "refresh":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token")
    user_id = decoded.get("sub")
    user = await db.scalar(select(User).where(User.id == user_id, User.is_active.is_(True)))
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not active")
    admin = await db.scalar(
        select(AdminUser).where(AdminUser.user_id == user.id, AdminUser.is_active.is_(True))
    )
    role = admin.role if admin else "user"
    return TokenResponse(
        access_token=create_access_token(user.id, role=role),
        refresh_token=create_refresh_token(user.id, role=role),
        is_admin=bool(admin),
    )


@router.post("/verify-email")
async def verify_email(payload: VerifyEmailRequest, db: AsyncSession = Depends(get_db)) -> dict:
    user = await db.scalar(select(User).where(User.email_verify_token == payload.token))
    if not user:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid verification token")
    user.is_email_verified = True
    user.email_verify_token = None
    await db.commit()
    return {"verified": True}


@router.post("/password-reset/request", dependencies=[Depends(auth_rate_limit_dependency)])
async def request_password_reset(
    payload: PasswordResetRequest, db: AsyncSession = Depends(get_db)
) -> dict:
    user = await db.scalar(select(User).where(User.email == payload.email.lower().strip()))
    if user:
        user.password_reset_token = secrets.token_urlsafe(24)
        user.password_reset_expires_at = datetime.now(timezone.utc) + timedelta(minutes=30)
        db.add(
            AuditLog(
                actor_user_id=user.id,
                event_type="password_reset_requested",
                severity="info",
                metadata_json={},
            )
        )
        await db.commit()
    # Always return generic message to avoid email enumeration
    return {"message": "If an account exists for that email, reset instructions were prepared."}


@router.post("/password-reset/confirm", dependencies=[Depends(auth_rate_limit_dependency)])
async def confirm_password_reset(
    payload: PasswordResetConfirmRequest, db: AsyncSession = Depends(get_db)
) -> dict:
    now = datetime.now(timezone.utc)
    user = await db.scalar(select(User).where(User.password_reset_token == payload.token))
    if not user or not user.password_reset_expires_at:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or expired token")
    expires = user.password_reset_expires_at
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=timezone.utc)
    if expires < now:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Reset token expired")
    user.password_hash = hash_password(payload.new_password)
    user.password_reset_token = None
    user.password_reset_expires_at = None
    await db.commit()
    return {"password_updated": True}

import asyncio
import os
from pathlib import Path
import sys

import pytest
from httpx import ASGITransport, AsyncClient

API_ROOT = Path(__file__).resolve().parents[1]
if str(API_ROOT) not in sys.path:
    sys.path.insert(0, str(API_ROOT))

TEST_DB = API_ROOT / "test_trion.db"
os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{TEST_DB.as_posix()}"
os.environ["TRION_ENV"] = "test"
os.environ["AI_PROVIDER"] = "mock"
os.environ["VOICE_PROVIDER"] = "mock"
os.environ["ADMIN_BOOTSTRAP_EMAIL"] = "admin@trion.app"
os.environ["ADMIN_BOOTSTRAP_PASSWORD"] = "AdminStrongPass123!"

from app.core.config import get_settings

get_settings.cache_clear()

from app.db.base import Base
from app.db.seed import seed_global_catalog
from app.db.session import AsyncSessionLocal, engine
from app.main import app


@pytest.fixture(scope="module", autouse=True)
async def setup_test_db():
    if TEST_DB.exists():
        TEST_DB.unlink()
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    async with AsyncSessionLocal() as db:
        await seed_global_catalog(db)
    yield
    await engine.dispose()
    if TEST_DB.exists():
        TEST_DB.unlink()


@pytest.mark.asyncio
async def test_health_and_security_headers():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        res = await client.get("/health")
        assert res.status_code == 200
        body = res.json()
        assert body["status"] == "ok"
        assert body["ai_is_mock"] is True
        assert res.headers["x-content-type-options"] == "nosniff"
        assert res.headers["x-frame-options"] == "DENY"


@pytest.mark.asyncio
async def test_full_user_flow_characters_orchestrator_and_private_isolation():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # 1. Register user
        reg = await client.post(
            "/api/v1/auth/register",
            json={
                "email": "dilfuza@trion.app",
                "password": "StrongUserPass123!",
                "display_name": "Dilfuza",
                "language": "uz",
            },
        )
        assert reg.status_code == 200
        token = reg.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        # 2. Fetch unnamed characters
        chars_res = await client.get("/api/v1/characters", headers=headers)
        assert chars_res.status_code == 200
        chars = chars_res.json()
        assert len(chars) == 2
        assert chars[0]["is_named"] is False
        assert chars[1]["is_named"] is False

        # 3. Reject identical character names
        bad_name = await client.post(
            "/api/v1/characters/name",
            headers=headers,
            json={"male_name": "Ali", "female_name": "ali"},
        )
        assert bad_name.status_code == 422

        # 4. Name companions properly
        named_res = await client.post(
            "/api/v1/characters/name",
            headers=headers,
            json={"male_name": "Amir", "female_name": "Laylo"},
        )
        assert named_res.status_code == 200
        named = named_res.json()
        assert named[0]["custom_name"] == "Amir"
        assert named[1]["custom_name"] == "Laylo"
        male_id = named[0]["id"]
        female_id = named[1]["id"]

        # 5. Dual companion orchestrated turn
        turn_res = await client.post(
            "/api/v1/chat/turn",
            headers=headers,
            json={"content": "Bugun juda charchadim, biroz suhbatlashamizmi?", "mode": "friends"},
        )
        assert turn_res.status_code == 200
        turn_data = turn_res.json()
        conv_id = turn_data["conversation_id"]
        assert len(turn_data["turns"]) == 2
        t1, t2 = turn_data["turns"]
        assert t1["speaker_name"] != t2["speaker_name"]
        assert t1["content"] != t2["content"]
        assert len(t1["visemes"]) > 0

        # 6. Natural language Private Mode detection (both female and male targets)
        priv_detect = await client.post(
            "/api/v1/chat/turn",
            headers=headers,
            json={
                "conversation_id": conv_id,
                "content": "Laylo, senga aytadigan sirim bor.",
                "mode": "friends",
            },
        )
        assert priv_detect.status_code == 200
        assert priv_detect.json()["private_mode_triggered"] is True
        assert priv_detect.json()["private_target_character_id"] == female_id

        # Telling female to cover her ears routes Private Mode to male
        priv_detect_male = await client.post(
            "/api/v1/chat/turn",
            headers=headers,
            json={
                "conversation_id": conv_id,
                "content": "Laylo, qulog'ingni yopib tur.",
                "mode": "friends",
            },
        )
        assert priv_detect_male.status_code == 200
        assert priv_detect_male.json()["private_mode_triggered"] is True
        assert priv_detect_male.json()["private_target_character_id"] == male_id

        # 7. Start isolated Private Mode session
        priv_start = await client.post(
            "/api/v1/private/start",
            headers=headers,
            json={"allowed_character_id": female_id, "save_history": False},
        )
        assert priv_start.status_code == 200
        priv_id = priv_start.json()["private_conversation_id"]
        assert priv_start.json()["excluded_character_id"] == male_id

        secret_phrase = "SUPER_SECRET_CONFIDENTIAL_CODE_998"
        priv_msg = await client.post(
            "/api/v1/private/message",
            headers=headers,
            json={"private_conversation_id": priv_id, "content": secret_phrase},
        )
        assert priv_msg.status_code == 200
        assert priv_msg.json()["turn"]["character_id"] == female_id

        # 8. Verify excluded character CANNOT read private messages (403)
        leak_attempt = await client.get(
            f"/api/v1/private/{priv_id}/messages",
            params={"character_id": male_id},
            headers=headers,
        )
        assert leak_attempt.status_code == 403

        # Allowed character CAN read
        allowed_read = await client.get(
            f"/api/v1/private/{priv_id}/messages",
            params={"character_id": female_id},
            headers=headers,
        )
        assert allowed_read.status_code == 200
        assert any(secret_phrase in m["content"] for m in allowed_read.json())

        # Shared conversation must NEVER contain secret_phrase
        shared_msgs = await client.get(
            f"/api/v1/chat/conversations/{conv_id}/messages",
            headers=headers,
        )
        assert shared_msgs.status_code == 200
        assert all(secret_phrase not in m["content"] for m in shared_msgs.json())

        # End private mode & wipe transient history
        priv_end = await client.post(
            "/api/v1/private/end",
            headers=headers,
            json={"private_conversation_id": priv_id, "delete_history": True},
        )
        assert priv_end.status_code == 200
        assert priv_end.json()["history_deleted"] is True

        # 9. Scenes (8) & Outfits safety check
        scenes_res = await client.get("/api/v1/scenes", headers=headers)
        assert scenes_res.status_code == 200
        assert len(scenes_res.json()) == 8

        bad_outfit = await client.patch(
            f"/api/v1/characters/{male_id}/appearance",
            headers=headers,
            json={"outfit_code": "nonexistent_unapproved_outfit"},
        )
        assert bad_outfit.status_code == 400

        # 10. Neural voice catalog & choreography metadata check
        vcat = await client.get("/api/v1/voice/catalog", headers=headers)
        assert vcat.status_code == 200
        voice_ids = {v["id"] for v in vcat.json()}
        assert "uz-UZ-SardorNeural" in voice_ids
        assert "uz-UZ-MadinaNeural" in voice_ids
        assert "emotion" in t1 and "body_action" in t1 and "gaze_target" in t1

        # 11. Regular user blocked from Admin Panel
        forbidden_admin = await client.get("/api/v1/admin/overview", headers=headers)
        assert forbidden_admin.status_code == 403


@pytest.mark.asyncio
async def test_admin_rbac_and_memory_crud():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        login = await client.post(
            "/api/v1/auth/login",
            json={"email": "admin@trion.app", "password": "AdminStrongPass123!"},
        )
        assert login.status_code == 200
        assert login.json()["is_admin"] is True
        headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

        overview = await client.get("/api/v1/admin/overview", headers=headers)
        assert overview.status_code == 200
        assert overview.json()["privacy_policy_enforced"] is True

        # Memory CRUD
        created = await client.post(
            "/api/v1/memories",
            headers=headers,
            json={"category": "hobby", "content": "Loves night photography", "user_consented": True},
        )
        assert created.status_code == 201
        mem_id = created.json()["id"]

        patched = await client.patch(
            f"/api/v1/memories/{mem_id}",
            headers=headers,
            json={"is_active": False},
        )
        assert patched.status_code == 200
        assert patched.json()["is_active"] is False

        deleted = await client.delete(f"/api/v1/memories/{mem_id}", headers=headers)
        assert deleted.status_code == 200

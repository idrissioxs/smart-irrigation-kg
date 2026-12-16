import os
import tempfile

_tmp = tempfile.mkdtemp()
os.environ.update({
    "ENV": "test",
    "DATABASE_URL": f"sqlite:///{_tmp}/test.db",
    "JWT_SECRET": "test-secret-test-secret-test-secret-123",
    "SIMULATOR_ENABLED": "false",
    "ANTHROPIC_API_KEY": "",
})

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.database import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(autouse=True)
def fresh_db():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    yield


@pytest.fixture
def db():
    s = SessionLocal()
    yield s
    s.close()


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


def register(c: TestClient, email="farmer@example.kg", password="Secret123"):
    r = c.post("/api/auth/register", json={"email": email, "password": password, "full_name": "Тест Фермер"})
    assert r.status_code == 201, r.text
    return r.json()


FIELD = {"name": "Тестовое поле", "crop": "potato", "soil_type": "loam", "area_ha": 10, "latitude": 42.85,
         "longitude": 74.3, "irrigation_method": "furrow", "flow_rate_m3h": 300}


@pytest.fixture
def demo_user_settings(client):
    """Registered user switched to demo weather (no network in tests)."""
    register(client)
    r = client.put("/api/users/me/settings", json={"weather_mode": "demo"})
    assert r.status_code == 200
    return r.json()

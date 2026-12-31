import os
from pathlib import Path
from uuid import uuid4

# Importing the app starts monitoring. Tests must not send events.
os.environ.pop("SENTRY_DSN", None)

import pytest
from alembic import command
from alembic.config import Config
from audio_practice.main import create_app
from audio_practice.seed import DEMO_MANIFEST, seed_catalog
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.schema import CreateSchema, DropSchema


# Nx loads the local .env file, so tests start without optional providers.
PROVIDER_SETTINGS = (
    "DISCOGS_TOKEN",
    "TINYASR_COMMAND",
    "TINYASR_MODEL",
    "TINYASR_VAD",
)


@pytest.fixture(autouse=True)
def without_local_providers(monkeypatch):
    for name in PROVIDER_SETTINGS:
        monkeypatch.delenv(name, raising=False)


@pytest.fixture
def catalog(tmp_path, monkeypatch):
    test_database_url = os.environ.get("TEST_DATABASE_URL")
    if not test_database_url:
        pytest.skip("Set TEST_DATABASE_URL to a dedicated PostgreSQL database")

    schema = "catalog_test_" + uuid4().hex
    admin_engine = create_engine(test_database_url)
    db_url = make_url(test_database_url).update_query_dict(
        {"options": f"-csearch_path={schema}"}
    )
    db_url = db_url.render_as_string(hide_password=False)
    with admin_engine.begin() as connection:
        connection.execute(CreateSchema(schema))

    monkeypatch.setenv("DATABASE_URL", db_url)
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    engine = create_engine(db_url)
    try:
        command.upgrade(config, "head")
        command.check(config)
        seed_catalog(DEMO_MANIFEST, db_url, tmp_path)
        with TestClient(
            create_app(db_url, tmp_path), base_url="https://testserver"
        ) as client:
            yield client, engine, tmp_path, db_url
    finally:
        engine.dispose()
        with admin_engine.begin() as connection:
            connection.execute(DropSchema(schema, cascade=True))
        admin_engine.dispose()

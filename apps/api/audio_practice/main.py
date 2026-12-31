from contextlib import asynccontextmanager
from pathlib import Path
from typing import AsyncIterator, Optional

from fastapi import FastAPI
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from .auth import auth_router, session_auth
from .catalog import catalog_router
from .config import database_url, media_directory
from .monitoring import start_monitoring
from .uploads import uploads_router


def create_app(
    db_url: Optional[str] = None, media_root: Optional[Path] = None
) -> FastAPI:
    # Hidden parameters keep row values out of error messages.
    engine = create_engine(
        db_url or database_url(), pool_pre_ping=True, hide_parameters=True
    )

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        try:
            yield
        finally:
            engine.dispose()

    app = FastAPI(title="Audio Practice", version="0.1.0", lifespan=lifespan)
    sessions = sessionmaker(engine)
    recordings = media_root or media_directory()
    require_user = session_auth(sessions)
    app.include_router(catalog_router(sessions, recordings))
    app.include_router(auth_router(sessions, require_user))
    app.include_router(uploads_router(sessions, recordings, require_user))
    return app


start_monitoring("api")
app = create_app()

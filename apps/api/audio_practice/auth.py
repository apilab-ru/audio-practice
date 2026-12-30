import os
from datetime import datetime, timedelta, timezone
from hashlib import sha256
from secrets import token_urlsafe
from typing import Callable
from uuid import uuid4

from fastapi import APIRouter, HTTPException, Request, Response
from google.auth.exceptions import GoogleAuthError, TransportError
from google.auth.transport.requests import Request as GoogleRequest
from google.oauth2.id_token import verify_oauth2_token
from pydantic import Field
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import sessionmaker

from .contracts import CatalogError, CatalogModel
from .models import LoginSession, User

COOKIE = "__Host-audio-practice"
SESSION_LIFETIME = timedelta(days=7)
CSRF_HEADER = "X-Audio-Practice"


class Credential(CatalogModel):
    credential: str = Field(min_length=1, max_length=4096)


class CurrentUser(CatalogModel):
    user_id: str


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def request_token_digest(request: Request) -> str:
    return sha256(request.cookies.get(COOKIE, "").encode()).hexdigest()


def require_same_origin(request: Request) -> None:
    origin = os.environ.get("PUBLIC_WEB_ORIGIN")
    if (
        not origin
        or request.headers.get("Origin") != origin
        or request.headers.get(CSRF_HEADER) != "1"
    ):
        raise HTTPException(403, "Request origin could not be verified")


def verify_google_credential(credential: str) -> str:
    client_id = os.environ.get("GOOGLE_CLIENT_ID")
    if not client_id:
        raise HTTPException(503, "Google sign-in is unavailable")

    try:
        subject = verify_oauth2_token(
            credential, GoogleRequest(), audience=client_id
        ).get("sub")
    except TransportError as error:
        raise HTTPException(503, "Google sign-in is unavailable") from error
    except (ValueError, GoogleAuthError) as error:
        raise HTTPException(401, "Invalid Google credential") from error

    if not isinstance(subject, str) or not subject:
        raise HTTPException(401, "Invalid Google credential")

    return subject


def session_auth(sessions: sessionmaker) -> Callable[[Request], str]:
    def require_user(request: Request) -> str:
        with sessions() as session:
            user_id = session.scalar(
                select(LoginSession.user_id).where(
                    LoginSession.token_digest == request_token_digest(request),
                    LoginSession.expires_at > utc_now(),
                )
            )
        if user_id is None:
            raise HTTPException(401, "Sign in to manage uploads")

        return user_id

    return require_user


def auth_router(
    sessions: sessionmaker, require_user: Callable[[Request], str]
) -> APIRouter:
    router = APIRouter(prefix="/auth")

    @router.post("/google", operation_id="signIn")
    def sign_in(
        payload: Credential, request: Request, response: Response
    ) -> CurrentUser:
        require_same_origin(request)
        subject = verify_google_credential(payload.credential)
        token = token_urlsafe(32)
        now = utc_now()
        with sessions.begin() as session:
            user_id = session.scalar(
                insert(User)
                .values(id=str(uuid4()), google_sub=subject, created_at=now)
                .on_conflict_do_nothing(index_elements=[User.google_sub])
                .returning(User.id)
            )
            if user_id is None:
                user_id = session.scalar(
                    select(User.id).where(User.google_sub == subject)
                )

            session.execute(delete(LoginSession).where(LoginSession.expires_at <= now))
            session.execute(
                delete(LoginSession).where(
                    LoginSession.token_digest == request_token_digest(request)
                )
            )
            session.add(
                LoginSession(
                    user_id=user_id,
                    token_digest=sha256(token.encode()).hexdigest(),
                    expires_at=now + SESSION_LIFETIME,
                )
            )

        response.set_cookie(
            COOKIE,
            token,
            max_age=int(SESSION_LIFETIME.total_seconds()),
            secure=True,
            httponly=True,
            samesite="lax",
            path="/",
        )
        response.headers["Cache-Control"] = "no-store"
        return CurrentUser(user_id=user_id)

    @router.get(
        "/me", operation_id="getCurrentUser", responses={401: {"model": CatalogError}}
    )
    def current_user(request: Request, response: Response) -> CurrentUser:
        response.headers["Cache-Control"] = "no-store"
        return CurrentUser(user_id=require_user(request))

    @router.post("/logout", operation_id="signOut", status_code=204)
    def sign_out(request: Request) -> Response:
        require_same_origin(request)
        with sessions.begin() as session:
            session.execute(
                delete(LoginSession).where(
                    LoginSession.token_digest == request_token_digest(request)
                )
            )

        response = Response(status_code=204, headers={"Cache-Control": "no-store"})
        response.delete_cookie(
            COOKIE, secure=True, httponly=True, samesite="lax", path="/"
        )
        return response

    return router

from __future__ import annotations

import time
from collections import defaultdict, deque

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from ..config import get_settings
from ..database import get_db
from ..models import User
from ..schemas import LoginIn, RegisterIn, UserOut
from ..security import create_token, get_current_user, hash_password, verify_password

router = APIRouter(prefix="/api/auth", tags=["auth"])

# Simple in-process brute-force protection (per IP+email). Use a shared store (Redis) when scaling out.
_ATTEMPTS: dict[str, deque] = defaultdict(deque)
MAX_ATTEMPTS, WINDOW_S = 10, 15 * 60


def _throttle(key: str) -> None:
    q, now = _ATTEMPTS[key], time.monotonic()
    while q and now - q[0] > WINDOW_S:
        q.popleft()
    if len(q) >= MAX_ATTEMPTS:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Слишком много попыток входа. Попробуйте позже.")
    q.append(now)


def _set_cookie(resp: Response, token: str) -> None:
    s = get_settings()
    resp.set_cookie(s.cookie_name, token, httponly=True, secure=s.cookie_secure or s.is_production,
                    samesite="lax", max_age=s.jwt_expire_minutes * 60, path="/")


@router.post("/register", response_model=UserOut, status_code=201)
def register(data: RegisterIn, response: Response, db: Session = Depends(get_db)):
    email = data.email.lower()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(status.HTTP_409_CONFLICT, "Пользователь с таким email уже существует")
    user = User(email=email, password_hash=hash_password(data.password), full_name=data.full_name.strip(),
                region=data.region, phone=data.phone, role="farmer",
                settings={"weather_mode": "live", "notify_irrigation": True, "notify_anomaly": True,
                          "notify_sensor": True, "notify_weather": True})
    db.add(user)
    db.commit()
    _set_cookie(response, create_token(user.id))
    return user


@router.post("/login", response_model=UserOut)
def login(data: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)):
    email = data.email.lower()
    _throttle(f"{request.client.host if request.client else '?'}:{email}")
    user = db.query(User).filter(User.email == email).first()
    if not user or not verify_password(data.password, user.password_hash) or not user.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Неверный email или пароль")
    _set_cookie(response, create_token(user.id))
    return user


@router.post("/token")
def token(data: LoginIn, request: Request, db: Session = Depends(get_db)):
    """Bearer token for API clients / mobile apps."""
    email = data.email.lower()
    _throttle(f"{request.client.host if request.client else '?'}:{email}")
    user = db.query(User).filter(User.email == email).first()
    if not user or not verify_password(data.password, user.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Неверный email или пароль")
    return {"access_token": create_token(user.id), "token_type": "bearer"}


@router.post("/logout", status_code=204)
def logout(response: Response):
    response.delete_cookie(get_settings().cookie_name, path="/")


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return user

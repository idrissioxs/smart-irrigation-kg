from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import ChatMessage, User
from ..schemas import PasswordChange, SettingsUpdate, UserOut, UserUpdate
from ..security import get_current_user, hash_password, require_role, verify_password
from ..seed import reset_demo

router = APIRouter(prefix="/api", tags=["users"])


@router.patch("/users/me", response_model=UserOut)
def update_me(data: UserUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    for k, v in data.model_dump(exclude_unset=True).items():
        setattr(user, k, v)
    db.commit()
    return user


@router.put("/users/me/settings", response_model=UserOut)
def update_settings(data: SettingsUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    user.settings = {**(user.settings or {}), **data.model_dump(exclude_unset=True, exclude_none=True)}
    db.commit()
    return user


@router.post("/users/me/password", status_code=204)
def change_password(data: PasswordChange, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if user.is_demo:
        raise HTTPException(403, "Пароль демо-аккаунта изменить нельзя")
    if not verify_password(data.current_password, user.password_hash):
        raise HTTPException(400, "Текущий пароль неверен")
    if not any(c.isdigit() for c in data.new_password) or not any(c.isalpha() for c in data.new_password):
        raise HTTPException(422, "Пароль должен содержать буквы и цифры")
    user.password_hash = hash_password(data.new_password)
    db.commit()


@router.delete("/users/me", status_code=204)
def delete_me(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if user.is_demo:
        raise HTTPException(403, "Демо-аккаунт удалить нельзя")
    db.delete(user)
    db.commit()


@router.get("/users", response_model=list[UserOut])
def list_users(_: User = Depends(require_role("admin")), db: Session = Depends(get_db)):
    return db.query(User).order_by(User.id).all()


@router.post("/demo/reset", status_code=204)
def demo_reset(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not user.is_demo:
        raise HTTPException(403, "Сброс доступен только для демо-аккаунта")
    db.query(ChatMessage).filter(ChatMessage.user_id == user.id).delete()
    reset_demo(db, user)

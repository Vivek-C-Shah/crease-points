from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..models import User
from ..schemas import MeUpdate, OtpStart, OtpVerify, TokenOut, UserOut
from ..security import create_access_token, current_user, normalize_phone
from ..services import otp

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/otp/start")
def otp_start(body: OtpStart, db: Session = Depends(get_db)):
    phone = normalize_phone(body.phone)
    code = otp.start(db, phone)
    out = {"phone": phone, "sent": True}
    if settings.otp_provider == "dev" and settings.otp_dev_echo:
        out["dev_code"] = code
    return out


@router.post("/otp/verify", response_model=TokenOut)
def otp_verify(body: OtpVerify, db: Session = Depends(get_db)):
    phone = normalize_phone(body.phone)
    otp.verify(db, phone, body.code)
    user = db.scalar(select(User).where(User.phone == phone))
    if not user:
        user = User(phone=phone, name=body.name)
        db.add(user)
    elif body.name and not user.name:
        user.name = body.name
    db.commit()
    return TokenOut(access_token=create_access_token(user.id), user=UserOut.model_validate(user))


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(current_user)):
    return user


@router.patch("/me", response_model=UserOut)
def update_me(body: MeUpdate, user: User = Depends(current_user), db: Session = Depends(get_db)):
    user = db.merge(user)
    user.name = body.name
    db.commit()
    return user

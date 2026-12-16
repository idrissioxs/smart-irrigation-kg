"""Pydantic request/response schemas with validation."""
from __future__ import annotations

from datetime import date, datetime, timezone
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, PlainSerializer, field_validator

from .agronomy import CROPS, IRRIGATION_METHODS, SENSOR_TYPES, SOILS


def _ser_dt(d: datetime | None) -> str | None:
    if d is None:
        return None
    if d.tzinfo is None:
        d = d.replace(tzinfo=timezone.utc)
    return d.isoformat().replace("+00:00", "Z")


UTCDateTime = Annotated[datetime, PlainSerializer(_ser_dt, return_type=str | None)]


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---- auth / users -------------------------------------------------------------

class RegisterIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=2, max_length=120)
    region: str | None = Field(default=None, max_length=80)
    phone: str | None = Field(default=None, max_length=40)

    @field_validator("password")
    @classmethod
    def strong(cls, v: str) -> str:
        if not any(c.isdigit() for c in v) or not any(c.isalpha() for c in v):
            raise ValueError("Пароль должен содержать буквы и цифры")
        return v


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class UserOut(ORM):
    id: int
    email: str
    full_name: str
    role: str
    phone: str | None
    region: str | None
    language: str
    settings: dict[str, Any]
    is_demo: bool
    created_at: UTCDateTime


class UserUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    phone: str | None = Field(default=None, max_length=40)
    region: str | None = Field(default=None, max_length=80)
    language: Literal["ru", "ky", "en"] | None = None


class SettingsUpdate(BaseModel):
    weather_mode: Literal["live", "demo"] | None = None
    notify_irrigation: bool | None = None
    notify_anomaly: bool | None = None
    notify_sensor: bool | None = None
    notify_weather: bool | None = None


class PasswordChange(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


# ---- fields -------------------------------------------------------------------

class FieldBase(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    crop: str
    soil_type: str
    area_ha: float = Field(gt=0, le=10000)
    latitude: float = Field(ge=39.0, le=43.5, description="Кыргызстан: 39.2–43.3")
    longitude: float = Field(ge=69.0, le=80.5, description="Кыргызстан: 69.2–80.3")
    region: str | None = Field(default=None, max_length=80)
    planting_date: date | None = None
    irrigation_method: Literal["furrow", "sprinkler", "drip"] = "furrow"
    flow_rate_m3h: float = Field(default=50, gt=0, le=5000)
    baseline_interval_days: int = Field(default=7, ge=1, le=60)
    baseline_depth_mm: float = Field(default=80, gt=0, le=300)
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("crop")
    @classmethod
    def _crop(cls, v: str) -> str:
        if v not in CROPS:
            raise ValueError(f"Неизвестная культура. Допустимо: {', '.join(CROPS)}")
        return v

    @field_validator("soil_type")
    @classmethod
    def _soil(cls, v: str) -> str:
        if v not in SOILS:
            raise ValueError(f"Неизвестный тип почвы. Допустимо: {', '.join(SOILS)}")
        return v


class FieldCreate(FieldBase):
    with_simulated_sensors: bool = True


class FieldUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    crop: str | None = None
    soil_type: str | None = None
    area_ha: float | None = Field(default=None, gt=0, le=10000)
    latitude: float | None = Field(default=None, ge=39.0, le=43.5)
    longitude: float | None = Field(default=None, ge=69.0, le=80.5)
    region: str | None = Field(default=None, max_length=80)
    planting_date: date | None = None
    irrigation_method: Literal["furrow", "sprinkler", "drip"] | None = None
    flow_rate_m3h: float | None = Field(default=None, gt=0, le=5000)
    baseline_interval_days: int | None = Field(default=None, ge=1, le=60)
    baseline_depth_mm: float | None = Field(default=None, gt=0, le=300)
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("crop")
    @classmethod
    def _crop(cls, v):
        if v is not None and v not in CROPS:
            raise ValueError("Неизвестная культура")
        return v

    @field_validator("soil_type")
    @classmethod
    def _soil(cls, v):
        if v is not None and v not in SOILS:
            raise ValueError("Неизвестный тип почвы")
        return v


class FieldOut(ORM):
    id: int
    name: str
    crop: str
    soil_type: str
    area_ha: float
    latitude: float
    longitude: float
    region: str | None
    planting_date: date | None
    irrigation_method: str
    flow_rate_m3h: float
    baseline_interval_days: int
    baseline_depth_mm: float
    notes: str | None
    created_at: UTCDateTime


# ---- sensors ------------------------------------------------------------------

class SensorCreate(BaseModel):
    type: str
    name: str = Field(min_length=1, max_length=120)
    is_simulated: bool = False

    @field_validator("type")
    @classmethod
    def _t(cls, v):
        if v not in SENSOR_TYPES:
            raise ValueError(f"Тип датчика: {', '.join(SENSOR_TYPES)}")
        return v


class SensorOut(ORM):
    id: int
    field_id: int
    type: str
    name: str
    device_uid: str
    is_simulated: bool
    last_value: float | None
    last_seen: UTCDateTime | None
    created_at: UTCDateTime


class SensorCreated(SensorOut):
    api_key: str  # shown once


class ReadingOut(ORM):
    ts: UTCDateTime
    value: float
    is_simulated: bool


class DeviceReading(BaseModel):
    value: float
    ts: datetime | None = None


class DeviceIngest(BaseModel):
    device_uid: str = Field(min_length=3, max_length=80)
    readings: list[DeviceReading] = Field(min_length=1, max_length=500)


class SimulatorCommand(BaseModel):
    action: Literal["set_moisture", "start_irrigation", "stop_irrigation", "inject_leak", "clear_faults",
                    "sensor_offline", "tick"]
    value: float | None = None


# ---- irrigation ---------------------------------------------------------------

class IrrigationCreate(BaseModel):
    started_at: datetime
    ended_at: datetime | None = None
    volume_m3: float | None = Field(default=None, ge=0, le=1_000_000)
    notes: str | None = Field(default=None, max_length=1000)


class IrrigationOut(ORM):
    id: int
    field_id: int
    started_at: UTCDateTime
    ended_at: UTCDateTime | None
    planned_volume_m3: float | None
    volume_m3: float | None
    volume_source: str
    recommendation_id: int | None
    notes: str | None


class RecommendationOut(ORM):
    id: int
    field_id: int
    created_at: UTCDateTime
    should_irrigate: bool
    urgency: str
    net_depth_mm: float
    gross_depth_mm: float
    volume_m3: float
    duration_h: float | None
    recommended_start: UTCDateTime | None
    next_check_at: UTCDateTime | None
    summary: str
    details: dict[str, Any]


class AnomalyOut(ORM):
    id: int
    field_id: int
    kind: str
    detected_at: UTCDateTime
    confidence: float
    expected_value: float | None
    actual_value: float | None
    unit: str | None
    estimated_loss_m3: float | None
    status: str
    title: str
    description: str
    details: dict[str, Any]
    is_simulated_data: bool


class AnomalyUpdate(BaseModel):
    status: Literal["open", "acknowledged", "resolved", "false_alarm"]


class NotificationOut(ORM):
    id: int
    field_id: int | None
    type: str
    severity: str
    title: str
    message: str
    link: str | None
    is_read: bool
    created_at: UTCDateTime


class ChatIn(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    field_id: int | None = None

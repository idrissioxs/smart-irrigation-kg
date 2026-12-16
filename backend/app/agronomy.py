"""Agronomic reference data with sources.

All crop and soil parameters come from FAO Irrigation and Drainage Paper No. 56
(Allen, Pereira, Raes & Smith, 1998, "Crop evapotranspiration"):
  * Table 11 - lengths of crop development stages (days)
  * Table 12 - single crop coefficients Kc_ini, Kc_mid, Kc_end
  * Table 19 - soil water characteristics (theta_FC, theta_WP)
  * Table 22 - maximum effective rooting depth Zr and depletion fraction p
Where FAO gives a range we use the midpoint. These are *typical* values; local
calibration (Kyrgyz research institutes, field trials) is recommended.

Application efficiencies: Brouwer C., Prins K., Heibloem M. (1989)
FAO Irrigation Water Management Training Manual No. 4 "Irrigation Scheduling",
indicative field application efficiencies: surface 60 %, sprinkler 75 %, drip 90 %.
"""
from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Crop:
    key: str
    name_ru: str
    name_en: str
    kc_ini: float
    kc_mid: float
    kc_end: float
    # stage lengths in days: initial, development, mid-season, late season
    stages: tuple[int, int, int, int]
    zr_max_m: float  # max effective root depth
    p: float  # depletion fraction for no stress (at ETc ~ 5 mm/day)
    source: str = "FAO-56 Tab. 11, 12, 22"

    @property
    def season_days(self) -> int:
        return sum(self.stages)


CROPS: dict[str, Crop] = {
    c.key: c
    for c in [
        # Potato: Kc 0.50/1.15/0.75; Zr 0.4-0.6; p 0.35; stages 25/30/45/30 (semi-arid)
        Crop("potato", "Картофель", "Potato", 0.50, 1.15, 0.75, (25, 30, 45, 30), 0.5, 0.35),
        # Maize (grain): Kc 0.30/1.20/0.60-0.35 (midpoint 0.475); Zr 1.0-1.7; p 0.55; stages 30/40/50/30
        Crop("maize", "Кукуруза (зерно)", "Maize (grain)", 0.30, 1.20, 0.475, (30, 40, 50, 30), 1.35, 0.55),
        # Spring wheat: Kc 0.30/1.15/0.25-0.4; Zr 1.0-1.5; p 0.55; stages 20/25/60/30
        Crop("wheat", "Пшеница (яровая)", "Wheat (spring)", 0.30, 1.15, 0.325, (20, 25, 60, 30), 1.25, 0.55),
        # Dry beans: Kc 0.40/1.15/0.35; Zr 0.6-0.9; p 0.45; stages 20/30/40/20
        Crop("beans", "Фасоль (сухое зерно)", "Beans (dry)", 0.40, 1.15, 0.35, (20, 30, 40, 20), 0.75, 0.45),
        # Sugar beet: Kc 0.35/1.20/0.70; Zr 0.7-1.2; p 0.55; stages 30/45/90/15
        Crop("sugar_beet", "Сахарная свёкла", "Sugar beet", 0.35, 1.20, 0.70, (30, 45, 90, 15), 0.95, 0.55),
        # Cotton: Kc 0.35/1.175/0.60; Zr 1.0-1.7; p 0.65; stages 30/50/55/45
        Crop("cotton", "Хлопчатник", "Cotton", 0.35, 1.175, 0.60, (30, 50, 55, 45), 1.35, 0.65),
        # Tomato: Kc 0.60/1.15/0.80; Zr 0.7-1.5; p 0.40; stages 30/40/40/25
        Crop("tomato", "Томат", "Tomato", 0.60, 1.15, 0.80, (30, 40, 40, 25), 1.1, 0.40),
        # Onion (dry): Kc 0.70/1.05/0.75; Zr 0.3-0.6; p 0.30; stages 15/25/70/40
        Crop("onion", "Лук (репчатый)", "Onion (dry)", 0.70, 1.05, 0.75, (15, 25, 70, 40), 0.45, 0.30),
        # Alfalfa (hay, averaged cutting effects): Kc 0.40/0.95/0.90; Zr 1.0-2.0; p 0.55
        Crop("alfalfa", "Люцерна (сено)", "Alfalfa (hay)", 0.40, 0.95, 0.90, (10, 30, 150, 10), 1.5, 0.55),
        # Apple orchard, no ground cover: Kc 0.45/0.95/0.70; Zr 1.0-2.0; p 0.50; stages 20/70/90/30
        Crop("apple", "Яблоневый сад", "Apple orchard", 0.45, 0.95, 0.70, (20, 70, 90, 30), 1.5, 0.50),
    ]
}


@dataclass(frozen=True)
class Soil:
    key: str
    name_ru: str
    name_en: str
    theta_fc: float  # m3/m3
    theta_wp: float  # m3/m3
    source: str = "FAO-56 Tab. 19 (midpoints)"

    @property
    def taw_per_m(self) -> float:
        """Total available water per metre of root depth, mm/m."""
        return 1000 * (self.theta_fc - self.theta_wp)


SOILS: dict[str, Soil] = {
    s.key: s
    for s in [
        Soil("sand", "Песок", "Sand", 0.12, 0.045),
        Soil("loamy_sand", "Супесь (песчаная)", "Loamy sand", 0.15, 0.065),
        Soil("sandy_loam", "Супесь", "Sandy loam", 0.23, 0.11),
        Soil("loam", "Суглинок", "Loam", 0.25, 0.12),
        Soil("silt_loam", "Пылеватый суглинок", "Silt loam", 0.29, 0.15),
        Soil("silt", "Пылеватая почва", "Silt", 0.32, 0.17),
        Soil("silty_clay_loam", "Пылевато-глинистый суглинок", "Silty clay loam", 0.335, 0.205),
        Soil("silty_clay", "Пылеватая глина", "Silty clay", 0.36, 0.23),
        Soil("clay", "Глина", "Clay", 0.36, 0.22),
    ]
}

IRRIGATION_METHODS: dict[str, dict] = {
    "furrow": {"name_ru": "Бороздковый (поверхностный)", "name_en": "Furrow (surface)", "efficiency": 0.60},
    "sprinkler": {"name_ru": "Дождевание", "name_en": "Sprinkler", "efficiency": 0.75},
    "drip": {"name_ru": "Капельный", "name_en": "Drip", "efficiency": 0.90},
}
EFFICIENCY_SOURCE = "FAO Irrigation Water Management Training Manual No. 4 (Brouwer et al., 1989)"

SENSOR_TYPES: dict[str, dict] = {
    "soil_moisture": {"name_ru": "Влажность почвы", "unit": "%", "min": 0.0, "max": 60.0,
                       "note": "объёмная влажность, % (м³/м³ × 100)"},
    "temperature": {"name_ru": "Температура", "unit": "°C", "min": -40.0, "max": 60.0},
    "water_flow": {"name_ru": "Расход воды", "unit": "м³/ч", "min": 0.0, "max": 2000.0},
    "water_level": {"name_ru": "Уровень воды", "unit": "см", "min": 0.0, "max": 1000.0},
}

REGIONS = ["Чуйская", "Ошская", "Джалал-Абадская", "Баткенская", "Таласская", "Нарынская", "Иссык-Кульская"]


def reference_payload() -> dict:
    return {
        "crops": [
            {"key": c.key, "name_ru": c.name_ru, "name_en": c.name_en, "kc_ini": c.kc_ini,
             "kc_mid": c.kc_mid, "kc_end": c.kc_end, "stages": list(c.stages),
             "season_days": c.season_days, "zr_max_m": c.zr_max_m, "p": c.p, "source": c.source}
            for c in CROPS.values()
        ],
        "soils": [
            {"key": s.key, "name_ru": s.name_ru, "name_en": s.name_en, "theta_fc": s.theta_fc,
             "theta_wp": s.theta_wp, "taw_mm_per_m": round(s.taw_per_m, 1), "source": s.source}
            for s in SOILS.values()
        ],
        "irrigation_methods": [
            {"key": k, **v, "source": EFFICIENCY_SOURCE} for k, v in IRRIGATION_METHODS.items()
        ],
        "sensor_types": [{"key": k, **v} for k, v in SENSOR_TYPES.items()],
        "regions": REGIONS,
    }

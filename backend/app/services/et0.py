"""Reference evapotranspiration helpers (FAO-56).

When live weather is available we use Open-Meteo's daily ET0, which is computed
with the FAO-56 Penman-Monteith equation. When only temperature is available
(demo mode or a temperature sensor) we use the Hargreaves-Samani equation,
FAO-56 Eq. 52, with extraterrestrial radiation Ra from FAO-56 Eq. 21-25.
"""
from __future__ import annotations

import math

GSC = 0.0820  # solar constant, MJ m-2 min-1


def extraterrestrial_radiation(lat_deg: float, day_of_year: int) -> float:
    """Ra in MJ m-2 day-1 (FAO-56 Eq. 21)."""
    phi = math.radians(lat_deg)
    dr = 1 + 0.033 * math.cos(2 * math.pi * day_of_year / 365)  # Eq. 23
    delta = 0.409 * math.sin(2 * math.pi * day_of_year / 365 - 1.39)  # Eq. 24
    x = -math.tan(phi) * math.tan(delta)
    x = max(-1.0, min(1.0, x))
    ws = math.acos(x)  # Eq. 25
    return (24 * 60 / math.pi) * GSC * dr * (
        ws * math.sin(phi) * math.sin(delta) + math.cos(phi) * math.cos(delta) * math.sin(ws)
    )


def hargreaves_et0(tmax: float, tmin: float, lat_deg: float, day_of_year: int) -> float:
    """ET0 in mm/day by Hargreaves-Samani (FAO-56 Eq. 52)."""
    if tmax < tmin:
        tmax, tmin = tmin, tmax
    ra_mm = 0.408 * extraterrestrial_radiation(lat_deg, day_of_year)  # MJ -> mm equivalent
    tmean = (tmax + tmin) / 2
    et0 = 0.0023 * (tmean + 17.8) * math.sqrt(tmax - tmin) * ra_mm
    return max(0.0, et0)


def effective_rainfall(p_mm: float) -> float:
    """Daily effective rainfall, mm.

    ASSUMPTION (documented simplification of the fixed-percentage method,
    FAO Irrigation Water Management Training Manual No. 3): rain below 5 mm/day
    is considered ineffective (intercepted / evaporated); above that 80 % is
    effective. Should be calibrated locally.
    """
    if p_mm is None or p_mm < 5.0:
        return 0.0
    return 0.8 * p_mm

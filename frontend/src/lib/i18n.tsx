"use client";

// Lightweight i18n: Russian is complete; English and Kyrgyz cover navigation and common UI.
// Missing keys fall back to Russian. To add a language, add a dictionary below.
import { createContext, useCallback, useContext, useEffect, useState } from "react";

export type Lang = "ru" | "ky" | "en";

const ru = {
  "nav.dashboard": "Панель",
  "nav.fields": "Мои поля",
  "nav.irrigation": "Умный полив",
  "nav.sensors": "Датчики",
  "nav.analytics": "Аналитика воды",
  "nav.waterLoss": "Потери воды",
  "nav.weather": "Погода",
  "nav.assistant": "AI-ассистент",
  "nav.notifications": "Уведомления",
  "nav.profile": "Профиль",
  "nav.settings": "Настройки",
  "nav.logout": "Выйти",
  "common.save": "Сохранить",
  "common.cancel": "Отмена",
  "common.loading": "Загрузка…",
  "common.refresh": "Обновить",
  "common.delete": "Удалить",
  "common.add": "Добавить",
  "common.open": "Открыть",
  "common.demoBanner": "Демо-режим: датчики симулированы, погода — синтетическая летняя.",
  "auth.login": "Войти",
  "auth.register": "Регистрация",
  "auth.email": "Email",
  "auth.password": "Пароль",
  "landing.cta": "Попробовать демо",
};
type Dict = Partial<Record<keyof typeof ru, string>>;

const en: Dict = {
  "nav.dashboard": "Dashboard",
  "nav.fields": "My fields",
  "nav.irrigation": "Smart irrigation",
  "nav.sensors": "Sensors",
  "nav.analytics": "Water analytics",
  "nav.waterLoss": "Water loss",
  "nav.weather": "Weather",
  "nav.assistant": "AI assistant",
  "nav.notifications": "Notifications",
  "nav.profile": "Profile",
  "nav.settings": "Settings",
  "nav.logout": "Log out",
  "common.save": "Save",
  "common.cancel": "Cancel",
  "common.loading": "Loading…",
  "common.refresh": "Refresh",
  "common.delete": "Delete",
  "common.add": "Add",
  "common.open": "Open",
  "common.demoBanner": "Demo mode: sensors are simulated, weather is synthetic summer data.",
  "auth.login": "Log in",
  "auth.register": "Sign up",
  "auth.password": "Password",
  "landing.cta": "Try the demo",
};

const ky: Dict = {
  "nav.dashboard": "Башкы панель",
  "nav.fields": "Менин талааларым",
  "nav.irrigation": "Акылдуу сугаруу",
  "nav.sensors": "Сенсорлор",
  "nav.analytics": "Суу аналитикасы",
  "nav.waterLoss": "Суу жоготуулары",
  "nav.weather": "Аба ырайы",
  "nav.assistant": "AI-жардамчы",
  "nav.notifications": "Билдирүүлөр",
  "nav.profile": "Профиль",
  "nav.settings": "Жөндөөлөр",
  "nav.logout": "Чыгуу",
  "common.save": "Сактоо",
  "common.cancel": "Жокко чыгаруу",
  "common.loading": "Жүктөлүүдө…",
  "common.refresh": "Жаңылоо",
  "common.delete": "Өчүрүү",
  "common.add": "Кошуу",
  "auth.login": "Кирүү",
  "auth.register": "Катталуу",
  "auth.password": "Сырсөз",
  "landing.cta": "Демону сынап көрүү",
};

const DICTS: Record<Lang, Dict> = { ru, en, ky };
export type TKey = keyof typeof ru;

const Ctx = createContext<{ lang: Lang; setLang: (l: Lang) => void; t: (k: TKey) => string }>({
  lang: "ru",
  setLang: () => {},
  t: (k) => ru[k],
});

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>("ru");
  useEffect(() => {
    const saved = localStorage.getItem("sikg_lang") as Lang | null;
    if (saved && saved in DICTS) setLangState(saved);
  }, []);
  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    localStorage.setItem("sikg_lang", l);
    document.documentElement.lang = l;
  }, []);
  const t = useCallback((k: TKey) => DICTS[lang][k] ?? ru[k], [lang]);
  return <Ctx.Provider value={{ lang, setLang, t }}>{children}</Ctx.Provider>;
}

export const useI18n = () => useContext(Ctx);

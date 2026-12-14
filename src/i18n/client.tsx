'use client';

import { createContext, useCallback, useContext, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { INTL_LOCALES, LOCALE_COOKIE, type Locale } from "./config";
import { createTranslator, type Translate } from "./translate";

interface I18nContextValue {
    locale: Locale;
    intlLocale: string;
    t: Translate;
    setLocale: (locale: Locale) => void;
    isSwitching: boolean;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({
    initialLocale,
    children,
}: {
    initialLocale: Locale;
    children: React.ReactNode;
}) {
    const router = useRouter();
    const [locale, setLocaleState] = useState(initialLocale);
    const [isSwitching, startTransition] = useTransition();

    const setLocale = useCallback((next: Locale) => {
        document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
        document.documentElement.lang = next;
        setLocaleState(next);
        startTransition(() => router.refresh());
    }, [router]);

    const value = useMemo<I18nContextValue>(() => ({
        locale,
        intlLocale: INTL_LOCALES[locale],
        t: createTranslator(locale),
        setLocale,
        isSwitching,
    }), [locale, setLocale, isSwitching]);

    return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
    const context = useContext(I18nContext);

    if (!context) {
        throw new Error("useI18n must be used within I18nProvider");
    }

    return context;
}

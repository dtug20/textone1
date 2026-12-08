import "server-only";

import { cache } from "react";
import { cookies, headers } from "next/headers";

import { DEFAULT_LOCALE, LOCALE_COOKIE, isLocale, type Locale } from "./config";
import { createTranslator } from "./translate";

export const getLocale = cache(async (): Promise<Locale> => {
    const cookieLocale = (await cookies()).get(LOCALE_COOKIE)?.value;
    if (isLocale(cookieLocale)) return cookieLocale;

    const acceptLanguage = (await headers()).get("accept-language") ?? "";
    return /^\s*vi\b/i.test(acceptLanguage) ? "vi" : DEFAULT_LOCALE;
});

export async function getI18n() {
    const locale = await getLocale();
    return { locale, t: createTranslator(locale) };
}

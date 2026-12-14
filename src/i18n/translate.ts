import type { Locale } from "./config";
import { en, type MessageKey } from "./messages/en";
import { vi } from "./messages/vi";

export type { MessageKey };
export type TranslationValues = Record<string, string | number>;
export type Translate = (key: MessageKey, values?: TranslationValues) => string;

const dictionaries: Record<Locale, Record<MessageKey, string>> = { en, vi };

export function createTranslator(locale: Locale): Translate {
    const dictionary = dictionaries[locale];
    return (key, values) => {
        const message = dictionary[key] ?? en[key];
        if (!values) return message;
        return message.replace(/\{(\w+)\}/g, (match, name: string) =>
            name in values ? String(values[name]) : match,
        );
    };
}

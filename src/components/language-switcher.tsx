'use client';

import { Languages } from "lucide-react";

import { SidebarMenuButton } from "@/components/ui/sidebar";
import { LOCALES, LOCALE_LABELS, type Locale } from "@/i18n/config";
import { useI18n } from "@/i18n/client";
import { cn } from "@/lib/utils";

function LocaleToggle({ className }: { className?: string }) {
    const { locale, setLocale, isSwitching, t } = useI18n();

    return (
        <div
            role="radiogroup"
            aria-label={t("language.label")}
            className={cn(
                "flex h-8.5 items-center gap-0.5 rounded-md border border-border bg-white p-0.5 shadow-[0px_1px_1px_0px_rgba(44,54,53,0.03)]",
                className,
            )}
        >
            <Languages className="mx-1.5 size-4 shrink-0 text-muted-foreground" />
            {LOCALES.map((item) => {
                const active = item === locale;
                return (
                    <button
                        key={item}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        aria-label={LOCALE_LABELS[item]}
                        title={LOCALE_LABELS[item]}
                        disabled={isSwitching}
                        onClick={() => !active && setLocale(item)}
                        className={cn(
                            "h-full flex-1 rounded-sm px-2.5 text-[13px] font-medium uppercase tracking-tight transition-colors disabled:cursor-wait",
                            active
                                ? "bg-muted text-foreground shadow-xs"
                                : "text-muted-foreground hover:text-foreground",
                        )}
                    >
                        {item}
                    </button>
                );
            })}
        </div>
    );
}

export function LanguageSwitcher({ className }: { className?: string }) {
    return <LocaleToggle className={cn("w-fit", className)} />;
}

export function SidebarLanguageSwitcher() {
    const { locale, setLocale, isSwitching, t } = useI18n();
    const next: Locale = locale === "en" ? "vi" : "en";

    return (
        <>
            <LocaleToggle className="w-full group-data-[collapsible=icon]:hidden" />
            <SidebarMenuButton
                tooltip={t("language.switchTo", { language: LOCALE_LABELS[next] })}
                onClick={() => setLocale(next)}
                disabled={isSwitching}
                className="hidden size-8! items-center justify-center p-0! text-[11px] font-semibold uppercase group-data-[collapsible=icon]:flex"
            >
                {locale}
            </SidebarMenuButton>
        </>
    );
}

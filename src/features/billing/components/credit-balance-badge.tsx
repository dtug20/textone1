"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Coins } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
    HoverCard,
    HoverCardContent,
    HoverCardTrigger,
} from "@/components/ui/hover-card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n/client";
import { cn } from "@/lib/utils";
import { useTRPC } from "@/trpc/client";
import {
    TOKENS_PER_REALTIME_SESSION,
    TOKENS_PER_TTS_CHAR,
    formatBalanceUsd,
    usagePercentage,
} from "../data/credits";

export function CreditBalanceBadge() {
    const trpc = useTRPC();
    const { t, intlLocale } = useI18n();
    const statusQuery = useQuery({
        ...trpc.billing.getStatus.queryOptions(),
        staleTime: 10_000,
    });

    const data = statusQuery.data;

    if (!statusQuery.isLoading && (!data || !data.enabled)) {
        return null;
    }

    const balance = data?.balance ?? 0;
    const balanceDollars = data?.balanceDollars ?? 0;
    const creditedUnits = data?.creditedUnits ?? 0;
    const consumedUnits = data?.consumedUnits ?? 0;
    const usedPercent = usagePercentage(creditedUnits, consumedUnits);
    const isLow = Boolean(data && balance < TOKENS_PER_REALTIME_SESSION);
    const estChars = Math.floor(balance / TOKENS_PER_TTS_CHAR);
    const estSessions = Math.floor(balance / TOKENS_PER_REALTIME_SESSION);

    return (
        <HoverCard openDelay={120} closeDelay={160}>
            <HoverCardTrigger asChild>
                <Button
                    variant="outline"
                    size="sm"
                    asChild
                    className={cn(
                        "gap-1.5 font-mono tabular-nums",
                        isLow && "border-amber-500/40 bg-amber-50/50 text-amber-900 hover:bg-amber-50",
                    )}
                >
                    <Link href="/billing" aria-label={t("billing.balanceTitle")}>
                        <Coins
                            className={cn(
                                "size-3.5",
                                isLow ? "text-amber-600" : "text-muted-foreground",
                            )}
                        />
                        {statusQuery.isLoading ? (
                            <Skeleton className="h-3.5 w-10" />
                        ) : (
                            <span className="text-xs font-medium">
                                {formatBalanceUsd(balanceDollars)}
                            </span>
                        )}
                    </Link>
                </Button>
            </HoverCardTrigger>

            <HoverCardContent align="end" sideOffset={8} className="w-72 overflow-hidden rounded-xl p-0">
                <div className="flex items-center justify-between border-b px-3.5 py-2.5">
                    <span className="text-xs font-medium text-muted-foreground">
                        {t("billing.balanceTitle")}
                    </span>
                    {data?.environment === "sandbox" && (
                        <Badge
                            variant="outline"
                            className="h-5 border-amber-500/40 bg-amber-50 px-1.5 text-[10px] font-medium text-amber-700"
                        >
                            Sandbox
                        </Badge>
                    )}
                </div>

                <div className="space-y-3 border-b border-dashed p-3.5">
                    <div className="flex items-baseline justify-between gap-2">
                        <span className="font-mono text-xl font-semibold tracking-tight tabular-nums">
                            {formatBalanceUsd(balanceDollars)}
                        </span>
                        <span className="font-mono text-xs text-muted-foreground tabular-nums">
                            {balance.toLocaleString(intlLocale)} {t("billing.tokensUnit")}
                        </span>
                    </div>

                    <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                            <span className="text-muted-foreground">{t("billing.usageLabel")}</span>
                            <span className="font-mono text-[11px] font-medium tabular-nums">
                                {creditedUnits > 0
                                    ? `${usedPercent < 1 && consumedUnits > 0 ? "<1" : Math.round(usedPercent)}%`
                                    : "0%"}
                            </span>
                        </div>
                        <Progress
                            value={usedPercent}
                            className={cn(
                                "h-1.5 bg-muted",
                                usedPercent >= 90 && "[&_[data-slot=progress-indicator]]:bg-amber-600",
                            )}
                        />
                        <div className="flex items-center justify-between font-mono text-[11px] text-muted-foreground tabular-nums">
                            <span>
                                {consumedUnits.toLocaleString(intlLocale)} / {creditedUnits.toLocaleString(intlLocale)}
                            </span>
                            <span>
                                ~{estChars.toLocaleString(intlLocale)} ch · {estSessions} {t("billing.sessionUnit")}
                            </span>
                        </div>
                    </div>
                </div>

                <div className="bg-muted/20 p-3">
                    <Button size="sm" className="w-full justify-between" asChild>
                        <Link href="/billing">
                            <span>{t("billing.goToBilling")}</span>
                            <ArrowUpRight className="size-3.5" />
                        </Link>
                    </Button>
                </div>
            </HoverCardContent>
        </HoverCard>
    );
}


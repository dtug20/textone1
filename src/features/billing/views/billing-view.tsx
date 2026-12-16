"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
    AudioLines,
    CheckCircle2,
    Coins,
    ExternalLink,
    Headphones,
    Loader2,
    RefreshCw,
    Wallet,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/client";
import { useTRPC } from "@/trpc/client";
import {
    TOKENS_PER_DOLLAR,
    TOKENS_PER_REALTIME_SESSION,
    TOKENS_PER_TTS_CHAR,
    formatBalanceUsd,
    type TopUpPackId,
} from "../data/credits";

export function BillingView({ checkoutSucceeded }: { checkoutSucceeded: boolean }) {
    const trpc = useTRPC();
    const { t, intlLocale } = useI18n();
    const [pendingPack, setPendingPack] = useState<TopUpPackId | null>(null);

    const statusQuery = useQuery(trpc.billing.getStatus.queryOptions());
    const checkoutMutation = useMutation(trpc.billing.createTopUpCheckout.mutationOptions());
    const portalMutation = useMutation(trpc.billing.createPortalSession.mutationOptions());

    const data = statusQuery.data;

    async function handleTopUp(packId: TopUpPackId) {
        setPendingPack(packId);
        try {
            const result = await checkoutMutation.mutateAsync({ packId });
            window.location.assign(result.url);
        } catch (error) {
            toast.error(error instanceof Error ? error.message : t("billing.checkoutFailed"));
            setPendingPack(null);
        }
    }

    async function handlePortal() {
        try {
            const result = await portalMutation.mutateAsync();
            window.location.assign(result.url);
        } catch (error) {
            toast.error(error instanceof Error ? error.message : t("billing.portalFailed"));
        }
    }

    const estimatedChars = Math.floor((data?.balance ?? 0) / TOKENS_PER_TTS_CHAR);
    const estimatedSessions = Math.floor((data?.balance ?? 0) / TOKENS_PER_REALTIME_SESSION);

    return (
        <div className="min-h-0 flex-1 overflow-y-auto p-3 lg:p-6">
            <div className="mx-auto w-full max-w-5xl space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                        <div className="flex items-center gap-2">
                            <h2 className="text-xl font-semibold tracking-tight lg:text-2xl">
                                {t("billing.heading")}
                            </h2>
                            {data?.environment === "sandbox" && (
                                <Badge variant="outline" className="border-amber-500/40 bg-amber-50 text-amber-700">
                                    Sandbox
                                </Badge>
                            )}
                        </div>
                        <p className="text-sm text-muted-foreground">{t("billing.subtitle")}</p>
                    </div>

                    <div className="flex items-center gap-2">
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => statusQuery.refetch()}
                            disabled={statusQuery.isFetching}
                        >
                            <RefreshCw className={statusQuery.isFetching ? "animate-spin" : ""} />
                            {t("billing.refresh")}
                        </Button>
                        {data?.hasCustomer && (
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={handlePortal}
                                disabled={portalMutation.isPending}
                            >
                                <ExternalLink />
                                {t("billing.portal")}
                            </Button>
                        )}
                    </div>
                </div>

                {checkoutSucceeded && (
                    <div className="flex items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-50/70 px-4 py-3 text-sm text-emerald-900">
                        <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
                        <span>{t("billing.checkoutSuccess")}</span>
                    </div>
                )}

                {data && !data.enabled && (
                    <div className="rounded-xl border border-dashed bg-muted/30 p-6 text-sm text-muted-foreground">
                        {t("billing.notConfigured")}
                    </div>
                )}

                {data?.enabled && (
                    <>
                        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
                            <section className="overflow-hidden rounded-xl border bg-background">
                                <div className="flex items-center gap-2 border-b px-4 py-3">
                                    <Wallet className="size-4 text-muted-foreground" />
                                    <h3 className="text-sm font-semibold tracking-tight">
                                        {t("billing.balanceTitle")}
                                    </h3>
                                </div>

                                <div className="grid gap-4 border-b border-dashed p-4 sm:grid-cols-2">
                                    <div>
                                        <p className="text-xs text-muted-foreground">{t("billing.availableUsd")}</p>
                                        <p className="mt-1 font-mono text-3xl font-semibold tracking-tight tabular-nums">
                                            {formatBalanceUsd(data.balanceDollars)}
                                        </p>
                                        <p className="mt-1 font-mono text-xs text-muted-foreground tabular-nums">
                                            {data.balance.toLocaleString(intlLocale)} {t("billing.tokensUnit")}
                                        </p>
                                    </div>
                                    <div className="space-y-1.5 text-sm">
                                        <div className="flex items-center justify-between text-muted-foreground">
                                            <span>{t("billing.totalCredited")}</span>
                                            <span className="font-mono text-foreground tabular-nums">
                                                {data.creditedUnits.toLocaleString(intlLocale)}
                                            </span>
                                        </div>
                                        <div className="flex items-center justify-between text-muted-foreground">
                                            <span>{t("billing.totalConsumed")}</span>
                                            <span className="font-mono text-foreground tabular-nums">
                                                {data.consumedUnits.toLocaleString(intlLocale)}
                                            </span>
                                        </div>
                                        <div className="flex items-center justify-between text-muted-foreground">
                                            <span>{t("billing.remainingEstimate")}</span>
                                            <span className="font-mono text-xs text-foreground tabular-nums">
                                                ~{estimatedChars.toLocaleString(intlLocale)} {t("common.characters")} · {estimatedSessions} {t("billing.sessionsUnit")}
                                            </span>
                                        </div>
                                    </div>
                                </div>

                                {data.environment === "sandbox" && (
                                    <div className="bg-muted/30 px-4 py-3 text-xs text-muted-foreground">
                                        {t("billing.sandboxHint")}
                                    </div>
                                )}
                            </section>

                            <aside className="overflow-hidden rounded-xl border bg-background">
                                <div className="flex items-center gap-2 border-b px-4 py-3">
                                    <Coins className="size-4 text-muted-foreground" />
                                    <h3 className="text-sm font-semibold tracking-tight">
                                        {t("billing.ratesTitle")}
                                    </h3>
                                </div>

                                <div className="divide-y divide-dashed">
                                    <div className="flex items-start justify-between gap-3 p-4">
                                        <div className="flex items-start gap-2.5">
                                            <AudioLines className="mt-0.5 size-4 text-muted-foreground" />
                                            <div>
                                                <p className="text-sm font-medium">{t("billing.rateTtsTitle")}</p>
                                                <p className="text-xs text-muted-foreground">
                                                    {t("billing.rateTtsDesc")}
                                                </p>
                                            </div>
                                        </div>
                                        <span className="shrink-0 font-mono text-xs font-medium">
                                            $0.00003 / ch
                                        </span>
                                    </div>

                                    <div className="flex items-start justify-between gap-3 p-4">
                                        <div className="flex items-start gap-2.5">
                                            <Headphones className="mt-0.5 size-4 text-muted-foreground" />
                                            <div>
                                                <p className="text-sm font-medium">{t("billing.rateRealtimeTitle")}</p>
                                                <p className="text-xs text-muted-foreground">
                                                    {t("billing.rateRealtimeDesc")}
                                                </p>
                                            </div>
                                        </div>
                                        <span className="shrink-0 font-mono text-xs font-medium">
                                            $1.00 / {t("billing.sessionUnit")}
                                        </span>
                                    </div>
                                </div>
                            </aside>
                        </div>

                        <section className="space-y-4">
                            <div>
                                <h3 className="text-base font-semibold tracking-tight">
                                    {t("billing.topUpTitle")}
                                </h3>
                                <p className="text-xs text-muted-foreground">
                                    {t("billing.topUpRate", {
                                        tokens: TOKENS_PER_DOLLAR.toLocaleString(intlLocale),
                                    })}
                                </p>
                            </div>

                            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                                {data.packs.map((pack) => {
                                    const packChars = Math.floor(pack.tokens / TOKENS_PER_TTS_CHAR);
                                    const packSessions = Math.floor(pack.tokens / TOKENS_PER_REALTIME_SESSION);
                                    const isPending = pendingPack === pack.id;
                                    return (
                                        <div
                                            key={pack.id}
                                            className="flex flex-col justify-between overflow-hidden rounded-xl border bg-background p-4"
                                        >
                                            <div className="space-y-3">
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="font-mono text-2xl font-semibold tracking-tight">
                                                        ${pack.dollars}
                                                    </span>
                                                    {pack.popular && (
                                                        <Badge variant="secondary" className="text-xs">
                                                            {t("billing.popular")}
                                                        </Badge>
                                                    )}
                                                </div>
                                                <p className="font-mono text-xs font-medium text-foreground">
                                                    {pack.tokens.toLocaleString(intlLocale)} {t("billing.tokensUnit")}
                                                </p>
                                                <ul className="space-y-1 border-t border-dashed pt-3 text-xs text-muted-foreground">
                                                    <li>
                                                        ~{packChars.toLocaleString(intlLocale)} {t("common.characters")} TTS
                                                    </li>
                                                    <li>
                                                        {packSessions} {t("billing.sessionsUnit")} Extension
                                                    </li>
                                                </ul>
                                            </div>

                                            <Button
                                                className="mt-5 w-full"
                                                variant={pack.popular ? "default" : "outline"}
                                                disabled={pendingPack !== null}
                                                onClick={() => handleTopUp(pack.id)}
                                            >
                                                {isPending && <Loader2 className="animate-spin" />}
                                                {t("billing.buyNow")}
                                            </Button>
                                        </div>
                                    );
                                })}
                            </div>
                        </section>
                    </>
                )}
            </div>
        </div>
    );
}

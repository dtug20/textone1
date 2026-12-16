"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
import { COST_PER_UNIT } from "@/features/text-to-speech/data/constants";
import { useI18n } from "@/i18n/client";
import { useTRPC } from "@/trpc/client";
import {
    FREE_STARTER_CREDITS_DOLLARS,
    FREE_STARTER_CREDITS_TOKENS,
    TOKENS_PER_DOLLAR,
    TOKENS_PER_REALTIME_SESSION,
    TOKENS_PER_TTS_CHAR,
    formatBalanceUsd,
    tokensToDollars,
    type TopUpPackId,
} from "../data/credits";

const PENDING_TOPUP_STORAGE_KEY = "textone_pending_topup";
const PENDING_TOPUP_MAX_AGE_MS = 15 * 60 * 1000;

interface PendingTopUpSnapshot {
    preCredited: number;
    packTokens: number;
    at: number;
}

function readPendingTopUp(): PendingTopUpSnapshot | null {
    if (typeof window === "undefined") return null;
    try {
        const raw = window.sessionStorage.getItem(PENDING_TOPUP_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as Partial<PendingTopUpSnapshot>;
        if (
            typeof parsed.preCredited === "number" &&
            typeof parsed.packTokens === "number" &&
            typeof parsed.at === "number" &&
            Date.now() - parsed.at <= PENDING_TOPUP_MAX_AGE_MS
        ) {
            return {
                preCredited: parsed.preCredited,
                packTokens: parsed.packTokens,
                at: parsed.at,
            };
        }
        window.sessionStorage.removeItem(PENDING_TOPUP_STORAGE_KEY);
    } catch {
        // Ignore storage read errors in private/restricted browsers.
    }
    return null;
}

function writePendingTopUp(preCredited: number, packTokens: number): void {
    if (typeof window === "undefined") return;
    try {
        window.sessionStorage.setItem(
            PENDING_TOPUP_STORAGE_KEY,
            JSON.stringify({
                preCredited,
                packTokens,
                at: Date.now(),
            } satisfies PendingTopUpSnapshot),
        );
    } catch {
        // Ignore storage write errors in private/restricted browsers.
    }
}

function clearPendingTopUp(): void {
    if (typeof window === "undefined") return;
    try {
        window.sessionStorage.removeItem(PENDING_TOPUP_STORAGE_KEY);
    } catch {
        // Ignore storage cleanup errors.
    }
}

export function BillingView({
    checkoutSucceeded,
    checkoutId,
}: {
    checkoutSucceeded: boolean;
    checkoutId?: string;
}) {
    const trpc = useTRPC();
    const queryClient = useQueryClient();
    const { t, intlLocale } = useI18n();
    const [pendingPack, setPendingPack] = useState<TopUpPackId | null>(null);
    const [pendingTopUp] = useState<PendingTopUpSnapshot | null>(() =>
        checkoutSucceeded ? readPendingTopUp() : null,
    );
    const pollAttemptsRef = useRef(0);

    const statusQuery = useQuery({
        ...trpc.billing.getStatus.queryOptions(checkoutId ? { checkoutId } : undefined),
        refetchInterval: (query) => {
            if (!checkoutSucceeded) return false;
            if (pollAttemptsRef.current >= 12) return false;
            const current = query.state.data;
            if (!current?.enabled) return false;
            const confirmedTokens =
                current.checkoutConfirmation?.status === "succeeded"
                    ? current.checkoutConfirmation.tokens
                    : 0;
            const expectedCredited = pendingTopUp
                ? pendingTopUp.preCredited + (confirmedTokens || pendingTopUp.packTokens)
                : confirmedTokens > 0
                    ? FREE_STARTER_CREDITS_TOKENS + confirmedTokens
                    : 0;
            if (expectedCredited > 0 && current.creditedUnits >= expectedCredited) {
                return false;
            }
            return 1500;
        },
    });
    const checkoutMutation = useMutation(trpc.billing.createTopUpCheckout.mutationOptions());
    const portalMutation = useMutation(trpc.billing.createPortalSession.mutationOptions());

    const data = statusQuery.data;

    useEffect(() => {
        if (!checkoutSucceeded || !statusQuery.dataUpdatedAt) return;
        pollAttemptsRef.current += 1;
    }, [checkoutSucceeded, statusQuery.dataUpdatedAt]);

    const displayState = useMemo(() => {
        if (!data) return null;
        const confirmed =
            checkoutSucceeded && data.checkoutConfirmation?.status === "succeeded"
                ? data.checkoutConfirmation
                : null;
        const expectedCredited = pendingTopUp
            ? pendingTopUp.preCredited + (confirmed?.tokens ?? pendingTopUp.packTokens)
            : confirmed
                ? FREE_STARTER_CREDITS_TOKENS + confirmed.tokens
                : 0;
        const missingTokens =
            confirmed && expectedCredited > data.creditedUnits
                ? Math.max(0, expectedCredited - data.creditedUnits)
                : 0;

        const balance = data.balance + missingTokens;
        const creditedUnits = data.creditedUnits + missingTokens;
        return {
            balance,
            balanceDollars: tokensToDollars(balance),
            creditedUnits,
            consumedUnits: data.consumedUnits,
            hasCustomer: data.hasCustomer || Boolean(confirmed),
            meterCaughtUp: expectedCredited > 0 && data.creditedUnits >= expectedCredited,
        };
    }, [checkoutSucceeded, data, pendingTopUp]);

    useEffect(() => {
        if (!data || !displayState) return;
        // Keep the top-right header CreditBalanceBadge immediately in sync with /billing.
        queryClient.setQueryData(trpc.billing.getStatus.queryKey(), {
            ...data,
            balance: displayState.balance,
            balanceDollars: displayState.balanceDollars,
            creditedUnits: displayState.creditedUnits,
            consumedUnits: displayState.consumedUnits,
            hasCustomer: displayState.hasCustomer,
        });
        if (checkoutSucceeded && displayState.meterCaughtUp) {
            clearPendingTopUp();
        }
    }, [checkoutSucceeded, data, displayState, queryClient, trpc.billing.getStatus]);

    async function handleTopUp(packId: TopUpPackId) {
        setPendingPack(packId);
        try {
            const selectedPack = data?.packs.find((p) => p.id === packId);
            if (selectedPack) {
                writePendingTopUp(data?.creditedUnits ?? 0, selectedPack.tokens);
            }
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

    const balance = displayState?.balance ?? 0;
    const balanceDollars = displayState?.balanceDollars ?? 0;
    const creditedUnits = displayState?.creditedUnits ?? 0;
    const consumedUnits = displayState?.consumedUnits ?? 0;
    const hasCustomer = displayState?.hasCustomer ?? false;
    const estimatedChars = Math.floor(balance / TOKENS_PER_TTS_CHAR);
    const estimatedSessions = Math.floor(balance / TOKENS_PER_REALTIME_SESSION);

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
                        {hasCustomer && (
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
                                <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
                                    <div className="flex items-center gap-2">
                                        <Wallet className="size-4 text-muted-foreground" />
                                        <h3 className="text-sm font-semibold tracking-tight">
                                            {t("billing.balanceTitle")}
                                        </h3>
                                    </div>
                                    <Badge
                                        variant="outline"
                                        className="border-emerald-500/30 bg-emerald-50/70 text-[11px] font-medium text-emerald-700"
                                    >
                                        {t("billing.starterCreditBadge", {
                                            amount: `$${FREE_STARTER_CREDITS_DOLLARS}`,
                                        })}
                                    </Badge>
                                </div>

                                <div className="grid gap-4 border-b border-dashed p-4 sm:grid-cols-2">
                                    <div>
                                        <p className="text-xs text-muted-foreground">{t("billing.availableUsd")}</p>
                                        <p className="mt-1 font-mono text-3xl font-semibold tracking-tight tabular-nums">
                                            {formatBalanceUsd(balanceDollars)}
                                        </p>
                                        <p className="mt-1 font-mono text-xs text-muted-foreground tabular-nums">
                                            {balance.toLocaleString(intlLocale)} {t("billing.tokensUnit")}
                                        </p>
                                    </div>
                                    <div className="space-y-1.5 text-sm">
                                        <div className="flex items-center justify-between text-muted-foreground">
                                            <span>{t("billing.totalCredited")}</span>
                                            <span className="font-mono text-foreground tabular-nums">
                                                {creditedUnits.toLocaleString(intlLocale)}
                                            </span>
                                        </div>
                                        <div className="flex items-center justify-between text-muted-foreground">
                                            <span>{t("billing.totalConsumed")}</span>
                                            <span className="font-mono text-foreground tabular-nums">
                                                {consumedUnits.toLocaleString(intlLocale)}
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
                                            {formatBalanceUsd(COST_PER_UNIT)} / ch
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

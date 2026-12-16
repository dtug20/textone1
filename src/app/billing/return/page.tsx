"use client";

import { Suspense, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { useAuth, useOrganizationList } from "@clerk/nextjs";
import { Loader2 } from "lucide-react";

import { useI18n } from "@/i18n/client";

function buildBillingTarget(searchParams: URLSearchParams): string {
    const next = new URLSearchParams();
    const checkout = searchParams.get("checkout");
    const checkoutId = searchParams.get("checkout_id");
    const portal = searchParams.get("portal");
    if (checkout) next.set("checkout", checkout);
    if (checkoutId) next.set("checkout_id", checkoutId);
    if (portal) next.set("portal", portal);
    const qs = next.toString();
    return qs ? `/billing?${qs}` : "/billing";
}

function BillingReturnInner() {
    const searchParams = useSearchParams();
    const { isLoaded, isSignedIn, orgId, getToken } = useAuth();
    const {
        isLoaded: orgsLoaded,
        setActive,
        userMemberships,
    } = useOrganizationList({
        userMemberships: { pageSize: 5 },
    });
    const { t } = useI18n();
    const redirectedRef = useRef(false);

    useEffect(() => {
        if (!isLoaded || redirectedRef.current) return;

        const target = buildBillingTarget(searchParams);

        if (!isSignedIn) {
            redirectedRef.current = true;
            window.location.replace(`/sign-in?redirect_url=${encodeURIComponent(target)}`);
            return;
        }

        // Wait briefly for org memberships only if active orgId is missing on the client.
        if (!orgId && !orgsLoaded) return;

        redirectedRef.current = true;
        void (async () => {
            try {
                if (!orgId && setActive) {
                    const firstOrgId = userMemberships.data?.[0]?.organization?.id;
                    if (firstOrgId) {
                        await setActive({ organization: firstOrgId });
                    }
                }
                // Force Clerk JS to mint a fresh short-lived __session cookie before hitting /billing.
                await getToken({ skipCache: true }).catch(() => null);
            } finally {
                window.location.replace(target);
            }
        })();
    }, [getToken, isLoaded, isSignedIn, orgId, orgsLoaded, searchParams, setActive, userMemberships.data]);

    return (
        <main className="flex min-h-svh flex-col items-center justify-center gap-3 bg-background px-6 text-center">
            <Loader2 className="size-6 animate-spin text-muted-foreground" />
            <h1 className="text-base font-semibold tracking-tight">
                {t("billing.returningTitle")}
            </h1>
            <p className="max-w-sm text-sm text-muted-foreground">
                {t("billing.returningHint")}
            </p>
        </main>
    );
}

export default function BillingReturnPage() {
    return (
        <Suspense
            fallback={
                <main className="flex min-h-svh items-center justify-center bg-background">
                    <Loader2 className="size-6 animate-spin text-muted-foreground" />
                </main>
            }
        >
            <BillingReturnInner />
        </Suspense>
    );
}


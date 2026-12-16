import type { Metadata } from "next";
import { auth } from "@clerk/nextjs/server";

import { PageHeader } from "@/components/page-header";
import { BillingView } from "@/features/billing/views/billing-view";
import { getI18n } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
    const { t } = await getI18n();
    return { title: t("nav.billing") };
}

export default async function BillingPage({
    searchParams,
}: {
    searchParams: Promise<{ checkout?: string; checkout_id?: string }>;
}) {
    const { orgId } = await auth();
    const { t } = await getI18n();
    if (!orgId) return null;

    const params = await searchParams;
    const checkoutSucceeded = params.checkout === "success";
    const checkoutId = typeof params.checkout_id === "string" && params.checkout_id.trim()
        ? params.checkout_id.trim()
        : undefined;

    return (
        <div className="flex h-full min-h-0 flex-col overflow-hidden">
            <PageHeader title={t("nav.billing")} />
            <BillingView checkoutSucceeded={checkoutSucceeded} checkoutId={checkoutId} />
        </div>
    );
}


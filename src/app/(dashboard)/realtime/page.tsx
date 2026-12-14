import type { Metadata } from "next";
import { auth } from "@clerk/nextjs/server";

import { PageHeader } from "@/components/page-header";
import { RealtimeView } from "@/features/realtime/views/realtime-view";
import { getI18n } from "@/i18n/server";
import { prisma } from "@/lib/db";

export async function generateMetadata(): Promise<Metadata> {
    const { t } = await getI18n();
    return { title: t("nav.realtime") };
}

export default async function RealtimePage() {
    const { orgId } = await auth();
    const { t } = await getI18n();
    if (!orgId) return null;

    const voices = await prisma.voice.findMany({
        where: {
            r2ObjectKey: { not: null },
            OR: [
                { variant: "SYSTEM" },
                { variant: "CUSTOM", orgId },
                { variant: "CUSTOM", isPublic: true, savedBy: { some: { orgId } } },
            ],
        },
        select: { id: true, name: true, language: true },
        orderBy: { name: "asc" },
    });

    return (
        <div className="flex h-full min-h-0 flex-col overflow-hidden">
            <PageHeader title={t("nav.realtime")} />
            <RealtimeView voices={voices} />
        </div>
    );
}

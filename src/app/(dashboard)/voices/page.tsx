import type { Metadata } from "next";
import type { SearchParams } from "nuqs/server";

import { prefetch, trpc, HydrateClient } from "@/trpc/server";

import { voicesSearchParamsCache } from "@/features/voices/lib/params";
import { VoicesView } from "@/features/voices/views/voices-view";
import { getI18n } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
    const { t } = await getI18n();
    return { title: t("nav.myVoices") };
}

export default async function VoicesPage({
    searchParams,
}: {
    searchParams: Promise<SearchParams>;
}) {
    const { query } = await voicesSearchParamsCache.parse(searchParams);

    prefetch(trpc.voices.getAll.queryOptions({ query }));

    return (
        <HydrateClient>
            <VoicesView />
        </HydrateClient>
    );
};

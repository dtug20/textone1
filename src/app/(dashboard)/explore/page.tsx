import type { Metadata } from "next";
import type { SearchParams } from "nuqs/server";

import { prefetch, trpc, HydrateClient } from "@/trpc/server";

import { voicesSearchParamsCache } from "@/features/voices/lib/params";
import { ExploreVoicesView } from "@/features/voices/views/explore-voices-view";
import { getI18n } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
    const { t } = await getI18n();
    return { title: t("nav.exploreVoices") };
}

export default async function ExploreVoicesPage({
    searchParams,
}: {
    searchParams: Promise<SearchParams>;
}) {
    const { query } = await voicesSearchParamsCache.parse(searchParams);

    prefetch(trpc.voices.getExplore.queryOptions({ query }));

    return (
        <HydrateClient>
            <ExploreVoicesView />
        </HydrateClient>
    );
};

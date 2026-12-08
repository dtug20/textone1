'use client';

import { useTRPC } from "@/trpc/client";
import { useQueryState } from "nuqs";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useI18n } from "@/i18n/client";
import { VoicesList } from "../components/voices-list";
import { voicesSearchParams } from "../lib/params";
import { VoicesToolbar } from "../components/voices-toolbar";

function ExploreVoicesContent() {
    const trpc = useTRPC();
    const { t } = useI18n();
    const [query] = useQueryState(
        "query",
        voicesSearchParams.query
    );
    const { data } = useSuspenseQuery(
        trpc.voices.getExplore.queryOptions({ query })
    );

    return (
        <>
            <VoicesList
                title={t("explore.community")}
                emptyDescription={t("explore.communityEmpty")}
                voices={data.community}
                mode="explore"
            />
            <VoicesList
                title={t("explore.builtIn")}
                emptyDescription={t("explore.builtInEmpty")}
                voices={data.system}
                mode="explore"
            />
        </>
    );
};

export function ExploreVoicesView() {
    const { t } = useI18n();

    return (
        <div className="flex-1 space-y-10 overflow-y-auto p-3 lg:p-6">
            <VoicesToolbar
                title={t("explore.title")}
                description={t("explore.subtitle")}
            />
            <ExploreVoicesContent />
        </div>
    );
};

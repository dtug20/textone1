'use client';

import Link from "next/link";
import { Compass } from "lucide-react";
import { useTRPC } from "@/trpc/client";
import { useQueryState } from "nuqs";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/client";
import { VoicesList } from "../components/voices-list";
import { voicesSearchParams } from "../lib/params";
import { VoicesToolbar } from "../components/voices-toolbar";

function VoicesContent() {
    const trpc = useTRPC();
    const { t } = useI18n();
    const [query] = useQueryState(
        "query",
        voicesSearchParams.query
    );
    const { data } = useSuspenseQuery(
        trpc.voices.getAll.queryOptions({ query })
    );

    return (
        <>
            <VoicesList
                title={t("myVoices.uploaded")}
                emptyDescription={t("myVoices.uploadedEmpty")}
                voices={data.custom}
                mode="uploaded"
            />
            <VoicesList
                title={t("myVoices.saved")}
                emptyDescription={t("myVoices.savedEmpty")}
                voices={data.saved}
                mode="saved"
                action={
                    <Button variant="outline" size="sm" asChild>
                        <Link href="/explore">
                            <Compass />
                            {t("nav.exploreVoices")}
                        </Link>
                    </Button>
                }
            />
        </>
    );
};

export function VoicesView() {
    const { t } = useI18n();

    return (
        <div className="flex-1 space-y-10 overflow-y-auto p-3 lg:p-6">
            <VoicesToolbar
                title={t("myVoices.title")}
                description={t("myVoices.subtitle")}
            />
            <VoicesContent />
        </div>
    );
};

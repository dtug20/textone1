import { TextToSpeechView } from "@/features/text-to-speech/views/text-to-speech-view";
import type { Metadata } from "next";
import { trpc, HydrateClient, prefetch } from "@/trpc/server";
import { prosodyPitchEnabled } from "@/lib/env";
import { getI18n } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
    const { t } = await getI18n();
    return {
        title: t("tts.title"),
        description: t("tts.title"),
    };
}

export default async function TextToSpeechPage({
    searchParams
}: {
    searchParams: Promise<{ text?: string; voiceId?: string }>;
}) {
    const { text, voiceId } = await searchParams;

    prefetch(trpc.voices.getAll.queryOptions());
    prefetch(trpc.generations.getAll.queryOptions());

    return (
        <HydrateClient>
            <TextToSpeechView initialValues={{ text, voiceId }} pitchEnabled={prosodyPitchEnabled} />
        </HydrateClient>
    );
};

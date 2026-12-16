import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { TextToSpeechDetailView } from "@/features/text-to-speech/views/text-to-speech-detail-view";
import { prisma } from "@/lib/db";
import { trpc, HydrateClient, prefetch } from "@/trpc/server";
import { prosodyPitchEnabled } from "@/lib/env";

export default async function TextToSpeechDetailPage({
    params,
}: {
    params: Promise<{ generationId: string }>;
}) {
    const [{ generationId }, { userId, orgId }] = await Promise.all([
        params,
        auth(),
    ]);

    if (!userId) {
        redirect("/sign-in");
    }

    if (!orgId) {
        redirect("/org-selection");
    }

    const generation = await prisma.generation.findFirst({
        where: {
            id: generationId,
            orgId,
        },
        select: {
            id: true,
        },
    });

    if (!generation) {
        redirect("/text-to-speech");
    }

    prefetch(trpc.generations.getById.queryOptions({ id: generationId }));
    prefetch(trpc.generations.getAll.queryOptions());
    prefetch(trpc.voices.getAll.queryOptions());

    return (
        <HydrateClient>
            <TextToSpeechDetailView generationId={generationId} pitchEnabled={prosodyPitchEnabled} />
        </HydrateClient>
    );
}

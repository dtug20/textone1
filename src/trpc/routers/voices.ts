import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { deleteAudio } from "@/lib/r2";
import type { Prisma } from "@/generated/prisma/client";
import { createTRPCRouter, orgProcedure } from "../init";

const searchInput = z
    .object({
        query: z.string().trim().optional(),
    })
    .optional();

const voiceSelect = {
    id: true,
    name: true,
    description: true,
    category: true,
    language: true,
    variant: true,
    isPublic: true,
    r2ObjectKey: true,
} satisfies Prisma.VoiceSelect;

type SelectedVoice = Prisma.VoiceGetPayload<{ select: typeof voiceSelect }>;

function searchFilter(query?: string): Prisma.VoiceWhereInput {
    if (!query) return {};
    return {
        OR: [
            { name: { contains: query, mode: "insensitive" } },
            { description: { contains: query, mode: "insensitive" } },
        ],
    };
}

function mapVoice({ r2ObjectKey, ...voice }: SelectedVoice) {
    return {
        ...voice,
        previewUrl: r2ObjectKey
            ? `${env.NEXT_PUBLIC_R2_PUBLIC_URL}/${r2ObjectKey}`
            : null,
    };
}

export const voicesRouter = createTRPCRouter({
    getAll: orgProcedure
        .input(searchInput)
        .query(async ({ ctx, input }) => {
            const filter = searchFilter(input?.query);

            const [custom, saved, system] = await Promise.all([
                prisma.voice.findMany({
                    where: {
                        variant: "CUSTOM",
                        orgId: ctx.orgId,
                        ...filter,
                    },
                    orderBy: { createdAt: "desc" },
                    select: { ...voiceSelect, createdByUserId: true },
                }),
                prisma.savedVoice.findMany({
                    where: {
                        orgId: ctx.orgId,
                        voice: {
                            OR: [{ variant: "SYSTEM" }, { variant: "CUSTOM", isPublic: true }],
                            ...filter,
                        },
                    },
                    orderBy: { createdAt: "desc" },
                    select: { voice: { select: voiceSelect } },
                }),
                prisma.voice.findMany({
                    where: {
                        variant: "SYSTEM",
                        ...filter,
                    },
                    orderBy: { name: "asc" },
                    select: voiceSelect,
                }),
            ]);

            return {
                custom: custom.map(({ createdByUserId, ...voice }) => ({
                    ...mapVoice(voice),
                    canManage: createdByUserId === ctx.userId,
                })),
                saved: saved.map(({ voice }) => ({ ...mapVoice(voice), canManage: false })),
                system: system.map((voice) => ({ ...mapVoice(voice), canManage: false })),
            };
        }),

    getExplore: orgProcedure
        .input(searchInput)
        .query(async ({ ctx, input }) => {
            const filter = searchFilter(input?.query);
            const savedSelect = {
                ...voiceSelect,
                savedBy: { where: { orgId: ctx.orgId }, select: { id: true } },
            } satisfies Prisma.VoiceSelect;

            const [community, system] = await Promise.all([
                prisma.voice.findMany({
                    where: {
                        variant: "CUSTOM",
                        isPublic: true,
                        orgId: { not: ctx.orgId },
                        r2ObjectKey: { not: null },
                        ...filter,
                    },
                    orderBy: { createdAt: "desc" },
                    take: 100,
                    select: savedSelect,
                }),
                prisma.voice.findMany({
                    where: {
                        variant: "SYSTEM",
                        ...filter,
                    },
                    orderBy: { name: "asc" },
                    select: savedSelect,
                }),
            ]);

            const mapExplore = ({ savedBy, ...voice }: (typeof community)[number]) => ({
                ...mapVoice(voice),
                isSaved: savedBy.length > 0,
            });

            return {
                community: community.map(mapExplore),
                system: system.map(mapExplore),
            };
        }),

    setVisibility: orgProcedure
        .input(z.object({ id: z.string(), isPublic: z.boolean() }))
        .mutation(async ({ ctx, input }) => {
            const result = await prisma.voice.updateMany({
                where: {
                    id: input.id,
                    variant: "CUSTOM",
                    orgId: ctx.orgId,
                    createdByUserId: ctx.userId,
                    r2ObjectKey: { not: null },
                },
                data: { isPublic: input.isPublic },
            });

            if (!result.count) {
                throw new TRPCError({
                    code: "NOT_FOUND",
                    message: "Only the creator can change this voice's visibility",
                });
            }

            return { isPublic: input.isPublic };
        }),

    save: orgProcedure
        .input(z.object({ id: z.string() }))
        .mutation(async ({ ctx, input }) => {
            const voice = await prisma.voice.findFirst({
                where: {
                    id: input.id,
                    OR: [
                        { variant: "SYSTEM" },
                        { variant: "CUSTOM", isPublic: true, orgId: { not: ctx.orgId } },
                    ],
                },
                select: { id: true },
            });

            if (!voice) {
                throw new TRPCError({ code: "NOT_FOUND", message: "Voice not found" });
            }

            await prisma.savedVoice.upsert({
                where: { orgId_voiceId: { orgId: ctx.orgId, voiceId: voice.id } },
                create: { orgId: ctx.orgId, voiceId: voice.id, savedByUserId: ctx.userId },
                update: {},
            });

            return { success: true };
        }),

    unsave: orgProcedure
        .input(z.object({ id: z.string() }))
        .mutation(async ({ ctx, input }) => {
            await prisma.savedVoice.deleteMany({
                where: { orgId: ctx.orgId, voiceId: input.id },
            });

            return { success: true };
        }),

    delete: orgProcedure
        .input(z.object({ id: z.string() }))
        .mutation(async ({ ctx, input }) => {
            const voice = await prisma.voice.findUnique({
                where: {
                    id: input.id,
                    variant: "CUSTOM",
                    orgId: ctx.orgId,
                },
                select: { id: true, r2ObjectKey: true },
            });

            if (!voice) {
                throw new TRPCError({
                    code: "NOT_FOUND",
                    message: "Custom voice not found",
                });
            }

            await prisma.voice.delete({ where: { id: voice.id } });

            if (voice.r2ObjectKey) {
                // In production, consider background jobs, retires, cron jobs
                await deleteAudio(voice.r2ObjectKey).catch(() => { });
            }

            return { success: true };
        }),
});

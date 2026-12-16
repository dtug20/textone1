'use client';

import { z } from "zod";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { formOptions } from "@tanstack/react-form";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { useAppForm } from "@/hooks/use-app-form";
import { useTRPC } from "@/trpc/client";
import { useI18n } from "@/i18n/client";
import { emphasesSchema } from "../data/emphasis";
import { emotionSchema } from "../data/emotion";

export const ttsFormSchema = z.object({
    text: z.string().min(1, "Please enter some text"),
    voiceId: z.string().min(1, "Please select a voice"),
    temperature: z.number(),
    topP: z.number(),
    topK: z.number(),
    repetitionPenalty: z.number(),
    emphases: emphasesSchema,
    emotion: emotionSchema,
});

export type TTSFormValues = z.infer<typeof ttsFormSchema>;

export const defaultTTSValues: TTSFormValues = {
    text: "",
    voiceId: "",
    temperature: 0.8,
    topP: 0.95,
    topK: 1000,
    repetitionPenalty: 1.2,
    emphases: [],
    emotion: "default",
};

export const ttsFormOptions = formOptions({
    defaultValues: defaultTTSValues,
});

export function TextToSpeechForm({
    children,
    defaultValues,
}: {
    children: React.ReactNode;
    defaultValues?: TTSFormValues;
}) {
    const trpc = useTRPC();
    const queryClient = useQueryClient();
    const router = useRouter();
    const { t } = useI18n();
    const createMutation = useMutation(
        trpc.generations.create.mutationOptions({}),
    );

    const form = useAppForm({
        ...ttsFormOptions,
        defaultValues: defaultValues ?? defaultTTSValues,
        validators: {
            onSubmit: ttsFormSchema,
        },
        onSubmit: async ({ value }) => {
            try {
                const text = value.text.trim();
                const leftTrimmed = value.text.length - value.text.trimStart().length;
                const emphases = value.emphases
                    .map((item) => ({
                        ...item,
                        start: item.start - leftTrimmed,
                        end: item.end - leftTrimmed,
                    }))
                    .filter((item) => item.start >= 0 && item.end <= text.length && item.end > item.start);
                const data = await createMutation.mutateAsync({
                    text,
                    voiceId: value.voiceId,
                    temperature: value.temperature,
                    topP: value.topP,
                    topK: value.topK,
                    repetitionPenalty: value.repetitionPenalty,
                    emphases,
                    emotion: value.emotion,
                });

                void Promise.all([
                    queryClient.invalidateQueries({
                        queryKey: trpc.billing.getStatus.queryKey(),
                    }),
                    queryClient.invalidateQueries({
                        queryKey: trpc.generations.getAll.queryKey(),
                    }),
                ]);
                toast.success(t("tts.success"));
                router.push(`/text-to-speech/${data.id}`);
            } catch (error) {
                const message =
                    error instanceof Error ? error.message : t("tts.failed");
                toast.error(message);
            }
        },
    });
    return <form.AppForm>{children}</form.AppForm>;
}

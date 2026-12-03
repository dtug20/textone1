'use client';

import { useSuspenseQuery } from "@tanstack/react-query";
import { useTRPC } from "@/trpc/client";
import { TextInputPanel } from "../components/text-input-panel";
import { VoicePreviewPlaceholder } from "../components/voice-preview-placeholder";
import { SettingsPanel } from "../components/settings-panel";

import {
    TextToSpeechForm,
    defaultTTSValues,
    type TTSFormValues
} from "../components/text-to-speech-form";
import { TTSVoicesProvider } from "../contexts/tts-voices-context";

export function TextToSpeechView({
    initialValues,
    pitchEnabled,
}: {
    initialValues?: Partial<TTSFormValues>;
    pitchEnabled: boolean;
}) {
    const trpc = useTRPC();

    const {
        data: voices,
    } = useSuspenseQuery(trpc.voices.getAll.queryOptions());

    const { custom: customVoices, system: systemVoices } = voices;

    const allVoices = [...customVoices, ...systemVoices];
    const fallbackVoice = allVoices[0]?.id ?? "";

    // Requested voice may no longer exist (deleted); fall back to first available
    const resolvedVoiceId =
        initialValues?.voiceId &&
            allVoices.some((v) => v.id === initialValues.voiceId)
            ? initialValues.voiceId
            : fallbackVoice;

    const defaultValues: TTSFormValues = {
        ...defaultTTSValues,
        ...initialValues,
        voiceId: resolvedVoiceId,
    };

    return (
        <TTSVoicesProvider value={{ customVoices, systemVoices, allVoices }}>
            <TextToSpeechForm defaultValues={defaultValues}>
                <div className="flex min-h-0 flex-1 overflow-hidden">
                    <div className="flex min-h-0 flex-1 flex-col">
                        <TextInputPanel pitchEnabled={pitchEnabled} />
                        <VoicePreviewPlaceholder />
                    </div>
                    <SettingsPanel />
                </div>
            </TextToSpeechForm>
        </TTSVoicesProvider>

    );
};

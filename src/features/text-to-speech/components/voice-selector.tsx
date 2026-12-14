'use client';

import { Fragment } from "react";
import { useStore } from "@tanstack/react-form";

import { Field, FieldLabel } from "@/components/ui/field";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
    SelectGroup,
    SelectLabel,
    SelectSeparator,
} from "@/components/ui/select";
import { useTypedAppFormContext } from "@/hooks/use-app-form";
import { VoiceAvatar } from "@/components/voice-avatar/voice-avatar";
import { useI18n } from "@/i18n/client";

import { useTTSVoices } from "../contexts/tts-voices-context";
import { ttsFormOptions } from "./text-to-speech-form";

export function VoiceSelector() {
    const {
        customVoices,
        savedVoices,
        systemVoices,
        allVoices: voices
    } = useTTSVoices();
    const { t } = useI18n();

    const form = useTypedAppFormContext(ttsFormOptions);
    const voiceId = useStore(form.store, (s) => s.values.voiceId);
    const isSubmitting = useStore(form.store, (s) => s.isSubmitting);

    const selectedVoice = voices.find((v) => v.id === voiceId);
    const hasMissingSelectedVoice = Boolean(voiceId) && !selectedVoice;
    const currentVoice = selectedVoice
        ? selectedVoice
        : hasMissingSelectedVoice
            ? {
                id: voiceId,
                name: t("tts.unavailableVoice"),
                category: null as null,
            }
            : voices[0];

    const groups = [
        { label: t("myVoices.uploaded"), voices: customVoices },
        { label: t("myVoices.saved"), voices: savedVoices },
        { label: t("explore.builtIn"), voices: systemVoices },
    ].filter((group) => group.voices.length > 0);

    return (
        <Field>
            <FieldLabel>
                {t("tts.voiceStyle")}
            </FieldLabel>
            <Select
                value={voiceId}
                onValueChange={(v) => form.setFieldValue("voiceId", v)}
                disabled={isSubmitting}
            >
                <SelectTrigger className="w-full h-auto gap-1 rounded-lg bg-white px-2 py-1">
                    <SelectValue>
                        {currentVoice && (
                            <>
                                <VoiceAvatar
                                    seed={currentVoice.id}
                                    name={currentVoice.name}
                                    className="ring-2 ring-white"
                                />
                                <span className="truncate text-sm font-medium tracking-tight">
                                    {currentVoice.name}
                                    {currentVoice.category &&
                                        ` - ${t(`category.${currentVoice.category}`)}`
                                    }
                                </span>
                            </>
                        )}
                    </SelectValue>
                </SelectTrigger>

                <SelectContent>
                    {hasMissingSelectedVoice && currentVoice && (
                        <>
                            <SelectGroup>
                                <SelectLabel>{t("tts.selectedVoice")}</SelectLabel>
                                <SelectItem value={currentVoice.id}>
                                    <VoiceAvatar
                                        seed={currentVoice.id}
                                        name={currentVoice.name}
                                    />
                                    <span className="truncate text-sm font-medium">
                                        {currentVoice.name}
                                        {currentVoice.category &&
                                            ` - ${t(`category.${currentVoice.category}`)}`
                                        }
                                    </span>
                                </SelectItem>
                            </SelectGroup>
                            {groups.length > 0 && (
                                <SelectSeparator />
                            )}

                        </>
                    )}
                    {groups.map((group, index) => (
                        <Fragment key={group.label}>
                            {index > 0 && <SelectSeparator />}
                            <SelectGroup>
                                <SelectLabel>{group.label}</SelectLabel>
                                {group.voices.map((v) => (
                                    <SelectItem key={v.id} value={v.id}>
                                        <VoiceAvatar seed={v.id} name={v.name} />
                                        <span className="truncate text-sm font-medium">
                                            {v.name} - {t(`category.${v.category}`)}
                                        </span>
                                    </SelectItem>
                                ))}
                            </SelectGroup>
                        </Fragment>
                    ))}
                </SelectContent>
            </Select>
        </Field>
    )
};

'use client';

import { useId } from "react";
import { useQuery } from "@tanstack/react-query";
import { useStore } from "@tanstack/react-form";

import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Slider } from "@/components/ui/slider";
import { useTypedAppFormContext } from "@/hooks/use-app-form";
import { useTRPC } from "@/trpc/client";
import { useI18n } from "@/i18n/client";

import { sliders } from "@/features/text-to-speech/data/sliders";
import { EMOTIONAL_TEXT_MAX_LENGTH, emotionSchema } from "../data/emotion";
import { ttsFormOptions } from "./text-to-speech-form";
import { VoiceSelector } from "./voice-selector";

export function SettingsPanelSettings() {
    const form = useTypedAppFormContext(ttsFormOptions);
    const { t } = useI18n();
    const isSubmitting = useStore(form.store, (s) => s.isSubmitting);
    const emotionalPresetSelected = useStore(form.store, (s) => s.values.emotion !== "default");
    const trpc = useTRPC();
    const capabilities = useQuery(trpc.generations.capabilities.queryOptions());
    const emotionId = useId();
    const emotionalTtsEnabled = Boolean(capabilities.data?.emotionalTts);

    return (
        <>
            {/* Voice Style Dropdown Section */}
            <div className="border-b border-dashed p-4">
                <VoiceSelector />
            </div>

            {/* Voice Adjustment Section */}
            <div className="p-4 flex-1">
                <FieldGroup className="gap-8">
                    <form.Field name="emotion">
                        {(field) => (
                            <Field className="gap-2">
                                <FieldLabel htmlFor={emotionId}>{t("tts.emotion")}</FieldLabel>
                                <NativeSelect
                                    id={emotionId}
                                    aria-describedby={`${emotionId}-description`}
                                    value={field.state.value}
                                    onChange={(event) => field.handleChange(emotionSchema.parse(event.target.value))}
                                    disabled={isSubmitting}
                                >
                                    {emotionSchema.options.map((emotion) => (
                                        <NativeSelectOption key={emotion} value={emotion} disabled={emotion !== "default" && !emotionalTtsEnabled}>
                                            {t(`emotion.${emotion}`)}
                                        </NativeSelectOption>
                                    ))}
                                </NativeSelect>
                                <FieldDescription id={`${emotionId}-description`}>
                                    {emotionalTtsEnabled
                                        ? t("tts.emotionHint", { max: EMOTIONAL_TEXT_MAX_LENGTH })
                                        : t("tts.emotionDisabled")}
                                </FieldDescription>
                            </Field>
                        )}
                    </form.Field>
                    {sliders.map((slider) => (
                        <form.Field key={slider.id} name={slider.id}>
                            {(field) => (
                                <Field>
                                    <FieldLabel>{t(`slider.${slider.id}.label`)}</FieldLabel>
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs text-muted-foreground">
                                            {t(`slider.${slider.id}.left`)}
                                        </span>
                                        <span className="text-xs text-muted-foreground">
                                            {t(`slider.${slider.id}.right`)}
                                        </span>
                                    </div>
                                    <Slider
                                        value={[field.state.value]}
                                        onValueChange={(value) => field.handleChange(value[0])}
                                        min={slider.min}
                                        max={slider.max}
                                        step={slider.step}
                                        disabled={isSubmitting || emotionalPresetSelected}
                                        className="**:data-[slot=slider-thumb]:size-3 **:data-[slot=slider-thumb]:bg-foreground **:data-[slot=slider-track]:h-1"
                                    />
                                </Field>
                            )}

                        </form.Field>
                    ))}

                </FieldGroup>
            </div>
        </>
    )
}

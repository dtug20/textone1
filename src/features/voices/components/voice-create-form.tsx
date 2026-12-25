'use client';

import { useMemo, useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { useForm } from "@tanstack/react-form";
import { useDropzone } from "react-dropzone";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
    AudioLines,
    FolderOpen,
    X,
    FileAudio,
    Upload,
    Mic,
    Tag,
    Play,
    Pause,
    Check,
    ChevronsUpDown,
    Globe,
    Layers,
    AlignLeft,
} from "lucide-react";
import locales from "locale-codes";

import { cn, formatFileSize } from "@/lib/utils";
import { useAudioPlayback } from "@/hooks/use-audio-playback";
import { useTRPC } from "@/trpc/client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field, FieldError } from "@/components/ui/field";
import {
    Tabs,
    TabsList,
    TabsTrigger,
    TabsContent
} from "@/components/ui/tabs";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@/components/ui/popover";
import {
    Command,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
} from "@/components/ui/command";
import { VOICE_CATEGORIES } from "@/features/voices/data/voice-categories";
import { useI18n } from "@/i18n/client";
import type { Locale } from "@/i18n/config";
import type { Translate } from "@/i18n/translate";
import { VoiceRecorder } from "./voice-recorder";

const LANGUAGE_LOCALES = locales.all.filter((l) => l.tag && l.tag.includes("-") && l.name);

function languageOptions(locale: Locale) {
    const displayNames = locale === "en"
        ? null
        : new Intl.DisplayNames([locale], { type: "language" });

    return LANGUAGE_LOCALES.map((l) => {
        const fallback = l.location ? `${l.name} (${l.location})` : l.name;
        let label = fallback;
        try {
            label = displayNames?.of(l.tag) ?? fallback;
        } catch {
            label = fallback;
        }
        return { value: l.tag, label };
    });
}

function createVoiceFormSchema(t: Translate) {
    return z.object({
        name: z.string().min(1, t("voiceCreate.nameRequired")),
        file: z
            .instanceof(File, { message: t("voiceCreate.fileRequired") })
            .nullable()
            .refine((f) => f !== null, t("voiceCreate.fileRequired")),
        category: z.string().min(1, t("voiceCreate.categoryRequired")),
        language: z.string().min(1, t("voiceCreate.languageRequired")),
        description: z.string(),
    });
}

function FileDropzone({
    file,
    onFileChange,
    isInvalid,
}: {
    file: File | null;
    onFileChange: (file: File | null) => void;
    isInvalid?: boolean;
}) {
    const { t } = useI18n();
    const { isPlaying, togglePlay } = useAudioPlayback(file);
    const {
        getRootProps,
        getInputProps,
        isDragActive,
        isDragReject,
    } = useDropzone({
        accept: { "audio/*": [] },
        maxSize: 20 * 1024 * 1024,
        multiple: false,
        onDrop: (acceptedFiles) => {
            if (acceptedFiles.length > 0) {
                onFileChange(acceptedFiles[0]);
            }
        },
    });

    if (file) {
        return (
            <div className="flex items-center gap-3 rounded-xl border p-4">
                <div className="flex size-10 items-center justify-center rounded-lg bg-muted">
                    <FileAudio className="size-5 text-muted-foreground" />
                </div>

                <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{file.name}</p>
                    <p className="text-xs text-muted-foreground">
                        {formatFileSize(file.size)}
                    </p>
                </div>

                <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={togglePlay}
                >
                    {isPlaying ? (
                        <Pause className="size-4" />
                    ) : (
                        <Play className="size-4" />
                    )}
                </Button>

                <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => onFileChange(null)}
                >
                    <X className="size-4" />
                </Button>
            </div>
        );
    }

    return (
        <div
            {...getRootProps()}
            className={cn(
                "flex cursor-pointer flex-col items-center justify-center gap-4 overflow-hidden rounded-2xl border px-6 py-10 transition-colors",
                isDragReject || isInvalid
                    ? "border-destructive"
                    : isDragActive
                        ? "border-primary"
                        : "",
            )}
        >
            <input {...getInputProps()} />
            <div className="flex size-12 items-center justify-center rounded-xl bg-muted">
                <AudioLines className="size-5 text-muted-foreground" />
            </div>

            <div className="flex flex-col items-center gap-1.5">
                <p className="text-base font-semibold tracking-tight">
                    {t("voiceCreate.uploadTitle")}
                </p>

                <p className="text-center text-sm text-muted-foreground">
                    {t("voiceCreate.uploadHint")}
                </p>
            </div>

            <Button type="button" variant="outline" size="sm">
                <FolderOpen className="size-3.5" />
                {t("voiceCreate.uploadButton")}
            </Button>
        </div>
    )

};

function LanguageCombobox({
    value,
    onChange,
    isInvalid,
}: {
    value: string;
    onChange: (value: string) => void;
    isInvalid?: boolean;
}) {
    const { t, locale } = useI18n();
    const [open, setOpen] = useState(false);
    const options = useMemo(() => languageOptions(locale), [locale]);
    const selectedLabel = options.find((l) => l.value === value)?.label ?? "";

    return (
        <Popover open={open} onOpenChange={setOpen} modal>
            <PopoverTrigger asChild>
                <Button
                    type="button"
                    variant="outline"
                    role="combobox"
                    aria-expanded={open}
                    aria-invalid={isInvalid}
                    className={cn(
                        "h-9 w-full justify-between font-normal",
                        !value && "text-muted-foreground"
                    )}
                >
                    <div className="flex items-center gap-2 truncate">
                        <Globe className="size-4 shrink-0 text-muted-foreground" />
                        {value ? selectedLabel : t("voiceCreate.selectLanguage")}
                    </div>
                    <ChevronsUpDown className="size-4 shrink-0 opacity-50" />
                </Button>
            </PopoverTrigger>
            <PopoverContent
                className="w-(--radix-popover-trigger-width) p-0"
                onOpenAutoFocus={(e) => e.preventDefault()}
            >
                <Command>
                    <CommandInput placeholder={t("voiceCreate.searchLanguage")} />
                    <CommandList className="max-h-52 overflow-y-auto overscroll-contain touch-pan-y">
                        <CommandEmpty>{t("voiceCreate.noLanguage")}</CommandEmpty>
                        <CommandGroup>
                            {options.map((lang) => (
                                <CommandItem
                                    key={lang.value}
                                    value={`${lang.label} ${lang.value}`}
                                    onSelect={() => {
                                        onChange(lang.value);
                                        setOpen(false);
                                    }}
                                >
                                    {lang.label}
                                    <Check
                                        className={cn(
                                            "ml-auto size-4",
                                            value === lang.value ? "opacity-100" : "opacity-0",
                                        )}
                                    />
                                </CommandItem>
                            ))}
                        </CommandGroup>
                    </CommandList>
                </Command>
            </PopoverContent>
        </Popover>
    );
};

interface VoiceCreateFormProps {
    scrollable?: boolean;
    footer?: (submit: React.ReactNode) => React.ReactNode;
    onError?: (message: string) => void;
};

export function VoiceCreateForm({
    scrollable,
    footer,
    onError,
}: VoiceCreateFormProps) {
    const trpc = useTRPC();
    const queryClient = useQueryClient();
    const { t } = useI18n();
    const voiceCreateFormSchema = useMemo(() => createVoiceFormSchema(t), [t]);

    const createMutation = useMutation({
        mutationFn: async ({
            name,
            file,
            category,
            language,
            description,
        }: {
            name: string;
            file: File;
            category: string;
            language: string;
            description?: string;
        }) => {
            const params = new URLSearchParams({
                name,
                category,
                language,
            });

            if (description) params.set("description", description);

            const response = await fetch(`/api/voices/create?${params.toString()}`, {
                method: "POST",
                headers: { "Content-Type": file.type || "audio/wav" },
                body: file,
            });

            if (!response.ok) {
                const body = await response.json().catch(() => null);
                if (body && typeof body.error === "string" && body.error) {
                    throw new Error(body.error);
                }
                if (response.status === 413) {
                    throw new Error("Audio file is too large for upload. Please keep recordings under ~4MB (around 80 seconds).");
                }
                throw new Error(`${t("voiceCreate.failed")} (HTTP ${response.status})`);
            }

            return response.json();
        },
    });

    const form = useForm({
        defaultValues: {
            name: "",
            file: null as File | null,
            category: "GENERAL" as string,
            language: "en-US",
            description: "",
        },
        validators: {
            onSubmit: voiceCreateFormSchema,
        },
        onSubmit: async ({ value }) => {
            try {
                await createMutation.mutateAsync({
                    name: value.name,
                    file: value.file!,
                    category: value.category,
                    language: value.language,
                    description: value.description || undefined,
                });

                toast.success(t("voiceCreate.success"));
                queryClient.invalidateQueries({
                    queryKey: trpc.voices.pathKey(),
                });
                form.reset();
            } catch (error) {
                const message = error instanceof Error ? error.message : t("voiceCreate.failed");
                if (onError) {
                    onError(message);
                }
                else {
                    toast.error(message);
                }
            }
        }
    });

    return (
        <form
            onSubmit={(e) => {
                e.preventDefault();
                form.handleSubmit();
            }}
            className={cn(
                "flex flex-col",
                scrollable ? "min-h-0 flex-1" : "gap-6"
            )}
        >
            <div
                className={cn(
                    scrollable
                        ? "no-scrollbar flex flex-col gap-6 overflow-y-auto px-4"
                        : "flex flex-col gap-6"
                )}
            >
                <form.Field name="file">
                    {(field) => {
                        const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid;

                        return (
                            <Field data-invalid={isInvalid}>
                                <Tabs defaultValue="upload">
                                    <TabsList className="h-11! w-full">
                                        <TabsTrigger value="upload">
                                            <Upload className="size-3.5" />
                                            {t("voiceCreate.upload")}
                                        </TabsTrigger>
                                        <TabsTrigger value="record">
                                            <Mic className="size-3.5" />
                                            {t("voiceCreate.record")}
                                        </TabsTrigger>
                                    </TabsList>
                                    <TabsContent value="upload">
                                        <FileDropzone
                                            file={field.state.value}
                                            onFileChange={field.handleChange}
                                            isInvalid={isInvalid}
                                        />
                                    </TabsContent>
                                    <TabsContent value="record">
                                        <VoiceRecorder
                                            file={field.state.value}
                                            onFileChange={field.handleChange}
                                            isInvalid={isInvalid}
                                        />
                                    </TabsContent>
                                </Tabs>
                                {isInvalid && <FieldError errors={field.state.meta.errors} />}
                            </Field>
                        );
                    }}
                </form.Field>
                <form.Field name="name">
                    {(field) => {
                        const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid;

                        return (
                            <Field data-invalid={isInvalid}>
                                <div className="relative flex items-center">
                                    <div className="pointer-events-none absolute left-0 flex h-full w-11 items-center justify-center">
                                        <Tag className="size-4 text-muted-foreground" />
                                    </div>
                                    <Input
                                        id={field.name}
                                        placeholder={t("voiceCreate.namePlaceholder")}
                                        aria-invalid={isInvalid}
                                        value={field.state.value}
                                        onChange={(e) => field.handleChange(e.target.value)}
                                        onBlur={field.handleBlur}
                                        className="pl-10"
                                    />
                                </div>
                                {isInvalid && <FieldError errors={field.state.meta.errors} />}
                            </Field>
                        );
                    }}
                </form.Field>

                <form.Field name="language">
                    {(field) => {
                        const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid;
                        return (
                            <Field data-invalid={isInvalid}>
                                <LanguageCombobox
                                    value={field.state.value}
                                    onChange={field.handleChange}
                                    isInvalid={isInvalid}
                                />
                                {isInvalid && <FieldError errors={field.state.meta.errors} />}
                            </Field>
                        )
                    }}
                </form.Field>

                <form.Field name="category">
                    {(field) => {
                        const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid;
                        return (
                            <Field data-invalid={isInvalid}>
                                <div className="relative flex items-center">
                                    <div className="pointer-events-none absolute left-0 flex h-full w-11 items-center justify-center">
                                        <Layers className="size-4 text-muted-foreground" />
                                    </div>
                                    <Select
                                        value={field.state.value}
                                        onValueChange={field.handleChange}
                                    >
                                        <SelectTrigger className="w-full pl-10">
                                            <SelectValue placeholder={t("voiceCreate.selectCategory")} />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {VOICE_CATEGORIES.map((cat) => (
                                                <SelectItem key={cat} value={cat}>
                                                    {t(`category.${cat}`)}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                                {isInvalid && <FieldError errors={field.state.meta.errors} />}
                            </Field>
                        );
                    }}
                </form.Field>
                <form.Field name="description">
                    {(field) => {
                        const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid;

                        return (
                            <Field data-invalid={isInvalid}>
                                <div className="relative flex items-center">
                                    <div className="pointer-events-none absolute left-0 flex h-full w-11 items-center justify-center">
                                        <AlignLeft className="size-4 text-muted-foreground" />
                                    </div>
                                    <Textarea
                                        id={field.name}
                                        placeholder={t("voiceCreate.descriptionPlaceholder")}
                                        aria-invalid={isInvalid}
                                        value={field.state.value}
                                        onChange={(e) => field.handleChange(e.target.value)}
                                        onBlur={field.handleBlur}
                                        className="min-h-20 pl-10"
                                        rows={3}
                                    />
                                </div>
                                {isInvalid && <FieldError errors={field.state.meta.errors} />}
                            </Field>
                        );
                    }}
                </form.Field>
                <form.Subscribe
                    selector={(s) => ({
                        isSubmitting: s.isSubmitting,
                    })}
                >
                    {({ isSubmitting }) => {
                        const submitButton = (
                            <Button type="submit" disabled={isSubmitting}>
                                {isSubmitting ? t("voiceCreate.creating") : t("voiceCreate.submit")}
                            </Button>
                        );

                        return footer ? footer(submitButton) : submitButton;
                    }}
                </form.Subscribe>
            </div>
        </form>
    )
};
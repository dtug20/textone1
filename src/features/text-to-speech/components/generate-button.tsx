'use client';

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useI18n } from "@/i18n/client";

export function GenerateButton({
    size,
    disabled,
    isSubmitting,
    onSubmit,
    className,
}: {
    size?: "default" | "sm";
    disabled: boolean;
    isSubmitting: boolean;
    onSubmit: () => void;
    className?: string;
}) {
    const { t } = useI18n();

    return (
        <Button
            size={size}
            className={className}
            onClick={onSubmit}
            disabled={disabled}
        >
            {isSubmitting ? (
                <>
                    <Spinner className="size-3" />
                    {t("tts.generating")}
                </>

            ) : (
                t("tts.generate")

            )}
        </Button>

    );
};

'use client';

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Coins } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/client";

import { TEXT_MAX_LENGTH, COST_PER_UNIT } from "../../text-to-speech/data/constants";
import { formatBalanceUsd } from "@/features/billing/data/credits";

export function TextInputPanel() {
    const [text, setText] = useState("");
    const router = useRouter();
    const { t, intlLocale } = useI18n();

    const handleGenerate = () => {
        const trimmed = text.trim();
        if (!trimmed) return;
        router.push(`/text-to-speech?text=${encodeURIComponent(trimmed)}`);
    }

    return (
        <div className="
            rounded-[22px] bg-linear-185 from-[#ff8ee3] from-15% via-[#57d7e0] via-39% to-[#dbf1f2] to-85% shadow-[0_0_0_4px_white] px-[3px] py-[3px]
        ">
            <div className="rounded-[20px] bg-[#F9F9F9] p-1">
                <div className="space-y-4 rounded-2xl bg-white p-4 drop-shadow-xs">
                    <Textarea
                        placeholder={t("dashboard.placeholder")}
                        className="min-h-35 resize-none border-0 bg-transparent p-0 shadow-none focus-visible:ring-0"
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        maxLength={TEXT_MAX_LENGTH}
                    />

                    <div className="flex items-center justify-between">
                        <Badge variant="outline" className="gap-1.5 border-dashed">
                            <Coins className="size-3 text-chart-5" />
                            <span className="text-xs text-chart-5">
                                {text.length === 0 ? (
                                    t("dashboard.estimateHint")
                                ) : (
                                    <>
                                        <span className="tabular-nums">
                                            {formatBalanceUsd(text.length * COST_PER_UNIT)}
                                        </span>{" "}
                                        {t("common.estimated")}
                                    </>
                                )}
                            </span>
                        </Badge>
                        <span className="text-xs text-muted-foreground">
                            {text.length.toLocaleString(intlLocale)} / {TEXT_MAX_LENGTH.toLocaleString(intlLocale)} {t("common.characters")}
                        </span>
                    </div>
                </div>
                {/* Action bar */}
                <div className="flex items-center justify-end p-3">
                    <Button
                        size="sm"
                        className="w-full lg:w-auto"
                        disabled={!text.trim()}
                        onClick={handleGenerate}
                    >
                        {t("tts.generate")}
                    </Button>

                </div>
            </div>
        </div>

    )
}
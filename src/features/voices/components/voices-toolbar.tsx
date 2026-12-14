import { useState } from "react";
import { useQueryState } from "nuqs";
import { useDebouncedCallback } from "use-debounce";
import { Search, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
    InputGroup,
    InputGroupInput,
    InputGroupAddon,
} from "@/components/ui/input-group";
import { useI18n } from "@/i18n/client";
import { voicesSearchParams } from "../lib/params";
import { VoiceCreateDialog } from "./voice-create-dialog";

export function VoicesToolbar({
    title,
    description,
}: {
    title: string;
    description: string;
}) {
    const { t } = useI18n();
    const [query, setQuery] = useQueryState(
        "query",
        voicesSearchParams.query
    );

    const [localQuery, setLocalQuery] = useState(query);

    const debouncedSetQuery = useDebouncedCallback(
        (value: string) => setQuery(value),
        300,
    );

    return (
        <div className="space-y-4">
            <div>
                <h2 className="text-xl lg:text-2xl font-semibold tracking-tight">
                    {title}
                </h2>
                <p className="text-sm text-muted-foreground">
                    {description}
                </p>
            </div>

            <div className="flex flex-col gap-3">
                <div className="flex items-center gap-3">
                    <InputGroup className="lg:max-w-sm">
                        <InputGroupAddon>
                            <Search className="size-4" />
                        </InputGroupAddon>
                        <InputGroupInput
                            placeholder={t("voices.searchPlaceholder")}
                            value={localQuery}
                            onChange={(e) => {
                                setLocalQuery(e.target.value);
                                debouncedSetQuery(e.target.value);
                            }}
                        />
                    </InputGroup>
                    <div className="ml-auto hidden lg:block">
                        <VoiceCreateDialog>
                            <Button size="sm">
                                <Sparkles />
                                {t("voices.customVoice")}
                            </Button>
                        </VoiceCreateDialog>
                    </div>

                    <div className="lg:hidden">
                        <VoiceCreateDialog>
                            <Button size="sm" className="w-full">
                                <Sparkles />
                                {t("voices.customVoice")}
                            </Button>
                        </VoiceCreateDialog>
                    </div>
                </div>
            </div>
        </div>
    );
};

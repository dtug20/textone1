'use client';

import { History } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/client";
import {
    Drawer,
    DrawerContent,
    DrawerHeader,
    DrawerTitle,
    DrawerTrigger
} from "@/components/ui/drawer";

import { SettingsPanelHistory } from "./settings-panel-history";


export function HistoryDrawer() {
    const { t } = useI18n();

    return (
        <Drawer>
            <DrawerTrigger asChild>
                <Button variant="outline" size="sm" aria-label={t("tts.history")}>
                    <History className="size-4" />
                </Button>
            </DrawerTrigger>
            <DrawerContent>
                <DrawerHeader>
                    <DrawerTitle>{t("tts.history")}</DrawerTitle>
                </DrawerHeader>
                <div className="overflow-y-auto max-h-[60vh] px-4 pb-4">
                    <SettingsPanelHistory />

                </div>
            </DrawerContent>
        </Drawer>
    );
};
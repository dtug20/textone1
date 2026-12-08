'use client';

import { Settings } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/client";
import {
    Drawer,
    DrawerContent,
    DrawerHeader,
    DrawerTitle,
    DrawerTrigger
} from "@/components/ui/drawer";

import { SettingsPanelSettings } from "./settings-panel-settings";

interface SettingsDrawerProps {
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    children?: React.ReactNode;
};

export function SettingsDrawer({
    open,
    onOpenChange,
    children,
}: SettingsDrawerProps) {
    const { t } = useI18n();

    return (
        <Drawer open={open} onOpenChange={onOpenChange}>
            {children ?? (
                <DrawerTrigger asChild>
                    <Button variant="outline" size="sm" aria-label={t("tts.settings")}>
                        <Settings className="size-4" />
                    </Button>
                </DrawerTrigger>
            )}
            <DrawerContent>
                <DrawerHeader>
                    <DrawerTitle>{t("tts.settings")}</DrawerTitle>
                </DrawerHeader>
                <div className="over-flow-y-auto">
                    <SettingsPanelSettings />
                </div>
            </DrawerContent>
        </Drawer>
    );
};
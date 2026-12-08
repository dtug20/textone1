'use client';

import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
import {
    Drawer,
    DrawerClose,
    DrawerContent,
    DrawerDescription,
    DrawerFooter,
    DrawerHeader,
    DrawerTitle,
    DrawerTrigger,
} from "@/components/ui/drawer";
import { useIsMobile } from "@/hooks/use-mobile";
import { useI18n } from "@/i18n/client";
import { VoiceCreateForm } from "./voice-create-form";
import { Button } from "@/components/ui/button";

interface VoiceCreateDialogProps {
    children?: React.ReactNode;
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
}

export function VoiceCreateDialog({
    children,
    open,
    onOpenChange,
}: VoiceCreateDialogProps) {
    const isMobile = useIsMobile();
    const { t } = useI18n();

    if (isMobile) {
        return (
            <Drawer
                open={open}
                onOpenChange={onOpenChange}
            >
                {children && <DrawerTrigger asChild>{children}</DrawerTrigger>}
                <DrawerContent>
                    <DrawerHeader>
                        <DrawerTitle>{t("voiceCreate.title")}</DrawerTitle>
                        <DrawerDescription>
                            {t("voiceCreate.description")}
                        </DrawerDescription>
                    </DrawerHeader>
                    <VoiceCreateForm
                        scrollable
                        footer={(submit) => (
                            <DrawerFooter>
                                {submit}
                                <DrawerClose asChild>
                                    <Button
                                        variant="outline"
                                    >
                                        {t("common.cancel")}
                                    </Button>
                                </DrawerClose>

                            </DrawerFooter>
                        )}
                    />
                </DrawerContent>
            </Drawer>
        );
    };

    return (
        <Dialog
            open={open}
            onOpenChange={onOpenChange}
        >
            {children && <DialogTrigger asChild>{children}</DialogTrigger>}
            <DialogContent>
                <DialogHeader className="text-left">
                    <DialogTitle>{t("voiceCreate.title")}</DialogTitle>
                    <DialogDescription>
                        {t("voiceCreate.description")}
                    </DialogDescription>
                </DialogHeader>
                <VoiceCreateForm />
            </DialogContent>
        </Dialog>
    )
};

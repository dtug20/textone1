'use client';

import { useUser } from "@clerk/nextjs";
import { Headphones, ThumbsUp } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { CreditBalanceBadge } from "@/features/billing/components/credit-balance-badge";
import { useI18n } from "@/i18n/client";

export function DashboardHeader() {
    const { isLoaded, user } = useUser();
    const { t } = useI18n();
    return (
        <div className="flex items-start justify-between">
            <div className="space-y-1">
                <p className="text-sm text-muted-foreground">
                    {t("dashboard.greeting")}
                </p>
                <h1 className="text-2xl lg:text-3xl font-semibold tracking-tight">
                    {isLoaded ? (user?.fullName ?? user?.firstName ?? t("dashboard.there")) : "..."}

                </h1>
            </div>
            <div className="lg:flex items-center gap-3 hidden">
                <CreditBalanceBadge />
                <Button variant="outline" size="sm" asChild>
                    <Link href="mailto:dtug204@gmail.com">
                        <ThumbsUp />
                        <span className="hidden lg:block">{t("common.feedback")}</span>
                    </Link>
                </Button>

                <Button variant="outline" size="sm" asChild>
                    <Link href="mailto:dtug204@gmail.com">
                        <Headphones />
                        <span className="hidden lg:block">{t("common.needHelp")}</span>
                    </Link>
                </Button>
            </div>
        </div>
    );
};

import { Headphones, ThumbsUp } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { CreditBalanceBadge } from "@/features/billing/components/credit-balance-badge";
import { getI18n } from "@/i18n/server";
import { cn } from "@/lib/utils";

export async function PageHeader({
    title,
    className,
}: {
    title: string;
    className?: string;
}) {
    const { t } = await getI18n();

    return (
        <div
            className={cn(
                "flex items-center justify-between border-b px-4 py-4",
                className,
            )}
        >
            <div className="flex items-center gap-2">
                <SidebarTrigger className="lg:hidden" />
                <h1 className="text-lg font-semibold tracking-tight">{title}</h1>
            </div>
            <div className="flex items-center gap-2 lg:gap-3">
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

import { PageHeader } from "@/components/page-header";
import { getI18n } from "@/i18n/server";
import { HeroPattern } from "../components/hero-pattern";
import { DashboardHeader } from "../components/dashboard-header";
import { TextInputPanel } from "../components/text-input-panel";
import { QuickActionsPanel } from "../components/quick-actions-panel";

export async function DashboardView() {
    const { t } = await getI18n();

    return (
        <div className="relative flex-1">
            <PageHeader title={t("nav.dashboard")} className="lg:hidden" />
            <HeroPattern />
            <div className="relative space-y-8 p-4 lg:p-16">
                <DashboardHeader />
                <TextInputPanel />
                <QuickActionsPanel />
            </div>
        </div>
    )
}

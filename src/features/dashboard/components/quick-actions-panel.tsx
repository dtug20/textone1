import { getI18n } from "@/i18n/server";
import { quickActions } from "../data/quick-action";
import { QuickActionCard } from "./quick-actions-card";

export async function QuickActionsPanel() {
    const { t } = await getI18n();

    return (
        <div className="space-y-4">
            <h2 className="text-lg font-semibold">{t("dashboard.quickActions")}</h2>
            <div className="grid gap-4 grid-cols-1 md:grid-cols-2 lg:grid-cols-3">
                {quickActions.map((action) => (
                    <QuickActionCard
                        key={action.id}
                        title={t(`quickAction.${action.id}.title`)}
                        description={t(`quickAction.${action.id}.description`)}
                        gradient={action.gradient}
                        href={`/text-to-speech?text=${encodeURIComponent(t(`quickAction.${action.id}.prompt`))}`}
                        ctaLabel={t("dashboard.tryNow")}
                    />
                ))}
            </div>
        </div>
    );
};

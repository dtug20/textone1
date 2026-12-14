import { VoicesLayout } from "@/features/voices/views/voices-layout"
import { getI18n } from "@/i18n/server";

export default async function Layout({
    children
}: {
    children: React.ReactNode
}) {
    const { t } = await getI18n();
    return <VoicesLayout title={t("nav.exploreVoices")}>{children}</VoicesLayout>
}
